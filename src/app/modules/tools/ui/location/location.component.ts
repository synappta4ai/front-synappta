import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, defer, finalize, forkJoin, from, of } from 'rxjs';
import { catchError, concatMap, map, mergeMap, tap } from 'rxjs/operators';

import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';

import { AiModel, StatusOutput } from '@modules/agency/interfaces';
import { ModelSelectComponent } from '@modules/agency/ui/model-select/model-select.component';
import { ActiveProjectPickerComponent } from '@modules/projects/ui/active-project-picker/active-project-picker.component';
import { ActiveProjectStore } from '@modules/projects/services';
import { CollapsiblePanelComponent } from '@shared/components/collapsible-panel/collapsible-panel.component';
import { FileAsset } from '@modules/library/interfaces';
import { LibraryService } from '@modules/library/services';
import { ServerUrlPipe } from '@pipes/server-url.pipe';
import { UiIcon } from '@shared/components/ui-icon/ui-icon.component';
import { GuideOverlay } from '@shared/components/guide/guide-overlay.component';
import { GuidePillComponent } from '@shared/components/guide/guide-pill.component';
import { GuideService } from '@shared/components/guide/guide.service';
import { tourSteps } from '@shared/components/guide/guide-tours';
import { LightingSelectComponent } from '@shared/components/lighting/lighting-select.component';
import { LIGHTING_TEMPLATES, LookIntensity } from '@shared/components/lighting/lighting-templates';
import { SplitResizableDirective } from '@shared/components/split-resizable/split-resizable.directive';

import {
  LOCATION_DEFAULT_RATIO,
  LOCATION_DEFAULT_RESOLUTION,
  LOCATION_DEFAULT_VIEW,
  LOCATION_PIECE_CODE,
  LOCATION_RATIO_OPTIONS,
  LOCATION_RESOLUTION_PREFERENCE,
  LOCATION_RESOLUTIONS_FALLBACK,
  LOCATION_VIEWS,
  LocationRatioOption,
  LocationView,
  LocationViewDef,
  TOOLS_LOADING_POSTER,
  TOOLS_LOADING_VIDEO,
} from '../../interfaces';
import { PoseSheetAnchor, ToolsService } from '../../services';

const REF_MAX_BYTES = 10 * 1024 * 1024;
const REF_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg'];
const MIN_LOADING_MS = 650;
const PROGRESS_EXPECTED_MS = 75_000;

/** Una vista generada: el output del back y la vista a la que corresponde. */
interface LocationViewResult {
  output: StatusOutput;
  viewLabel: string;
  taskId: string;
}

/**
 * Locación (Herramientas): genera con Gemini 3 Pro Image una vista de cámara
 * del lugar —desde referencias subidas o solo texto— y la guarda en Recursos
 * como ingrediente location para usarla de contexto en video.
 */
@Component({
  selector: 'app-location',
  imports: [
    GuideOverlay,
    GuidePillComponent,
    FormsModule,
    TranslatePipe,
    Button,
    Checkbox,
    Message,
    ModelSelectComponent,
    ActiveProjectPickerComponent,
    CollapsiblePanelComponent,
    Select,
    Tag,
    ServerUrlPipe,
    UiIcon,
    LightingSelectComponent,
    SplitResizableDirective,
  ],
  templateUrl: './location.component.html',
  styleUrl: './location.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationComponent implements OnInit {
  private readonly guide = inject(GuideService);

  protected openGuide(): void {
    this.guide.start(this.guideScope, this.guideSteps);
  }
  // ─── Guía contextual ──────────────────────────────────────────
  protected readonly guideScope = 'location.v1';
  protected readonly guideSteps = tourSteps(this.guideScope, [
    {
      id: 'view',
      target: '[data-guide="loc-view"]',
      placement: 'right' as const,
    },
    {
      id: 'format',
      target: '[data-guide="loc-format"]',
      placement: 'right' as const,
    },
    {
      id: 'prompt',
      target: '[data-guide="loc-prompt"]',
      placement: 'right' as const,
    },
    {
      id: 'generate',
      target: '[data-guide="loc-generate"]',
      placement: 'right' as const,
    },
  ]);

  private readonly toolsService = inject(ToolsService);
  private readonly libraryService = inject(LibraryService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly loadingMedia = viewChild<ElementRef<HTMLVideoElement>>('loadingMediaRef');

  constructor() {
    effect(() => {
      const video = this.loadingMedia()?.nativeElement;
      if (!video || !this.generating()) {
        return;
      }
      video.muted = true;
      video.currentTime = 0;
      void video.play().catch(() => undefined);
    });
    this.destroyRef.onDestroy(() => this.stopProgressRamp());
  }

  protected readonly views = LOCATION_VIEWS;
  protected readonly loadingVideo = TOOLS_LOADING_VIDEO;
  protected readonly loadingPoster = TOOLS_LOADING_POSTER;

  /** Modelo elegido (nombre del catálogo); el desplegable lista todos los
   *  modelos de imagen disponibles, igual que el Studio. Los desplegables de
   *  formato ya se adaptan a lo que declare cada modelo. */
  protected readonly selectedModel = signal('');
  /** Esquema de iluminación / dirección de arte de la locación. */
  protected readonly lighting = signal<string | null>(null);
  protected readonly lookIntensity = signal<LookIntensity>('medium');
  /**
   * Con un look elegido, generar además la versión neutral del plató.
   *
   * El default del sistema es el plató neutral (luz motivada, color sin
   * etalonaje): esa es la referencia que después entra al modelo de video. El
   * look es una decisión de arte —a veces es lo que enamora al cliente— así que
   * se ofrecen las dos y se elige con las imágenes en la mano.
   */
  protected readonly neutralToo = signal(true);
  /** Modelo completo, para leer ratios y resoluciones soportadas. */
  protected readonly activeModel = signal<AiModel | null>(null);

  /** Resumen visible con el panel contraído. */
  private readonly projectStore = inject(ActiveProjectStore);
  protected readonly projectSummary = computed(() => this.projectStore.projectName() || null);
  protected readonly modelSummary = computed(() => {
    const model = this.activeModel();
    return model?.display_name || model?.name || null;
  });
  protected readonly selectedViews = signal<readonly LocationView[]>([LOCATION_DEFAULT_VIEW]);

  /**
   * Cola real de generaciones: una por vista y, si hay look y se pidió también
   * la neutral, dos por vista (neutral primero, que es la referencia del plató).
   */
  protected readonly plannedShots = computed<
    readonly { view: LocationView; look: string | null }[]
  >(() => {
    const views = this.selectedViews();
    const look = this.lighting();
    if (!look) {
      return views.map((view) => ({ view, look: null }));
    }
    return this.neutralToo()
      ? views.flatMap((view) => [
          { view, look: null },
          { view, look },
        ])
      : views.map((view) => ({ view, look }));
  });

  /** Formato de salida: el usuario puede cambiarlo; el default es 16:9 / 2K. */
  protected readonly ratio = signal<string>(LOCATION_DEFAULT_RATIO);
  protected readonly resolution = signal<string>(LOCATION_DEFAULT_RESOLUTION);

  protected readonly ratioOptions = LOCATION_RATIO_OPTIONS;

  /** Ratios que declara el modelo elegido (null = sin restricción). */
  protected readonly allowedRatios = computed<readonly string[] | null>(() => {
    const ratios = this.activeModel()?.defaults?.ratios;
    return ratios && ratios.length > 0 ? ratios : null;
  });

  /** Opciones del desplegable de relación de aspecto, filtradas por modelo. */
  protected readonly visibleRatioOptions = computed<LocationRatioOption[]>(() => {
    const allowed = this.allowedRatios();
    return allowed
      ? this.ratioOptions.filter((r) => allowed.includes(r.value))
      : [...this.ratioOptions];
  });

  /** Resoluciones que declara el modelo elegido (fallback 1K/2K/4K). */
  protected readonly resolutionOptions = computed<string[]>(() => {
    const res = this.activeModel()?.defaults?.resolutions;
    return res && res.length > 0 ? [...res] : [...LOCATION_RESOLUTIONS_FALLBACK];
  });

  /**
   * Al cambiar de modelo ajusta ratio/resolución a valores soportados: cae a la
   * relación horizontal más ancha disponible (p. ej. Gemini sin 16:9 → 3:2) y
   * a 2K cuando el modelo lo ofrece.
   */
  private readonly keepFormatValid = effect(() => {
    const ratios = this.visibleRatioOptions();
    if (ratios.length > 0 && !ratios.some((r) => r.value === this.ratio())) {
      const widest = ratios.reduce((a, b) => (b.w / b.h > a.w / a.h ? b : a));
      this.ratio.set(widest.value);
    }
    const resolutions = this.resolutionOptions();
    if (resolutions.length > 0 && !resolutions.includes(this.resolution())) {
      const preferred =
        LOCATION_RESOLUTION_PREFERENCE.find((r) => resolutions.includes(r)) ?? resolutions[0];
      this.resolution.set(preferred);
    }
  });

  protected readonly defaultPrompt = signal('');
  protected readonly editedPrompt = signal('');
  protected readonly loadingPrompt = signal(false);
  protected readonly promptDirty = computed(() => this.editedPrompt() !== this.defaultPrompt());

  protected readonly locationName = signal('');
  protected readonly locationDesc = signal('');

  protected readonly refs = signal<readonly FileAsset[]>([]);
  protected readonly uploadingRefs = signal(false);

  protected readonly generating = signal(false);
  protected readonly progress = signal<number | null>(null);
  protected readonly totalViews = signal(0);
  protected readonly currentView = signal(1);
  protected readonly failedViews = signal(0);
  protected readonly error = signal<string | null>(null);
  protected readonly results = signal<readonly LocationViewResult[]>([]);

  private progressTimer: ReturnType<typeof setInterval> | null = null;
  private anchor: PoseSheetAnchor | null = null;
  protected readonly saving = signal(false);
  protected readonly savedName = signal<string | null>(null);

  ngOnInit(): void {
    this.loadPrompt();
  }

  protected isViewSelected(view: LocationView): boolean {
    return this.selectedViews().includes(view);
  }

  /** Alterna una vista de cámara; siempre queda al menos una seleccionada. */
  protected toggleView(view: LocationView): void {
    const current = this.selectedViews();
    if (current.includes(view)) {
      if (current.length > 1) {
        this.selectedViews.set(current.filter((v) => v !== view));
      }
      return;
    }
    this.selectedViews.set([...current, view]);
  }

  /** Cambio de ratio: ignora valores no soportados por el modelo elegido. */
  protected onRatioChange(value: string | null): void {
    if (!value) {
      return;
    }
    const allowed = this.allowedRatios();
    if (allowed && !allowed.includes(value)) {
      return;
    }
    this.ratio.set(value);
  }

  protected resetPrompt(): void {
    this.editedPrompt.set(this.defaultPrompt());
  }

  protected onRefsPicked(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const files = input ? Array.from(input.files ?? []) : [];
    if (input) {
      input.value = '';
    }
    const valid = files.filter((f) => REF_MIME_TYPES.includes(f.type) && f.size <= REF_MAX_BYTES);
    if (valid.length === 0) {
      return;
    }
    this.uploadingRefs.set(true);
    forkJoin(valid.map((file) => this.libraryService.uploadFile(file, 'images')))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.uploadingRefs.set(false)),
      )
      .subscribe({
        next: (assets) => this.refs.update((refs) => [...assets, ...refs]),
        error: () => this.error.set(this.translate.instant('TOOLS.REFS_HINT')),
      });
  }

  protected removeRef(id: string): void {
    this.refs.update((refs) => refs.filter((r) => r.id !== id));
  }

  protected generate(): void {
    const model = this.selectedModel();
    const shots = this.plannedShots();
    if (!model || shots.length === 0 || this.generating()) {
      return;
    }
    const startedAt = Date.now();
    this.generating.set(true);
    this.progress.set(null);
    this.startProgressRamp();
    this.error.set(null);
    this.results.set([]);
    this.savedName.set(null);
    this.failedViews.set(0);
    this.totalViews.set(shots.length);
    this.currentView.set(1);
    // Con look elegido las imágenes se etiquetan ("neutral" / nombre del look)
    // para poder distinguirlas al guardarlas en Recursos.
    const tagged = !!this.lighting();
    this.toolsService
      .ensureLocationAnchor(this.translate.instant('TOOLS.ANCHOR_LOCATION'))
      .pipe(
        mergeMap((anchor) => {
          this.anchor = anchor;
          // En serie: el modelo de imagen es sincrónico (cada POST bloquea
          // hasta devolver la imagen).
          return from(shots).pipe(
            concatMap((shot, index) => this.generateShot(shot, index, model, anchor, tagged)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.finishLoading(startedAt)),
      )
      .subscribe({
        complete: () => this.saveResults(),
        error: (err: unknown) => this.error.set(err instanceof Error ? err.message : String(err)),
      });
  }

  /**
   * Genera una toma (vista, con o sin look). Si falla, se registra y la cola
   * sigue con la siguiente (así las que sí salieron se guardan igual).
   */
  private generateShot(
    shot: { view: LocationView; look: string | null },
    index: number,
    model: string,
    anchor: PoseSheetAnchor,
    tagged: boolean,
  ): Observable<void> {
    return defer(() => {
      this.currentView.set(index + 1);
      this.startProgressRamp();
      const viewLabel = this.shotLabel(shot, tagged);
      return this.toolsService
        .generateLocation({
          model,
          prompt: this.composePrompt(shot.view),
          ratio: this.ratio(),
          resolution: this.resolution(),
          referenceIds: this.refs().map((r) => ({ id: r.id, name: r.filename })),
          look: shot.look,
          lookIntensity: this.lookIntensity(),
          eventId: anchor.project.id,
          pieceId: anchor.piece.id,
          pieceCode: LOCATION_PIECE_CODE,
        })
        .pipe(
          tap((gen) => this.applyOutput(gen.outputs ?? [], viewLabel, gen.taskId)),
          map(() => undefined),
          catchError((err: unknown) => {
            this.failedViews.update((n) => n + 1);
            this.error.set(err instanceof Error ? err.message : String(err));
            return of(undefined);
          }),
        );
    });
  }

  /**
   * Rótulo de la toma. Sin look no se etiqueta (la vista a secas); con look se
   * añade «neutral» o el nombre del esquema, para que las dos versiones de la
   * misma vista no se confundan al revisarlas ni al guardarlas.
   */
  private shotLabel(shot: { view: LocationView; look: string | null }, tagged: boolean): string {
    const view = this.translate.instant(this.viewDef(shot.view).labelKey);
    if (!tagged) {
      return view;
    }
    if (!shot.look) {
      return `${view} · ${this.translate.instant('TOOLS.LOCATION_NEUTRAL_TAG')}`;
    }
    const name = LIGHTING_TEMPLATES.find((template) => template.id === shot.look)?.name ?? shot.look;
    return `${view} · ${name}`;
  }

  private applyOutput(outputs: readonly StatusOutput[], viewLabel: string, taskId: string): void {
    if (outputs.length === 0) {
      return;
    }
    this.results.update((list) => [
      ...list,
      ...outputs.map((output) => ({ output, viewLabel, taskId })),
    ]);
  }

  /**
   * Los modelos de imagen no reportan progreso incremental (el back solo lo
   * estima para video), así que avanzamos el porcentaje en el cliente hasta
   * acercarse al 95%; el 100 solo lo confirma el estado terminal.
   */
  private startProgressRamp(): void {
    this.stopProgressRamp();
    const startedAt = Date.now();
    this.progress.set(1);
    this.progressTimer = setInterval(() => {
      const ratio = (Date.now() - startedAt) / PROGRESS_EXPECTED_MS;
      const pct = Math.min(95, Math.round(3 + 92 * (1 - Math.exp(-1.5 * ratio))));
      this.progress.set(pct);
    }, 400);
  }

  private stopProgressRamp(): void {
    if (this.progressTimer !== null) {
      clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
  }

  private finishLoading(startedAt: number): void {
    this.stopProgressRamp();
    this.progress.set(100);
    const wait = Math.max(0, MIN_LOADING_MS - (Date.now() - startedAt));
    if (wait === 0) {
      this.generating.set(false);
      return;
    }
    setTimeout(() => this.generating.set(false), wait);
  }

  /**
   * Guarda todas las vistas generadas en un mismo recurso de locación. No se
   * cancela al desmontar el componente: si el usuario navega mientras sube,
   * el recurso quedaría creado a medias.
   */
  protected saveResults(): void {
    const anchor = this.anchor;
    const photos = this.results();
    if (!anchor || photos.length === 0 || this.savedName() || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const fallback = `Location ${new Date().toLocaleDateString()}`;
    this.toolsService
      .saveLocationViewsAsIngredient({
        name: this.locationName().trim() || fallback,
        description: this.locationDesc().trim() || undefined,
        eventId: anchor.project.id,
        photos: photos.map((p) => ({
          outputUrl: p.output.url,
          viewLabel: p.viewLabel,
          taskId: p.taskId,
        })),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: ({ ingredient }) => this.savedName.set(ingredient.name),
        error: (err: unknown) => this.error.set(err instanceof Error ? err.message : String(err)),
      });
  }

  private loadPrompt(): void {
    this.loadingPrompt.set(true);
    this.toolsService
      .loadLocationPrompt()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingPrompt.set(false)),
      )
      .subscribe({
        next: (text) => {
          this.defaultPrompt.set(text.trim());
          this.editedPrompt.set(text.trim());
        },
        error: () => this.error.set(this.translate.instant('TOOLS.LOADING_PROMPT')),
      });
  }

  private viewDef(view: LocationView): LocationViewDef {
    return LOCATION_VIEWS.find((v) => v.key === view) ?? LOCATION_VIEWS[0];
  }

  private composePrompt(view: LocationView): string {
    const parts = [this.editedPrompt().trim()];
    const instruction = this.translate.instant(this.viewDef(view).instructionKey).trim();
    if (instruction) {
      parts.push(instruction);
    }
    const name = this.locationName().trim();
    const desc = this.locationDesc().trim();
    const who = [name, desc].filter(Boolean).join(' — ');
    if (who) {
      parts.push(`Location: ${who}`);
    }
    return parts.filter(Boolean).join('\n\n');
  }
}

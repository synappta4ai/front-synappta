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
import { finalize, forkJoin } from 'rxjs';
import { mergeMap } from 'rxjs/operators';

import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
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
import { LookIntensity } from '@shared/components/lighting/lighting-templates';
import { SplitResizableDirective } from '@shared/components/split-resizable/split-resizable.directive';
import { preferredImageResolution } from '@utils/image-resolution';

import {
  POSE_SHEET_PIECE_CODE,
  POSE_SHEET_VARIANTS,
  PoseSheetVariant,
  TOOLS_LOADING_POSTER,
  TOOLS_LOADING_VIDEO,
} from '../../interfaces';
import { PoseSheetAnchor, ToolsService } from '../../services';

const REF_MAX_BYTES = 10 * 1024 * 1024;
const REF_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg'];
const MIN_LOADING_MS = 650;
const PROGRESS_EXPECTED_MS = 75_000;

/**
 * Hoja de poses (Herramientas): genera con Gemini 3 Pro Image una hoja
 * estructurada del personaje y la guarda en Recursos como ingrediente
 * character. Las instrucciones son visibles y editables por el usuario.
 */
@Component({
  selector: 'app-pose-sheet',
  imports: [
    GuideOverlay,
    GuidePillComponent,
    FormsModule,
    TranslatePipe,
    Button,
    Message,
    ModelSelectComponent,
    ActiveProjectPickerComponent,
    CollapsiblePanelComponent,
    Tag,
    ServerUrlPipe,
    UiIcon,
    LightingSelectComponent,
    SplitResizableDirective,
  ],
  templateUrl: './pose-sheet.component.html',
  styleUrl: './pose-sheet.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PoseSheetComponent implements OnInit {
  private readonly guide = inject(GuideService);

  protected openGuide(): void {
    this.guide.start(this.guideScope, this.guideSteps);
  }
  // ─── Guía contextual ──────────────────────────────────────────
  protected readonly guideScope = 'pose-sheet.v1';
  protected readonly guideSteps = tourSteps(this.guideScope, [
    {
      id: 'variant',
      target: '[data-guide="pose-variant"]',
      placement: 'right' as const,
    },
    {
      id: 'prompt',
      target: '[data-guide="pose-prompt"]',
      placement: 'right' as const,
    },
    {
      id: 'refs',
      target: '[data-guide="pose-refs"]',
      placement: 'right' as const,
    },
    {
      id: 'generate',
      target: '[data-guide="pose-generate"]',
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

  protected readonly variants = POSE_SHEET_VARIANTS;
  protected readonly loadingVideo = TOOLS_LOADING_VIDEO;
  protected readonly loadingPoster = TOOLS_LOADING_POSTER;

  /** Modelo elegido (nombre del catálogo); el desplegable lista todos los
   *  modelos de imagen disponibles, igual que el Studio. */
  protected readonly selectedModel = signal('');
  /** Modelo completo, para leer su resolución máxima soportada. */
  protected readonly activeModel = signal<AiModel | null>(null);

  /** Resumen visible con el panel contraído: proyecto y modelo elegidos. */
  private readonly projectStore = inject(ActiveProjectStore);
  protected readonly projectSummary = computed(() => this.projectStore.projectName() || null);
  protected readonly modelSummary = computed(() => {
    const model = this.activeModel();
    return model?.display_name || model?.name || null;
  });
  /** Esquema de iluminación / dirección de arte de la hoja. */
  protected readonly lighting = signal<string | null>(null);
  protected readonly lookIntensity = signal<LookIntensity>('medium');

  protected readonly variant = signal<PoseSheetVariant>('body');
  protected readonly defaultPrompt = signal('');
  protected readonly editedPrompt = signal('');
  protected readonly loadingPrompt = signal(false);
  protected readonly promptDirty = computed(() => this.editedPrompt() !== this.defaultPrompt());
  /** La hoja alimenta los videos: 2K o el máximo que soporte el modelo. */
  protected readonly resolution = computed<string | null>(() =>
    preferredImageResolution(this.activeModel()?.defaults?.resolutions),
  );

  protected readonly characterName = signal('');
  protected readonly characterDesc = signal('');

  protected readonly refs = signal<readonly FileAsset[]>([]);
  protected readonly uploadingRefs = signal(false);

  protected readonly generating = signal(false);
  protected readonly progress = signal<number | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<readonly StatusOutput[]>([]);

  private progressTimer: ReturnType<typeof setInterval> | null = null;
  private anchor: PoseSheetAnchor | null = null;
  /** Tarea de la hoja generada: enlaza el recurso guardado con su log. */
  private lastTaskId = '';
  protected readonly saving = signal(false);
  protected readonly savedName = signal<string | null>(null);

  ngOnInit(): void {
    this.loadPrompt('body');
  }

  protected onVariantChange(variant: PoseSheetVariant): void {
    if (variant === this.variant() || this.loadingPrompt()) {
      return;
    }
    this.variant.set(variant);
    this.loadPrompt(variant);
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
    const prompt = this.composePrompt();
    if (!model || !prompt.trim() || this.generating()) {
      return;
    }
    const startedAt = Date.now();
    this.generating.set(true);
    this.progress.set(null);
    this.startProgressRamp();
    this.error.set(null);
    this.result.set([]);
    this.savedName.set(null);
    this.toolsService
      .ensureAnchor(this.translate.instant('TOOLS.ANCHOR_PROJECT'))
      .pipe(
        mergeMap((anchor) => {
          this.anchor = anchor;
          return this.toolsService.generatePoseSheet({
            model,
            prompt,
            resolution: this.resolution() ?? undefined,
            referenceIds: this.refs().map((r) => ({ id: r.id, name: r.filename })),
            look: this.lighting(),
            lookIntensity: this.lookIntensity(),
            eventId: anchor.project.id,
            pieceId: anchor.piece.id,
            pieceCode: POSE_SHEET_PIECE_CODE,
          });
        }),
        mergeMap((gen) => {
          this.lastTaskId = gen.taskId;
          // El modelo de imagen es sincrónico: la respuesta del POST ya trae
          // el resultado, así que lo mostramos sin esperar al polling.
          this.applyOutputs(gen.outputs ?? []);
          return this.toolsService.trackPoseSheet(gen.taskId);
        }),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.finishLoading(startedAt)),
      )
      .subscribe({
        next: (status) => {
          if (
            typeof status.progress_percent === 'number' &&
            status.progress_percent > (this.progress() ?? 0)
          ) {
            this.progress.set(status.progress_percent);
          }
          if (status.status === 'succeeded' || status.status === 'completed') {
            this.applyOutputs(status.outputs ?? []);
          } else if (status.status === 'failed' || status.status === 'cancelled') {
            this.error.set(status.error ?? status.status);
          }
        },
        error: (err: unknown) => this.error.set(err instanceof Error ? err.message : String(err)),
      });
  }

  /** Muestra el resultado (guardado automático incluido) de forma idempotente. */
  private applyOutputs(outputs: readonly StatusOutput[]): void {
    if (outputs.length === 0) {
      return;
    }
    this.result.set(outputs);
    this.progress.set(100);
    // Guardado automático en Recursos como personaje; el botón manual queda
    // como reintento si el auto-guardado falla.
    if (outputs[0]?.url && !this.savedName() && !this.saving()) {
      this.saveAsCharacter();
    }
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
    const wait = Math.max(0, MIN_LOADING_MS - (Date.now() - startedAt));
    if (wait === 0) {
      this.generating.set(false);
      return;
    }
    setTimeout(() => this.generating.set(false), wait);
  }

  protected saveAsCharacter(): void {
    const output = this.result()[0];
    const anchor = this.anchor;
    if (!output?.url || !anchor || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const fallback = `Pose sheet ${new Date().toLocaleDateString()}`;
    this.toolsService
      .savePoseSheetAsCharacter({
        outputUrl: output.url,
        name: this.characterName().trim() || fallback,
        description: this.characterDesc().trim() || undefined,
        eventId: anchor.project.id,
        taskId: this.lastTaskId || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: ({ ingredient }) => this.savedName.set(ingredient.name),
        error: (err: unknown) => this.error.set(err instanceof Error ? err.message : String(err)),
      });
  }

  private loadPrompt(variant: PoseSheetVariant): void {
    this.loadingPrompt.set(true);
    this.toolsService
      .loadSystemPrompt(variant)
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

  private composePrompt(): string {
    const parts = [this.editedPrompt().trim()];
    const name = this.characterName().trim();
    const desc = this.characterDesc().trim();
    const who = [name, desc].filter(Boolean).join(' — ');
    if (who) {
      parts.push(`Character: ${who}`);
    }
    return parts.filter(Boolean).join('\n\n');
  }
}

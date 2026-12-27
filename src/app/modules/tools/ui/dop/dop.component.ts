import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize, forkJoin } from 'rxjs';

import { Button } from 'primeng/button';
import { InputNumber } from 'primeng/inputnumber';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { Tag } from 'primeng/tag';

import { ModelSelectComponent } from '@modules/agency/ui/model-select/model-select.component';
import {
  highlightPrompt,
  PromptSegment,
  PromptTone,
} from '@modules/agency/ui/agency/agency-prompt-highlight';
import { LibraryService } from '@modules/library/services';
import { ServerUrlPipe } from '@pipes/server-url.pipe';
import { CameraMovementSelectComponent } from '@shared/components/camera/camera-movement-select.component';
import { CAMERA_MOVEMENTS } from '@shared/components/camera/camera-movements';
import { cameraMovementPrompt } from '@shared/components/camera/camera-movements';
import { GuideOverlay } from '@shared/components/guide/guide-overlay.component';
import { GuidePillComponent } from '@shared/components/guide/guide-pill.component';
import { GuideService } from '@shared/components/guide/guide.service';
import { tourSteps } from '@shared/components/guide/guide-tours';
import { LightingSelectComponent } from '@shared/components/lighting/lighting-select.component';
import { LIGHTING_TEMPLATES, LookIntensity } from '@shared/components/lighting/lighting-templates';
import { ScrollMirrorDirective } from '@shared/components/scroll-mirror/scroll-mirror.directive';
import { SplitResizableDirective } from '@shared/components/split-resizable/split-resizable.directive';

import {
  ProhancerAsset,
  ProhancerAssetKind,
  ProhancerAssetPayload,
  ProhancerAssetRole,
  ProhancerFormat,
  ProhancerPick,
  ProhancerPrompt,
  ProhancerRefineRequest,
  TOOLS_LOADING_POSTER,
  TOOLS_LOADING_VIDEO,
} from '../../interfaces';
import { ProhancerService } from '../../services';

const ASSET_MAX_BYTES = 25 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const AUDIO_TYPES = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/x-wav'];
const MAX_CUTS = 15;
/** Cerebro preferido por defecto: Deepseek v4.1 Flash 1017. */
const PREFERRED_BRAIN = 'openrouter/deepseek/deepseek-v4.1-flash-1017';

interface RoleOption {
  value: ProhancerAssetRole;
  label: string;
}

interface TaggedAsset extends ProhancerAsset {
  tag: string;
}

/** Asigna @nombre-de-archivo y desambigua duplicados con un sufijo. */
function tagAssets(assets: readonly ProhancerAsset[]): readonly TaggedAsset[] {
  const used = new Map<string, number>();
  return assets.map((asset) => {
    const base = asset.name.trim() || asset.kind;
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    if (count === 1) {
      return { ...asset, tag: '@' + base };
    }
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : '';
    return { ...asset, tag: '@' + stem + '-' + count + ext };
  });
}

/** Tono de color de cada tag según el tipo/rol del asset subido. */
function promptKinds(assets: readonly TaggedAsset[]): ReadonlyMap<string, PromptTone | null> {
  const kinds = new Map<string, PromptTone | null>();
  for (const asset of assets) {
    const key = asset.tag.toLowerCase();
    if (asset.kind === 'video') {
      kinds.set(key, 'video');
      continue;
    }
    if (asset.kind === 'audio') {
      kinds.set(key, 'audio');
      continue;
    }
    switch (asset.role) {
      case 'person':
        kinds.set(key, 'character');
        break;
      case 'environment':
        kinds.set(key, 'location');
        break;
      case 'prop':
        kinds.set(key, 'props');
        break;
      default:
        kinds.set(key, 'product');
    }
  }
  return kinds;
}

function assetKind(mime: string): ProhancerAssetKind | null {
  if (IMAGE_TYPES.includes(mime)) {
    return 'image';
  }
  if (VIDEO_TYPES.includes(mime)) {
    return 'video';
  }
  if (AUDIO_TYPES.includes(mime)) {
    return 'audio';
  }
  return null;
}

function defaultRole(kind: ProhancerAssetKind): ProhancerAssetRole {
  if (kind === 'audio') {
    return 'voiceover';
  }
  if (kind === 'video') {
    return 'reference';
  }
  return 'person';
}

function categoryFor(kind: ProhancerAssetKind): string {
  if (kind === 'video') {
    return 'videos';
  }
  if (kind === 'audio') {
    return 'audio';
  }
  return 'images';
}

/** Tono de la decisión que reportó el cerebro: válido si el id existe en catálogo. */
function cleanPicks(picks: readonly ProhancerPick[] | undefined): Record<number, ProhancerPick> {
  const map: Record<number, ProhancerPick> = {};
  for (const pick of picks ?? []) {
    map[pick.index] = pick;
  }
  return map;
}

/**
 * DoP — Director de fotografía. Recibe prompts escuetos (o prompts con una
 * dirección de arte floja), lee la historia y decide luz, lente, color y
 * cámara de cada corte usando los catálogos de looks y movimientos de cámara.
 * Si el prompt ya trae arte, lo conserva y lo mejora.
 */
@Component({
  selector: 'app-dop',
  imports: [
    GuideOverlay,
    GuidePillComponent,
    FormsModule,
    TranslatePipe,
    Button,
    InputNumber,
    Message,
    Select,
    SelectButton,
    Tag,
    ModelSelectComponent,
    ServerUrlPipe,
    LightingSelectComponent,
    CameraMovementSelectComponent,
    SplitResizableDirective,
    ScrollMirrorDirective,
  ],
  templateUrl: './dop.component.html',
  styleUrl: '../prohancer/prohancer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DopComponent {
  private readonly guide = inject(GuideService);

  protected openGuide(): void {
    this.guide.start(this.guideScope, this.guideSteps);
  }

  protected readonly guideScope = 'dop.v1';
  protected readonly guideSteps = tourSteps(this.guideScope, [
    { id: 'prompt', target: '[data-guide="dop-prompt"]', placement: 'right' as const },
    { id: 'assets', target: '[data-guide="dop-assets"]', placement: 'right' as const },
    { id: 'generate', target: '[data-guide="dop-generate"]', placement: 'right' as const },
  ]);

  private readonly prohancer = inject(ProhancerService);
  private readonly library = inject(LibraryService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly format = signal<ProhancerFormat>('video');
  protected readonly cuts = signal(3);
  protected readonly duration = signal<number | null>(null);
  protected readonly prompt = signal('');
  protected readonly instruction = signal('');
  protected readonly assets = signal<readonly ProhancerAsset[]>([]);
  protected readonly uploading = signal(false);
  protected readonly model = signal('');

  /** Decisiones del cerebro DoP por corte (pueblan los selectores). */
  private readonly picks = signal<Record<number, ProhancerPick>>({});
  private readonly promptLookValues = signal<Record<number, string | null>>({});
  private readonly promptIntensityValues = signal<Record<number, LookIntensity>>({});
  private readonly promptCameraValues = signal<Record<number, string[]>>({});
  private readonly promptLanguages = signal<Record<number, 'en' | 'es'>>({});
  protected readonly translating = signal<number | null>(null);

  protected readonly generating = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<readonly ProhancerPrompt[]>([]);
  protected readonly warnings = signal<readonly string[]>([]);
  protected readonly resultModel = signal('');
  protected readonly copied = signal<number | null>(null);
  protected readonly loadingVideo = TOOLS_LOADING_VIDEO;
  protected readonly loadingPoster = TOOLS_LOADING_POSTER;
  protected readonly preferredBrains: readonly string[] = [PREFERRED_BRAIN];

  protected readonly formatOptions = computed(() => {
    this.translate.currentLang();
    return [
      { value: 'video', label: this.translate.instant('TOOLS.PROHANCER_FORMAT_VIDEO') },
      { value: 'image', label: this.translate.instant('TOOLS.PROHANCER_FORMAT_IMAGE') },
    ];
  });

  protected readonly cutOptions = computed(() => {
    this.translate.currentLang();
    return Array.from({ length: MAX_CUTS }, (_, index) => {
      const value = index + 1;
      return {
        value,
        label: this.translate.instant('TOOLS.PROHANCER_CUTS_OPTION', { count: value }),
      };
    });
  });

  protected readonly taggedAssets = computed(() => tagAssets(this.assets()));
  private readonly promptTones = computed(() => promptKinds(this.taggedAssets()));

  private readonly resultSegments = computed<ReadonlyMap<number, readonly PromptSegment[]>>(() => {
    const kinds = this.promptTones();
    const segments = new Map<number, readonly PromptSegment[]>();
    for (const prompt of this.result()) {
      segments.set(prompt.index, highlightPrompt(prompt.prompt, [], kinds));
    }
    return segments;
  });

  protected readonly canRun = computed(
    () => this.prompt().trim().length > 0 && !this.generating() && !this.uploading(),
  );

  protected readonly metaSummary = computed(() => {
    this.translate.currentLang();
    const format = this.translate.instant(
      this.format() === 'video' ? 'TOOLS.PROHANCER_FORMAT_VIDEO' : 'TOOLS.PROHANCER_FORMAT_IMAGE',
    );
    if (this.format() !== 'video') {
      return format;
    }
    const cuts = this.translate.instant('TOOLS.PROHANCER_META_CUTS', { count: this.cuts() });
    return `${format} \u00b7 ${cuts}`;
  });

  protected pickFor(index: number): ProhancerPick | null {
    return this.picks()[index] ?? null;
  }

  /** Nombre legible de la decisión del DoP para el chip del visor. */
  protected pickLabel(index: number): string | null {
    const pick = this.picks()[index];
    if (!pick) {
      return null;
    }
    const parts: string[] = [];
    if (pick.look_id) {
      parts.push(
        LIGHTING_TEMPLATES.find((template) => template.id === pick.look_id)?.name ?? pick.look_id,
      );
    }
    if (pick.camera_id) {
      parts.push(
        CAMERA_MOVEMENTS.find((movement) => movement.id === pick.camera_id)?.name ?? pick.camera_id,
      );
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }

  protected onFormatChange(value: ProhancerFormat | null): void {
    if (value === 'video' || value === 'image') {
      this.format.set(value);
    }
  }

  protected onInstructionSubmit(event: Event): void {
    event.preventDefault();
    this.run();
  }

  protected onInstructionKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.run();
    }
  }

  protected onFilesPicked(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const files = input ? Array.from(input.files ?? []) : [];
    if (input) {
      input.value = '';
    }
    const picked = files
      .map((file) => ({ file, kind: assetKind(file.type) }))
      .filter(
        (entry): entry is { file: File; kind: ProhancerAssetKind } =>
          entry.kind !== null && entry.file.size <= ASSET_MAX_BYTES,
      );
    if (picked.length === 0) {
      return;
    }
    this.uploading.set(true);
    forkJoin(picked.map(({ file, kind }) => this.library.uploadFile(file, categoryFor(kind))))
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.uploading.set(false)),
      )
      .subscribe({
        next: (uploaded) => {
          const added: ProhancerAsset[] = uploaded.map((asset, index) => {
            const kind = picked[index]?.kind ?? 'image';
            return {
              id: asset.id,
              name: asset.filename,
              kind,
              role: defaultRole(kind),
              url: asset.thumbnail_url || asset.url || '',
            };
          });
          this.assets.update((list) => [...list, ...added]);
        },
        error: () => this.error.set(this.translate.instant('TOOLS.PROHANCER_UPLOAD_ERROR')),
      });
  }

  protected removeAsset(id: string): void {
    this.assets.update((list) => list.filter((asset) => asset.id !== id));
  }

  protected setRole(id: string, role: ProhancerAssetRole): void {
    this.assets.update((list) =>
      list.map((asset) => (asset.id === id ? { ...asset, role } : asset)),
    );
  }

  protected rolesFor(kind: ProhancerAssetKind): RoleOption[] {
    this.translate.currentLang();
    const label = (key: string): string => this.translate.instant(key);
    if (kind === 'audio') {
      return [
        { value: 'voiceover', label: label('TOOLS.PROHANCER_ROLE_VOICEOVER') },
        { value: 'music', label: label('TOOLS.PROHANCER_ROLE_MUSIC') },
        { value: 'dialogue', label: label('TOOLS.PROHANCER_ROLE_DIALOGUE') },
      ];
    }
    if (kind === 'video') {
      return [{ value: 'reference', label: label('TOOLS.PROHANCER_ROLE_REFERENCE') }];
    }
    return [
      { value: 'person', label: label('TOOLS.PROHANCER_ROLE_PERSON') },
      { value: 'product', label: label('TOOLS.PROHANCER_ROLE_PRODUCT') },
      { value: 'environment', label: label('TOOLS.PROHANCER_ROLE_ENVIRONMENT') },
      { value: 'prop', label: label('TOOLS.PROHANCER_ROLE_PROP') },
    ];
  }

  protected segmentsFor(index: number): readonly PromptSegment[] {
    return this.resultSegments().get(index) ?? [];
  }

  protected promptLook(index: number): string | null {
    return this.promptLookValues()[index] ?? null;
  }

  protected promptLookIntensity(index: number): LookIntensity {
    return this.promptIntensityValues()[index] ?? 'medium';
  }

  protected promptCamera(index: number): string[] {
    return this.promptCameraValues()[index] ?? [];
  }

  protected setPromptLook(index: number, value: string | null): void {
    this.promptLookValues.update((map) => ({ ...map, [index]: value }));
  }

  protected setPromptLookIntensity(index: number, value: LookIntensity): void {
    this.promptIntensityValues.update((map) => ({ ...map, [index]: value }));
  }

  protected setPromptCamera(index: number, value: string[]): void {
    this.promptCameraValues.update((map) => ({ ...map, [index]: value }));
  }

  protected updatePromptText(index: number, text: string): void {
    this.result.update((list) =>
      list.map((prompt) => (prompt.index === index ? { ...prompt, prompt: text } : prompt)),
    );
  }

  protected promptLanguage(index: number): 'en' | 'es' {
    return this.promptLanguages()[index] ?? 'en';
  }

  protected translatePrompt(prompt: ProhancerPrompt): void {
    if (this.translating() !== null) {
      return;
    }
    const target = this.promptLanguage(prompt.index) === 'en' ? 'es' : 'en';
    this.translating.set(prompt.index);
    this.error.set(null);
    this.prohancer
      .translate({
        text: prompt.prompt,
        target_language: target,
        model: this.model() || undefined,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.translating.set(null)),
      )
      .subscribe({
        next: (response) => {
          this.updatePromptText(prompt.index, response.text);
          this.promptLanguages.update((map) => ({ ...map, [prompt.index]: target }));
        },
        error: (err: unknown) =>
          this.error.set(this.describeError(err, 'TOOLS.PROHANCER_TRANSLATE_ERROR')),
      });
  }

  protected run(): void {
    if (!this.canRun()) {
      return;
    }
    const payload = this.buildPayload();
    this.generating.set(true);
    this.error.set(null);
    this.warnings.set([]);
    this.result.set([]);
    this.picks.set({});
    this.promptLookValues.set({});
    this.promptIntensityValues.set({});
    this.promptCameraValues.set({});
    this.copied.set(null);
    this.prohancer
      .refine(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.generating.set(false)),
      )
      .subscribe({
        next: (response) => {
          this.result.set(response.prompts ?? []);
          this.applyPicks(response.picks ?? []);
          this.resultModel.set(response.model);
          this.warnings.set(response.warnings ?? []);
          if (this.result().length === 0) {
            this.error.set(this.translate.instant('TOOLS.DOP_EMPTY'));
          }
        },
        error: (err: unknown) => this.error.set(this.describeError(err, 'TOOLS.DOP_ERROR')),
      });
  }

  /** Puebla los selectores de cada corte con la decisión del DoP (sin fijarlos). */
  private applyPicks(picks: readonly ProhancerPick[]): void {
    this.picks.set(cleanPicks(picks));
    this.promptLookValues.set(
      Object.fromEntries(
        picks.filter((pick) => pick.look_id).map((pick) => [pick.index, pick.look_id ?? null]),
      ),
    );
    this.promptIntensityValues.set(
      Object.fromEntries(
        picks
          .filter((pick) => pick.look_id && pick.look_intensity)
          .map((pick) => [pick.index, pick.look_intensity as LookIntensity]),
      ),
    );
    this.promptCameraValues.set(
      Object.fromEntries(
        picks.filter((pick) => pick.camera_id).map((pick) => [pick.index, [pick.camera_id as string]]),
      ),
    );
  }

  protected copy(prompt: ProhancerPrompt): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    void navigator.clipboard.writeText(prompt.prompt).then(() => {
      this.copied.set(prompt.index);
      setTimeout(() => {
        if (this.copied() === prompt.index) {
          this.copied.set(null);
        }
      }, 1600);
    });
  }

  protected copyAll(): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    const text = this.result()
      .map((prompt) => prompt.prompt)
      .join('\n\n');
    void navigator.clipboard.writeText(text).then(() => {
      this.copied.set(-1);
      setTimeout(() => this.copied.set(null), 1600);
    });
  }

  protected reset(): void {
    this.prompt.set('');
    this.instruction.set('');
    this.duration.set(null);
    this.cuts.set(3);
    this.assets.set([]);
    this.picks.set({});
    this.promptLookValues.set({});
    this.promptIntensityValues.set({});
    this.promptCameraValues.set({});
    this.promptLanguages.set({});
    this.result.set([]);
    this.warnings.set([]);
    this.error.set(null);
    this.copied.set(null);
  }

  private buildPayload(): ProhancerRefineRequest {
    const format = this.format();
    const assets: ProhancerAssetPayload[] = this.taggedAssets().map((asset) => ({
      file_id: asset.id,
      name: asset.name,
      tag: asset.tag,
      kind: asset.kind,
      role: asset.role,
    }));
    // Solo viajan como override los cortes que el usuario tocó a mano: el resto
    // queda en manos del DoP.
    const promptOverrides = this.result().flatMap((prompt) => {
      const look = this.promptLookValues()[prompt.index];
      const intensity = this.promptIntensityValues()[prompt.index];
      const promptCamera = this.promptCameraValues()[prompt.index];
      if (look === undefined && intensity === undefined && promptCamera === undefined) {
        return [];
      }
      const cameraBlock = promptCamera?.length ? cameraMovementPrompt(promptCamera) : '';
      return [
        {
          index: prompt.index,
          look_id: look ?? undefined,
          look_intensity: look ? (intensity ?? 'medium') : undefined,
          camera_movements: cameraBlock || undefined,
        },
      ];
    });
    return {
      prompt: this.prompt().trim(),
      format,
      model: this.model() || undefined,
      shot_count: format === 'video' ? this.cuts() : undefined,
      total_duration_s:
        format === 'video' && this.duration() && this.duration()! > 0
          ? this.duration()!
          : undefined,
      assets,
      prompt_overrides: promptOverrides.length ? promptOverrides : undefined,
      user_instruction: this.instruction().trim() || undefined,
    };
  }

  private describeError(err: unknown, fallbackKey = 'TOOLS.DOP_ERROR'): string {
    const http = err as Partial<HttpErrorResponse> | null;
    const payload = http?.error;
    let message = '';
    if (typeof payload === 'string') {
      message = payload;
    } else if (payload && typeof payload === 'object') {
      const body = payload as { message?: unknown };
      if (typeof body.message === 'string') {
        message = body.message;
      }
    }
    if (!message && typeof http?.message === 'string') {
      message = http.message;
    }
    return message.trim() || this.translate.instant(fallbackKey);
  }
}

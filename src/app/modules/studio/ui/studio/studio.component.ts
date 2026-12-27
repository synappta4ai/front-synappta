import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  PLATFORM_ID,
  signal,
  viewChild,
  ViewChild,
  ElementRef,
} from '@angular/core';
import { DatePipe, DecimalPipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { catchError, EMPTY, finalize, forkJoin, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Popover } from 'primeng/popover';
import { Select } from 'primeng/select';
import { PrimeTemplate } from 'primeng/api';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { Message } from 'primeng/message';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import type { GenerateRequest, Modality } from '@modules/agency/interfaces';
import { DEFAULT_IMAGE_MODEL_PREFERENCE } from '@core/constants';
import { AgencyService } from '@modules/agency/services';
import { ModelSelectComponent } from '@modules/agency/ui/model-select/model-select.component';
import { LibraryService } from '@modules/library/services';
import { SendToEditorButtonComponent } from '@modules/editor/ui/send-to-editor-button/send-to-editor-button.component';
import {
  FileAsset,
  Ingredient,
  IngredientWithFiles,
  parseElementMetadata,
} from '@modules/library/interfaces';
import { EventsService } from '@modules/events/services';
import { Event as Project } from '@modules/events/interfaces';
import { ActiveProjectStore } from '@modules/projects/services';
import { ServerUrlPipe } from '@core/pipes/server-url.pipe';
import { GenerationEventsStore } from '@core/store/generation.events';
import { UserSessionStore } from '@core/store/user.session';
import { environment } from '@env/environment';

import { StudioService } from '../../services/studio.service';
import { GenerationQueueService, QueueItem } from '@services/generation-queue.service';
import { StudioModel, StudioModelType, StudioTake } from '../../interfaces';
import { AssetPickerDialogComponent } from '@shared/components/index';
import { AssetEditDialogComponent } from '@shared/components/asset-edit-dialog/asset-edit-dialog';
import { SlidePillDirective } from '@shared/components/slide-pill/slide-pill.directive';
import { TiltDirective } from '@shared/components/tilt/tilt.directive';
import { ImgFadeDirective } from '@shared/components/img-fade/img-fade.directive';
import { ScrollMirrorDirective } from '@shared/components/scroll-mirror/scroll-mirror.directive';
import { UiIcon } from '@shared/components/ui-icon/ui-icon.component';
import { GuideOverlay } from '@shared/components/guide/guide-overlay.component';
import { GuidePillComponent } from '@shared/components/guide/guide-pill.component';
import { GuideService } from '@shared/components/guide/guide.service';
import { GuideStep } from '@shared/components/guide/guide.types';
import { CameraMovementSelectComponent } from '@shared/components/camera/camera-movement-select.component';
import { cameraMovementPrompt } from '@shared/components/camera/camera-movements';
import { LightingSelectComponent } from '@shared/components/lighting/lighting-select.component';
import { LookIntensity } from '@shared/components/lighting/lighting-templates';

interface RatioOption {
  label: string;
  value: string;
  w: number;
  h: number;
}

interface RefSlotDef {
  key: 'character' | 'location' | 'props';
  label: string;
  hint: string;
}

const REF_SLOT_DEFS: RefSlotDef[] = [
  { key: 'character', label: 'STUDIO.SLOT_CHARACTER', hint: 'png, jpeg' },
  { key: 'location', label: 'STUDIO.SLOT_LOCATION', hint: 'png, jpeg' },
  { key: 'props', label: 'STUDIO.SLOT_PROPS', hint: 'png, jpeg' },
];

/** Fila del menú @: recurso (filename) o ingrediente (id de elemento o nombre). */
interface MentionRow {
  key: string;
  kind: 'asset' | 'ingredient';
  asset?: FileAsset;
  ingredient?: Ingredient;
  wrapper?: IngredientWithFiles;
  label: string;
}

@Component({
  selector: 'app-studio',
  imports: [
    FormsModule,
    DatePipe,
    DecimalPipe,
    Button,
    Dialog,
    Popover,
    Select,
    PrimeTemplate,
    Tag,
    Tooltip,
    Message,
    TranslatePipe,
    ServerUrlPipe,
    AssetPickerDialogComponent,
    SendToEditorButtonComponent,
    ModelSelectComponent,
    AssetEditDialogComponent,
    SlidePillDirective,
    TiltDirective,
    ImgFadeDirective,
    ScrollMirrorDirective,
    UiIcon,
    LightingSelectComponent,
    CameraMovementSelectComponent,
    GuideOverlay,
    GuidePillComponent,
  ],
  templateUrl: './studio.component.html',
  styleUrl: './studio.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onShortcut($event)',
    '(window:resize)': 'onWinResize()',
  },
})
export class StudioComponent {
  private readonly studioService = inject(StudioService);
  private readonly queue = inject(GenerationQueueService);
  private readonly agencyService = inject(AgencyService);
  private readonly libraryService = inject(LibraryService);
  private readonly eventsService = inject(EventsService);
  private readonly activeProject = inject(ActiveProjectStore);
  private readonly sessionStore = inject(UserSessionStore);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly translate = inject(TranslateService);
  private readonly guide = inject(GuideService);

  // ─── Workspace layout (solo UI): anchos de columnas redimensionables ──
  private static readonly COLS_KEY = 'studio:colW';
  private static readonly COL_MIN = 260;
  private static readonly COL_MAX = 520;
  protected readonly colLeft = signal(340);
  protected readonly colRight = signal(320);

  // ─── Catalog ───────────────────────────────────────────────────
  protected readonly models = signal<StudioModel[]>([]);
  /** Clips pendientes que los flujos dejaron listos para generar. */
  protected readonly queueItems = this.queue.items;
  protected readonly loadingModels = signal(false);
  protected readonly selectedModel = signal<StudioModel | null>(null);

  /** true solo para modelos que corren en el inference worker (downloaded):
      prompt negativo y seed se muestran/usan únicamente para esos modelos. */
  protected readonly workerModel = computed(() => this.selectedModel()?.type === 'downloaded');

  protected readonly videoModels = computed(() =>
    this.models().filter((m) => m.modality === 'video'),
  );
  protected readonly imageModels = computed(() =>
    this.models().filter((m) => m.modality === 'image'),
  );

  /** Modelo del worker que agranda una imagen (mode "upscale"). */
  protected readonly upscaleModel = computed(() => this.selectedModel()?.upscale === true);

  /**
   * Ingredientes que acepta el modelo elegido (tabs de la cabecera del panel
   * «Modelo»): texto siempre, más imagen/video/audio según el catálogo.
   */
  protected readonly selectedInputs = computed<string[]>(() => {
    const src = this.selectedModel()?.source;
    if (!src) {
      return [];
    }
    const kinds = ['text'];
    const modalities = new Set((src.input_modalities ?? []).map((m) => m.toLowerCase()));
    if (
      modalities.has('image') ||
      (src.max_references ?? 0) > 0 ||
      !!src.image_endpoint
    ) {
      kinds.push('image');
    }
    if (modalities.has('video')) {
      kinds.push('video');
    }
    if (modalities.has('audio')) {
      kinds.push('audio');
    }
    return kinds;
  });

  /** Clases del icono de cada ingrediente (`md` base + glifo). */
  protected inputIcon(kind: string): string {
    switch (kind) {
      case 'image':
        return 'md md-image';
      case 'video':
        return 'md md-videocam';
      case 'audio':
        return 'md md-play_circle';
      default:
        return 'md md-text_fields';
    }
  }

  /** Tooltip de una tab: qué ingrediente acepta el modelo. */
  protected inputHint(kind: string): string {
    return this.translate.instant('SHARED.MODEL_ACCEPTS', {
      kind: this.translate.instant('SHARED.INGREDIENT_' + kind.toUpperCase()),
    });
  }

  protected readonly mode = signal<'video' | 'image'>('video');
  protected readonly modeModels = computed(() =>
    this.mode() === 'video' ? this.videoModels() : this.imageModels(),
  );

  // ─── Prompt & params ───────────────────────────────────────────
  protected readonly prompt = signal('');
  protected readonly negativePrompt = signal('');
  /** Video/imagen verticales (9:16): el contenido se ve en smartphones. */
  protected readonly ratio = signal('9:16');
  /** Animación del visor mientras una toma se encola o se genera. */
  protected readonly loadingVideo = './assets/tools/animation.mp4';
  protected readonly resolution = signal('720p');
  /** Esquema de iluminación / dirección de arte para la generación. */
  protected readonly lighting = signal<string | null>(null);
  /** Intensidad del look elegida (default media). */
  protected readonly lookIntensity = signal<LookIntensity>('medium');
  /** Movimientos de cámara para el clip. */
  protected readonly camera = signal<string[]>([]);
  protected readonly duration = signal(5);
  protected readonly seed = signal('');

  protected readonly ratioOptions: RatioOption[] = [
    { label: '16:9', value: '16:9', w: 16, h: 9 },
    { label: '9:16', value: '9:16', w: 9, h: 16 },
    { label: '1:1', value: '1:1', w: 1, h: 1 },
    { label: '4:3', value: '4:3', w: 4, h: 3 },
    { label: '3:4', value: '3:4', w: 3, h: 4 },
    { label: '21:9', value: '21:9', w: 21, h: 9 },
  ];
  protected readonly ratioSelectOptions = this.ratioOptions.map((r) => ({
    label: r.label,
    value: r.value,
  }));

  /**
   * Ratio dibujado en el canvas del visor: el del take seleccionado cuando
   * hay uno (cada toma guarda el suyo), o el elegido en el formulario.
   */
  protected readonly canvasRatio = computed<{ w: number; h: number }>(() => {
    const take = this.selectedTake();
    const value = (take?.ratio || this.ratio() || '9:16').trim();
    const known = this.ratioOptions.find((r) => r.value === value);
    if (known) {
      return { w: known.w, h: known.h };
    }
    const [w, h] = value.split(':').map((n) => parseFloat(n));
    return w > 0 && h > 0 ? { w, h } : { w: 9, h: 16 };
  });

  /** Aspect numérico (w/h) para la CSS var --canvas-ar del visor. */
  protected readonly canvasAr = computed(() => {
    const { w, h } = this.canvasRatio();
    return (w / h).toFixed(4);
  });

  /** Resoluciones que soporta el modelo elegido (fallback: 480p-1080p). */
  protected readonly resolutionOptions = computed<string[]>(() => {
    const res = this.selectedModel()?.source?.defaults?.resolutions;
    return res && res.length > 0 ? [...res] : ['480p', '720p', '1080p'];
  });

  /** Ratios que soporta el modelo elegido (null = mostrar todos). */
  protected readonly allowedRatios = computed<Set<string> | null>(() => {
    const ratios = this.selectedModel()?.source?.defaults?.ratios;
    return ratios && ratios.length > 0 ? new Set(ratios) : null;
  });

  protected readonly visibleRatioOptions = computed<RatioOption[]>(() => {
    const allowed = this.allowedRatios();
    return allowed ? this.ratioOptions.filter((r) => allowed.has(r.value)) : this.ratioOptions;
  });
  protected readonly refSlotDefs = REF_SLOT_DEFS;
  protected readonly refSlots = signal<Record<RefSlotDef['key'], string | null>>({
    character: null,
    location: null,
    props: null,
  });
  /** Slot recibiendo upload en este momento (para el spinner del slot). */
  protected readonly uploadingSlot = signal<RefSlotDef['key'] | null>(null);
  /** Límite de tamaño por imagen de referencia. */
  protected readonly maxRefBytes = 10 * 1024 * 1024;
  protected readonly maxRefLabel = '10 MB';
  protected readonly maxSelectedRefs = 12;
  protected readonly refError = signal<string | null>(null);
  private refErrorTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * Duration range allowed by the selected model. API models declare their
   * supported durations in defaults.durations (e.g. Seedance 2.5 goes up to
   * 60s); downloaded worker models fall back to the 3–10s local range.
   */
  protected readonly durationRange = computed<{ min: number; max: number; step: number }>(() => {
    const durations = this.selectedModel()?.source?.defaults?.durations ?? [];
    const valid = [...new Set(durations.filter((d) => d > 0))].sort((a, b) => a - b);
    if (valid.length === 0) {
      return { min: 3, max: 10, step: 1 };
    }
    return { min: valid[0], max: valid[valid.length - 1], step: 1 };
  });

  /** Human hint under the slider: model-supported span. */
  protected readonly durationHint = computed(() => {
    const { min, max } = this.durationRange();
    const fmt = (s: number) =>
      s >= 60 ? `${Math.floor(s / 60)}m${s % 60 ? ' ' + (s % 60) + 's' : ''}` : `${s}s`;
    return min === max
      ? this.translate.instant('STUDIO.DURATION_ONLY', { range: fmt(min) })
      : `${fmt(min)} – ${fmt(max)}`;
  });

  // ─── Reference assets ──────────────────────────────────────────
  protected readonly assets = signal<FileAsset[]>([]);
  protected readonly selectedAssetIds = signal<Set<string>>(new Set());
  protected readonly loadingAssets = signal(false);
  protected readonly uploading = signal(false);
  protected readonly showAssetGallery = signal(false);
  /** true tras auto-abrir Referencias por una mención (una sola vez). */
  private refsAutoOpened = false;

  /**
   * Grilla del panel Referencias (máx. 4): los seleccionados — incluidos los
   * recursos expandidos de los ingredientes citados @ — van primero, para
   * que sus miniaturas se vean aunque la biblioteca sea grande.
   */
  protected readonly refGridAssets = computed<FileAsset[]>(() => {
    const selected = this.selectedAssetIds();
    const list = this.assets();
    return [
      ...list.filter((a) => selected.has(a.id)),
      ...list.filter((a) => !selected.has(a.id)),
    ].slice(0, 4);
  });

  // ─── Menciones @ en el prompt ─────────────────────────────────
  /** Assets citados en el prompt como @Nombre (en orden de aparición). */
  protected readonly mentionedAssets = signal<FileAsset[]>([]);
  /** Ingredientes citados en el prompt como @Nombre (expanden a sus archivos). */
  protected readonly mentionedIngredients = signal<IngredientWithFiles[]>([]);
  /** Catálogo de ingredientes (con sus archivos) disponible para el menú @. */
  protected readonly ingredients = signal<IngredientWithFiles[]>([]);
  /** true mientras el menú @ está abierto con candidatos filtrados. */
  protected readonly mentionMenuOpen = signal(false);
  /** Consulta activa tras el @ (sin incluirlo). */
  protected readonly mentionQuery = signal('');
  /** Índice resaltado en el menú de candidatos (teclado). */
  protected readonly mentionHighlight = signal(0);
  /** Posición (en px) del menú relativa al wrapper del textarea. */
  protected readonly mentionMenuPos = signal<{ top: number; left: number } | null>(null);
  /** @-query abierto actualmente: [start, end) dentro del texto. */
  private mentionRange: { start: number; end: number } | null = null;
  @ViewChild('promptTextarea') private promptTextareaRef?: ElementRef<HTMLTextAreaElement>;

  /** Textarea del prompt (viewChild con locator string devuelve ElementRef). */
  private get promptTextarea(): HTMLTextAreaElement | undefined {
    return this.promptTextareaRef?.nativeElement;
  }

  /** Acción primaria del estado vacío del reel: lleva al prompt y lo enfoca. */
  protected focusPrompt(): void {
    const el = this.promptTextarea;
    if (!el) {
      return;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true });
  }

  /** Filas del menú @: primero ids de elemento, luego recursos, luego nombres. */
  protected readonly mentionRows = computed<MentionRow[]>(() => {
    const query = this.mentionQuery().trim().toLowerCase();
    const mentionedAssets = new Set(this.mentionedAssets().map((a) => a.id));
    const mentionedIngs = new Set(this.mentionedIngredients().map((i) => i.ingredient.name));
    const matches = (label: string) => !query || label.toLowerCase().includes(query);

    const rows: MentionRow[] = [];
    const seenIngs = new Set<string>();

    // 1) Elementos con @id: tienen prioridad sobre filenames y nombres.
    for (const ing of this.ingredients()) {
      const id = this.elementIdOf(ing.ingredient);
      if (id && !mentionedIngs.has(ing.ingredient.name) && matches(id)) {
        rows.push({
          key: `ing:${ing.ingredient.id}`,
          kind: 'ingredient',
          ingredient: ing.ingredient,
          wrapper: ing,
          label: id,
        });
        seenIngs.add(ing.ingredient.id);
      }
    }

    // 2) Recursos (imágenes) de la biblioteca.
    for (const a of this.assets()) {
      if (
        (a.mime_type ?? '').startsWith('image/') &&
        !mentionedAssets.has(a.id) &&
        matches(a.filename)
      ) {
        rows.push({ key: `asset:${a.id}`, kind: 'asset', asset: a, label: a.filename });
      }
    }

    // 3) Ingredientes sin id (o cuyo id no matcheó), por nombre.
    for (const ing of this.ingredients()) {
      if (seenIngs.has(ing.ingredient.id) || mentionedIngs.has(ing.ingredient.name)) {
        continue;
      }
      if (matches(ing.ingredient.name)) {
        rows.push({
          key: `ing:${ing.ingredient.id}`,
          kind: 'ingredient',
          ingredient: ing.ingredient,
          wrapper: ing,
          label: ing.ingredient.name,
        });
      }
    }

    return rows.slice(0, 8);
  });

  /** Compat: filas planas del menú. */
  protected readonly mentionCandidates = computed(() => this.mentionRows());

  /** Tokens @ del texto para el overlay: válidos = asset conocido. */
  protected readonly promptMentionTokens = computed<
    { start: number; end: number; filename: string; valid: boolean }[]
  >(() => {
    const byName = this.mentionNameMap();
    return this.scanMentionTokens(this.prompt(), byName).map((t) => ({
      start: t.start,
      end: t.end,
      filename: t.name,
      valid: true,
    }));
  });

  /**
   * Mapa de nombres citables tras un @: filenames de assets + nombres de
   * ingredientes (un ingrediente no pisa el nombre de un asset existente).
   */
  private mentionNameMap(): Map<
    string,
    { kind: 'asset' | 'ingredient'; asset?: FileAsset; ing?: IngredientWithFiles }
  > {
    const map = new Map<
      string,
      { kind: 'asset' | 'ingredient'; asset?: FileAsset; ing?: IngredientWithFiles }
    >();
    // IDs de elemento con prioridad: si un id coincide con un filename o con
    // un nombre de ingrediente, manda el id.
    for (const ing of this.ingredients()) {
      const id = this.elementIdOf(ing.ingredient);
      if (id && !map.has(id)) {
        map.set(id, { kind: 'ingredient', ing });
      }
    }
    for (const a of this.assets()) {
      if (!map.has(a.filename)) {
        map.set(a.filename, { kind: 'asset', asset: a });
      }
    }
    for (const ing of this.ingredients()) {
      if (!map.has(ing.ingredient.name)) {
        map.set(ing.ingredient.name, { kind: 'ingredient', ing });
      }
    }
    return map;
  }

  /** ID de elemento citable del ingrediente ('@Mario' → 'Mario'); '' si no tiene. */
  private elementIdOf(ing: Ingredient): string {
    const raw = parseElementMetadata(ing.metadata).element_id ?? '';
    return raw.replace(/^@/, '');
  }

  /** Etiqueta citable del ingrediente: id de elemento con prioridad, si existe. */
  protected mentionLabelOf(ing: IngredientWithFiles): string {
    return this.elementIdOf(ing.ingredient) || ing.ingredient.name;
  }

  /**
   * Escanea el texto buscando menciones @citables: tras cada @ matchea el
   * nombre conocido MÁS LARGO (ingredientes y filenames pueden contener
   * espacios, así que el regex por palabra no alcanza).
   * Devuelve tokens [start, end) solo para nombres presentes en el mapa.
   */
  private scanMentionTokens(
    text: string,
    byName: Map<
      string,
      { kind: 'asset' | 'ingredient'; asset?: FileAsset; ing?: IngredientWithFiles }
    >,
  ): { start: number; end: number; name: string }[] {
    if (!byName.size) {
      return [];
    }
    const sorted = [...byName.keys()].sort((a, b) => b.length - a.length);
    const tokens: { start: number; end: number; name: string }[] = [];
    let i = text.indexOf('@');
    while (i !== -1) {
      const rest = text.slice(i + 1);
      const name = sorted.find((n) => rest.startsWith(n));
      if (name) {
        tokens.push({ start: i, end: i + 1 + name.length, name });
        i = text.indexOf('@', i + 1 + name.length);
      } else {
        i = text.indexOf('@', i + 1);
      }
    }
    return tokens;
  }

  /** Quita los tokens @citables del texto (deja el prompt limpio para el backend). */
  private stripMentions(text: string): string {
    const byName = this.mentionNameMap();
    let out = '';
    let cursor = 0;
    for (const t of this.scanMentionTokens(text, byName)) {
      out += text.slice(cursor, t.start);
      cursor = t.end;
    }
    return out + text.slice(cursor);
  }

  /**
   * HTML del overlay que espeja el textarea: texto plano con los tokens @
   * de assets conocidos envueltos en <span class="mention-token">. El escape
   * de HTML evita inyección desde filenames con caracteres especiales.
   */
  protected readonly mentionOverlayHtml = computed<string>(() => {
    const text = this.prompt();
    if (!text) {
      return '';
    }
    const escape = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const byName = this.mentionNameMap();
    let html = '';
    let cursor = 0;
    for (const t of this.scanMentionTokens(text, byName)) {
      html += escape(text.slice(cursor, t.start));
      html += `<span class="mention-token">${escape(text.slice(t.start, t.end))}</span>`;
      cursor = t.end;
    }
    html += escape(text.slice(cursor));
    return html + '\n';
  });

  /** Re-parsea las menciones @ válidas (assets e ingredientes) del texto. */
  private syncMentionsFromText(): void {
    const byName = this.mentionNameMap();
    const foundAssets: FileAsset[] = [];
    const foundIngs: IngredientWithFiles[] = [];
    const seenAssets = new Set<string>();
    const seenIngs = new Set<string>();
    for (const t of this.scanMentionTokens(this.prompt(), byName)) {
      const entry = byName.get(t.name);
      if (!entry) {
        continue;
      }
      if (entry.kind === 'asset' && entry.asset && !seenAssets.has(entry.asset.id)) {
        seenAssets.add(entry.asset.id);
        foundAssets.push(entry.asset);
      } else if (
        entry.kind === 'ingredient' &&
        entry.ing &&
        !seenIngs.has(entry.ing.ingredient.id)
      ) {
        seenIngs.add(entry.ing.ingredient.id);
        foundIngs.push(entry.ing);
      }
    }
    this.mentionedAssets.set(foundAssets);
    this.mentionedIngredients.set(foundIngs);
  }

  /** Ingrediente citado → TODOS sus file_ids vinculados (via /ingredients). */
  private assetsOfIngredient(ing: IngredientWithFiles): FileAsset[] {
    const byId = new Map(this.assets().map((a) => [a.id, a]));
    const out: FileAsset[] = [];
    for (const file of ing.files ?? []) {
      const known = byId.get(file.file_id);
      if (known) {
        out.push(known);
        continue;
      }
      // Recurso no presente en la lista local: sintetizarlo desde el índice.
      out.push({
        id: file.file_id,
        filename: file.filename ?? file.file_id,
        url: file.url,
        thumbnail_url: file.thumbnail_url,
        mime_type: file.mime_type,
        size: null,
        sha256: null,
        category: file.category,
        format: file.format,
        storage: null,
        trashed: false,
        ingredients: [
          { id: ing.ingredient.id, type: ing.ingredient.type, name: ing.ingredient.name },
        ],
        created_at: '',
        updated_at: '',
      });
    }
    return out;
  }

  /** Conteo de recursos de un ingrediente (para el chip). */
  protected assetsOfIngredientCount(ing: IngredientWithFiles): number {
    return (ing.files ?? []).length;
  }

  /** Sincroniza selección y slots con las menciones @ (recursos + ingredientes). */
  private syncSelectionWithMentions(): void {
    // Los ingredientes expanden a TODOS sus recursos citables.
    const expanded: FileAsset[] = [...this.mentionedAssets()];
    for (const ing of this.mentionedIngredients()) {
      for (const asset of this.assetsOfIngredient(ing)) {
        if (!expanded.some((a) => a.id === asset.id)) {
          expanded.push(asset);
        }
      }
    }

    // Selección: toda mención/expansión queda seleccionada (hasta el máximo).
    this.selectedAssetIds.update((prev) => {
      const next = new Set(prev);
      for (const a of expanded) {
        if (next.size >= this.maxSelectedRefs) break;
        next.add(a.id);
      }
      return next;
    });

    // Slots: llenar vacíos con menciones tipadas por orden (character → location → props).
    const slots = { ...this.refSlots() };
    const keys: RefSlotDef['key'][] = ['character', 'location', 'props'];
    for (const asset of expanded) {
      if ((asset.mime_type ?? '').startsWith('image/')) {
        // Idempotencia: un asset ya ubicado en algún slot no se vuelve a colocar.
        if (Object.values(slots).includes(asset.id)) {
          continue;
        }
        const free = keys.find((k) => !slots[k]);
        if (free) {
          slots[free] = asset.id;
        }
      }
    }
    this.refSlots.set(slots);

    // Auto-abrir Referencias la primera vez que una mención agrega refs.
    const mentions = this.mentionedAssets().length + this.mentionedIngredients().length;
    if (mentions === 0) {
      this.refsAutoOpened = false;
    } else if (!this.refsAutoOpened) {
      this.refsAutoOpened = true;
      this.showAssetGallery.set(true);
    }
  }

  /** ngModelChange del textarea: re-parsea menciones y menú @. */
  protected onPromptInput(value: string): void {
    this.prompt.set(value);
    this.syncMentionsFromText();
    this.syncSelectionWithMentions();
    this.updateMentionState();
  }

  /** Detecta el @ bajo el cursor y abre/cierra/actualiza el menú. */
  private updateMentionState(): void {
    const textarea = this.promptTextarea;
    if (!textarea) {
      this.closeMentionMenu();
      return;
    }
    const caret = textarea.selectionStart ?? 0;
    const upto = this.prompt().slice(0, caret);
    const match = upto.match(/@([^@\s]*)$/);
    if (!match) {
      this.closeMentionMenu();
      return;
    }
    const start = caret - match[0].length;
    this.mentionRange = { start, end: caret };
    this.mentionQuery.set(match[1]);
    if (this.mentionCandidates().length === 0) {
      this.closeMentionMenu();
      return;
    }
    if (!this.mentionMenuOpen()) {
      this.mentionHighlight.set(0);
    }
    this.mentionMenuOpen.set(true);
    this.mentionMenuPos.set(this.computeMenuPos(textarea, start));
  }

  /** Posición del menú: sobre el caret usando un espejo de texto oculto. */
  private computeMenuPos(
    textarea: HTMLTextAreaElement,
    caretIndex: number,
  ): { top: number; left: number } {
    const mirror = document.createElement('div');
    const style = getComputedStyle(textarea);
    const props = [
      'fontFamily',
      'fontSize',
      'fontWeight',
      'letterSpacing',
      'lineHeight',
      'paddingTop',
      'paddingLeft',
      'paddingRight',
      'borderWidth',
      'boxSizing',
      'width',
      'whiteSpace',
      'wordWrap',
    ] as const;
    for (const prop of props) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mirror.style as any)[prop] = (style as any)[prop];
    }
    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.wordWrap = 'break-word';
    mirror.textContent = this.prompt().slice(0, caretIndex);
    const marker = document.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);
    document.body.appendChild(mirror);
    const mirrorRect = mirror.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    document.body.removeChild(mirror);
    const wrapperRect = (textarea.parentElement ?? textarea).getBoundingClientRect();
    const hostRect = textarea.getBoundingClientRect();
    const styleFloat = parseFloat(style.paddingTop) || 0;
    const left = Math.max(
      0,
      Math.min(
        markerRect.left - mirrorRect.left + (parseFloat(style.paddingLeft) || 0),
        wrapperRect.width - 280,
      ),
    );
    // Línea del caret (top relativo al textarea) + padding + borde del host.
    const caretLineTop = markerRect.top - mirrorRect.top + styleFloat;
    const hostOffsetTop = hostRect.top - wrapperRect.top + (parseFloat(style.borderTopWidth) || 0);
    const below = hostOffsetTop + caretLineTop + 8;
    // Si el menú (240px) no entra por abajo, abrir hacia arriba.
    const top =
      below + 240 > wrapperRect.height ? Math.max(0, hostOffsetTop + caretLineTop - 248) : below;
    return { top, left };
  }

  protected closeMentionMenu(): void {
    this.mentionMenuOpen.set(false);
    this.mentionQuery.set('');
    this.mentionRange = null;
    this.mentionMenuPos.set(null);
  }

  /** Inserta la mención elegida (recurso o ingrediente) en el token @ parcial. */
  protected pickMention(row: MentionRow): void {
    const range = this.mentionRange;
    const textarea = this.promptTextarea;
    if (!range || !textarea) {
      return;
    }
    const label = row.label;
    const text = this.prompt();
    const insert = `@${label} `;
    const next = text.slice(0, range.start) + insert + text.slice(range.end);
    this.prompt.set(next);
    this.closeMentionMenu();
    this.syncMentionsFromText();
    this.syncSelectionWithMentions();
    const caret = range.start + insert.length;
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    });
  }

  /** Teclas del menú @: flechas, Enter/Tab eligen, Escape cierra. */
  protected onMentionKeydown(event: KeyboardEvent): void {
    if (!this.mentionMenuOpen()) {
      return;
    }
    const candidates = this.mentionCandidates();
    if (candidates.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.mentionHighlight.update((i) => (i + 1) % candidates.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.mentionHighlight.update((i) => (i - 1 + candidates.length) % candidates.length);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      const picked = candidates[this.mentionHighlight()];
      if (picked) {
        this.pickMention(picked);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMentionMenu();
    }
  }

  /** Quita una mención @ del texto (chip de recurso o ingrediente). */
  protected removeMention(target: FileAsset | IngredientWithFiles): void {
    const isAsset = 'filename' in target;
    // Un ingrediente puede estar citado por id de elemento o por nombre.
    const labels = isAsset
      ? [target.filename]
      : [...new Set([this.mentionLabelOf(target), target.ingredient.name])];
    const body = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const re = new RegExp(`@(${body})\\s?`, 'g');
    this.prompt.update((text) => text.replace(re, ''));
    // Quitar la mención también libera sus recursos: selección y slots.
    const removedIds = new Set(
      isAsset ? [target.id] : this.assetsOfIngredient(target).map((a) => a.id),
    );
    // Quitar la mención también la saca de las refs del reuso: no debe viajar
    // al generar por el solo hecho de venir de la toma original.
    this.reusedRefIds.update((ids) => ids.filter((id) => !removedIds.has(id)));
    this.selectedAssetIds.update((prev) => {
      const next = new Set(prev);
      for (const id of removedIds) {
        next.delete(id);
      }
      return next;
    });
    this.refSlots.update((slots) => {
      const out = { ...slots };
      for (const key of Object.keys(out) as RefSlotDef['key'][]) {
        if (out[key] && removedIds.has(out[key]!)) {
          out[key] = null;
        }
      }
      return out;
    });
    this.syncMentionsFromText();
    this.syncSelectionWithMentions();
  }

  /** Icono PrimeNG por tipo de ingrediente (menú y chips). */
  protected ingredientIcon(type: string): string {
    switch (type) {
      case 'character':
        return 'md md-person';
      case 'location':
        return 'md md-place';
      case 'prop':
        return 'md md-inventory_2';
      default:
        return 'md md-label';
    }
  }

  /** Etiqueta legible del tipo de ingrediente. */
  protected ingredientTypeLabel(type: string): string {
    switch (type) {
      case 'character':
        return this.translate.instant('STUDIO.ING_CHARACTER');
      case 'location':
        return this.translate.instant('STUDIO.ING_LOCATION');
      case 'prop':
        return this.translate.instant('STUDIO.ING_PROP');
      default:
        return type;
    }
  }

  /** Carga el catálogo de ingredientes para el menú @. */
  private loadIngredients(): void {
    this.libraryService
      .listIngredients()
      .pipe(catchError(() => EMPTY))
      .subscribe((ings) => {
        this.ingredients.set(ings);
        // Un reuso puede setear el prompt antes de que llegue el catálogo: los
        // @ recién ahora resuelven a sus ingredientes/recursos.
        this.syncMentionsFromText();
        this.syncSelectionWithMentions();
      });
  }

  // ─── Proyecto (centralización de recursos) ──────────────
  protected readonly projects = signal<Project[]>([]);
  protected readonly projectOptions = computed(() =>
    this.projects().map((p) => ({ label: p.name, value: p.id })),
  );
  protected readonly selectedProjectId = signal<string | null>(null);
  protected readonly loadingProjects = signal(false);
  protected readonly selectedProject = computed(
    () => this.projects().find((p) => p.id === this.selectedProjectId()) ?? null,
  );
  /** Nombre tipeado para la creación rápida de proyecto (modal). */
  protected readonly newProjectName = signal('');
  /** true mientras crea el proyecto rápido. */
  protected readonly creatingProject = signal(false);

  // ─── Takes (global generation-events store) ───────────────────
  protected readonly eventsStore = inject(GenerationEventsStore);
  protected readonly takes = this.eventsStore.events;
  protected readonly selectedTakeId = signal<string | null>(null);
  protected readonly selectedTake = computed(
    () => this.takes().find((t) => t.id === this.selectedTakeId()) ?? null,
  );

  // ─── Modal de detalle del take ───────────────────────────
  protected readonly takeDetailId = signal<string | null>(null);
  protected readonly takeDetailVisible = signal(false);
  /** Toma mostrada en el modal (null mientras está cerrado). */
  protected readonly detailTake = computed(() =>
    this.takeDetailVisible()
      ? (this.takes().find((t) => t.id === this.takeDetailId()) ?? null)
      : null,
  );
  /** Nombre del usuario en sesión (las tomas del reel son propias). */
  protected readonly sessionUserLabel = computed(() => {
    const u = this.sessionStore.currentUser();
    if (!u) return '';
    return [u.name, u.surname].filter(Boolean).join(' ').trim() || u.username;
  });
  protected readonly activeTakes = this.eventsStore.active;
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  private takeCounter = 0;

  // ─── Historial por día: agrupación del reel + recuperar sesión ──
  protected readonly sessionDate = this.eventsStore.sessionDate;

  // Retención de cámaras: 60 días guardados en el backend. La sección
  // Studio solo muestra los últimos 7 días con actividad (chips + acordeón).
  private static readonly HISTORY_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;
  private static readonly HISTORY_VISIBLE_DAYS = 7;
  private static readonly HISTORY_PAGE_LIMIT = 200;

  /** Días (ISO desc) con generaciones de video, según el backend (hasta 60d). */
  protected readonly historyDays = signal<{ key: string; label: string; count: number }[]>([]);
  /** Días visibles en la sección Studio: máximo 7, los más recientes. */
  protected readonly visibleHistoryDays = computed(() =>
    this.historyDays().slice(0, StudioComponent.HISTORY_VISIBLE_DAYS),
  );
  protected readonly loadingDays = signal(false);
  private daysRequested = false;
  private readonly destroyRef = inject(DestroyRef);

  /**
   * Día expandido del reel; null = auto (el más reciente), '' = ninguno.
   * Acordeón de un solo día abierto para no mostrar una lista
   * interminable de videos en la columna.
   */
  protected readonly openDay = signal<string | null>(null);

  protected isDayOpen(key: string, firstKey: string | null): boolean {
    const open = this.openDay();
    const effective = open === null ? firstKey : open === '' ? null : open;
    return effective === key;
  }

  protected toggleDayGroup(key: string, firstKey: string | null): void {
    this.openDay.set(this.isDayOpen(key, firstKey) ? '' : key);
  }

  /** Elige un día del historial (null = volver al reel en vivo). */
  protected pickDay(key: string | null): void {
    this.openDay.set(null);
    if (!key) {
      this.clearSession();
      return;
    }
    this.eventsStore.loadSession(key);
  }

  /** Consulta (una sola vez) los días con generaciones (ventana de 60 días). */
  private ensureHistoryDays(): void {
    if (this.daysRequested || !isPlatformBrowser(this.platformId)) {
      return;
    }
    this.daysRequested = true;
    this.loadingDays.set(true);
    const toMs = Date.now();
    const fromMs = toMs - StudioComponent.HISTORY_WINDOW_MS;
    this.agencyService
      .taskHistory({
        from: new Date(fromMs).toISOString(),
        to: new Date(toMs).toISOString(),
        resource_type: 'video',
        limit: StudioComponent.HISTORY_PAGE_LIMIT,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingDays.set(false)),
        catchError(() => EMPTY),
      )
      .subscribe((logs) => {
        const counts = new Map<string, number>();
        for (const log of logs ?? []) {
          if (!log.task_id || log.task_id === '<no-task>') {
            continue;
          }
          const key = this.dayKey(new Date(log.created_at).getTime());
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        this.historyDays.set(
          [...counts.entries()]
            .sort((a, b) => (a[0] < b[0] ? 1 : -1))
            .map(([key, count]) => ({ key, count, label: this.dayLabel(key) })),
        );
      });
  }

  /** Orden "resultados arriba": Listo → en curso → error/cancelado. */
  private static statusRank(status: StudioTake['status']): number {
    return status === 'succeeded' ? 0 : status === 'failed' || status === 'cancelled' ? 2 : 1;
  }

  /**
   * Reel agrupado por día (más reciente arriba); dentro de cada día los
   * resultados van primero y la cola de trabajos en curso después. Con una
   * sesión de historial activa solo se muestra ese día.
   */
  protected readonly reelGroups = computed<{ key: string; label: string; takes: StudioTake[] }[]>(
    () => {
      const project = this.selectedProject();
      const session = this.sessionDate();
      // Con un proyecto seleccionado, el reel muestra TODAS sus generaciones
      // (el trabajo de un proyecto cruza días): el filtro por día cede.
      const visible = this.takes().filter((t) =>
        project
          ? t.request?.event_id === project.id || t.eventName === project.name
          : !session || this.dayKey(t.createdAt) === session,
      );
      const groups = new Map<string, StudioTake[]>();
      for (const take of visible) {
        const key = this.dayKey(take.createdAt);
        const list = groups.get(key);
        if (list) {
          list.push(take);
        } else {
          groups.set(key, [take]);
        }
      }
      return [...groups.entries()]
        .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
        .map(([key, list]) => ({
          key,
          label: this.dayLabel(key),
          takes: list.sort(
            (a, b) =>
              StudioComponent.statusRank(a.status) - StudioComponent.statusRank(b.status) ||
              b.createdAt - a.createdAt,
          ),
        }));
    },
  );

  /** Clave del grupo más reciente (día auto-expandido del acordeón). */
  protected readonly firstGroupKey = computed(() => this.reelGroups()[0]?.key ?? null);

  /** Clave local YYYY-MM-DD de un timestamp. */
  protected dayKey(ts: number): string {
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /** Etiqueta del día: Hoy / Ayer / fecha corta local. */
  protected dayLabel(key: string): string {
    if (key === this.dayKey(Date.now())) {
      return this.translate.instant('STUDIO.TODAY');
    }
    if (key === this.dayKey(Date.now() - 24 * 60 * 60 * 1000)) {
      return this.translate.instant('STUDIO.YESTERDAY');
    }
    return new Date(`${key}T00:00:00`).toLocaleDateString(undefined, {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    });
  }

  /** Sale del modo sesión: el reel vuelve a mostrar todos los días. */
  protected clearSession(): void {
    this.openDay.set(null);
    this.eventsStore.clearSession();
  }

  /** Duration popover (slider) anchored to the prompt-foot chip. */
  /** Selector de modelos del panel: el botón de recargar le pide refrescar. */
  private readonly modelSelect = viewChild(ModelSelectComponent);

  private readonly durationPopover = viewChild<Popover>('durationPopover');
  private readonly assetPopover = viewChild<Popover>('assetPopover');
  /** Modal de asignación de proyecto (icono junto a Video/Imagen). */
  protected readonly projectDialogVisible = signal(false);
  /** Modal de la biblioteca para elegir referencias ya subidas. */
  protected readonly libraryPickerVisible = signal(false);

  /** Modal "Editar elemento": se abre tras subir una referencia para detallarla. */
  protected readonly editorVisible = signal(false);
  protected readonly editorAsset = signal<FileAsset | null>(null);

  /** Abre la modal de asignación de proyecto. */
  protected projectAlert(): void {
    this.projectDialogVisible.set(true);
  }

  /** Asset del popover de miniatura abierto (null = cerrado). */
  protected readonly previewAsset = signal<FileAsset | null>(null);
  /** Asset mostrado a pantalla completa en el modal. */
  protected readonly fullscreenAsset = signal<FileAsset | null>(null);

  protected toggleDurationPopover(event: Event): void {
    this.durationPopover()?.toggle(event);
  }

  // ─── Guía contextual (onboarding) ──────────────────────────────
  /** El scope incluye la versión: si cambia el flujo, subir a studio.v2
      para que la guía se vuelva a mostrar a todos. */
  protected readonly guideScope = 'studio.v1';
  /** Para mostrar/ocultar la entrada a la guía dentro del estado vacío. */
  protected readonly guideActive = this.guide.active;

  /**
   * Los seis pasos del camino real: elegir modo → referencias → modelo →
   * prompt → formato → generar. Cada `done()` lee una señal del componente,
   * así la guía avanza cuando el usuario hace la acción, no cuando hace clic
   * en "Siguiente". Los pasos sin `done()` (modo, formato, generar) se dan por
   * vistos al mostrarse.
   */
  protected readonly guideSteps: GuideStep[] = [
    {
      id: 'mode',
      target: '[data-guide="mode"]',
      titleKey: 'STUDIO.GUIDE.MODE_TITLE',
      bodyKey: 'STUDIO.GUIDE.MODE_BODY',
      placement: 'right',
    },
    {
      id: 'refs',
      target: '[data-guide="refs"]',
      titleKey: 'STUDIO.GUIDE.REFS_TITLE',
      bodyKey: 'STUDIO.GUIDE.REFS_BODY',
      placement: 'right',
      onEnter: () => this.showAssetGallery.set(true),
      done: () =>
        Object.values(this.refSlots()).some(Boolean) || this.selectedAssetIds().size > 0,
    },
    {
      id: 'model',
      target: '[data-guide="model"]',
      titleKey: 'STUDIO.GUIDE.MODEL_TITLE',
      bodyKey: 'STUDIO.GUIDE.MODEL_BODY',
      placement: 'right',
      done: () => !!this.selectedModel(),
    },
    {
      id: 'prompt',
      target: '[data-guide="prompt"]',
      titleKey: 'STUDIO.GUIDE.PROMPT_TITLE',
      bodyKey: 'STUDIO.GUIDE.PROMPT_BODY',
      placement: 'bottom',
      done: () => this.prompt().trim().length >= 12,
    },
    {
      id: 'format',
      target: '[data-guide="format"]',
      titleKey: 'STUDIO.GUIDE.FORMAT_TITLE',
      bodyKey: 'STUDIO.GUIDE.FORMAT_BODY',
      placement: 'top',
    },
    {
      id: 'generate',
      target: '[data-guide="generate"]',
      titleKey: 'STUDIO.GUIDE.GENERATE_TITLE',
      bodyKey: 'STUDIO.GUIDE.GENERATE_BODY',
      placement: 'right',
    },
  ];

  /** Reabre la guía desde el principio (botón del checklist). */
  protected openGuide(): void {
    this.guide.start(this.guideScope, this.guideSteps);
  }

  constructor() {
    // La entrada a la guía es el cartel de bienvenida del overlay (capa flotante):
    // acá no se auto-abre, para no tapar el módulo apenas entra.
    // Proyecto activo global: el Studio arranca en el proyecto elegido en
    // Proyectos/Herramientas y todo lo que se genere queda asignado ahí.
    const activeProject = this.activeProject.project();
    if (activeProject) {
      this.selectedProjectId.set(activeProject.id);
    }
    inject(DestroyRef).onDestroy(() => {
      if (this.refErrorTimer) {
        clearTimeout(this.refErrorTimer);
      }
    });
    // Keep the chosen duration inside the selected model's supported range
    // (e.g. switching from Seedance 2.5 [60s max] to Wan [10s max]).
    effect(() => {
      const { min, max } = this.durationRange();
      const current = this.duration();
      if (current < min) {
        this.duration.set(min);
      } else if (current > max) {
        this.duration.set(max);
      }
    });
    // Keep resolution/ratio valid when switching models (e.g. MiniMax H3
    // only offers 2K; Seedance i2v follows the image and hides ratios).
    effect(() => {
      const resolutions = this.resolutionOptions();
      if (!resolutions.includes(this.resolution())) {
        this.resolution.set(resolutions[0]);
      }
      const allowed = this.allowedRatios();
      if (allowed && !allowed.has(this.ratio())) {
        const fallback = this.visibleRatioOptions()[0];
        if (fallback) {
          this.ratio.set(fallback.value);
        }
      }
    });
    // Reuse pedido desde /projects: se aplica cuando el catálogo de modelos
    // esté disponible (el request viaja por sessionStorage).
    if (isPlatformBrowser(this.platformId)) {
      const raw = sessionStorage.getItem('studio:reuse');
      if (raw) {
        sessionStorage.removeItem('studio:reuse');
        try {
          const req = JSON.parse(raw) as GenerateRequest;
          const prompt = (req.content ?? []).find((c) => c.type === 'text')?.text ?? '';
          this.pendingReuse.set({ req, prompt });
        } catch {
          // Payload inválido: se ignora.
        }
      }
      // Generaciones a lanzar al llegar (VideoMachine): el form queda cargado
      // con los mismos insumos para repetirlas aquí si algo falla.
      const auto = sessionStorage.getItem('studio:autostart');
      if (auto) {
        sessionStorage.removeItem('studio:autostart');
        try {
          const list = JSON.parse(auto) as GenerateRequest[];
          this.pendingAutostart = Array.isArray(list) ? list : [];
        } catch {
          this.pendingAutostart = [];
        }
      }
    }
    effect(() => {
      const pending = this.pendingReuse();
      // Espera el catálogo Y la lista de proyectos: así el proyecto de la
      // generación original (Agencia) se selecciona y su take reel carga.
      if (!pending || !this.models().length || this.loadingProjects()) {
        return;
      }
      this.pendingReuse.set(null);
      this.applyReuseRequest(pending.req, pending.prompt);
      const queued = this.pendingAutostart;
      this.pendingAutostart = [];
      queued.forEach((req) => this.launchFromRequest(req));
    });
    this.loadModels();
    this.loadProjects();
    this.loadAssets();
    this.loadIngredients();
    this.restoreCols();
    // Chips de fecha del reel: catálogo de días con actividad (60d, visible 7).
    this.ensureHistoryDays();
  }

  // ─── Columnas redimensionables (gutters entre columnas) ──────────
  protected onGutterDown(event: PointerEvent, side: 'left' | 'right'): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    const gutter = event.currentTarget as HTMLElement;
    const startX = event.clientX;
    const startW = side === 'left' ? this.colLeft() : this.colRight();
    try {
      gutter.setPointerCapture(event.pointerId);
    } catch {
      // Sin captura (jsdom/tests): igual se trackea con listeners.
    }
    const onMove = (move: PointerEvent): void => {
      const delta = move.clientX - startX;
      const next = StudioComponent.clampCol(
        side === 'left' ? startW + delta : startW - delta,
        side === 'right' ? this.colRightMax() : StudioComponent.COL_MAX,
      );
      if (side === 'left') {
        this.colLeft.set(next);
      } else {
        this.colRight.set(next);
      }
    };
    const onUp = (): void => {
      gutter.removeEventListener('pointermove', onMove);
      gutter.removeEventListener('pointerup', onUp);
      gutter.removeEventListener('pointercancel', onUp);
      this.persistCols();
    };
    gutter.addEventListener('pointermove', onMove);
    gutter.addEventListener('pointerup', onUp);
    gutter.addEventListener('pointercancel', onUp);
    event.preventDefault();
  }

  protected onGutterKey(event: KeyboardEvent, side: 'left' | 'right'): void {
    const step = event.shiftKey ? 48 : 12;
    const signal = side === 'left' ? this.colLeft : this.colRight;
    if (event.key === 'ArrowLeft') {
      signal.set(StudioComponent.clampCol(signal() - step, this.colMaxFor(side)));
      event.preventDefault();
    } else if (event.key === 'ArrowRight') {
      signal.set(StudioComponent.clampCol(signal() + step, this.colMaxFor(side)));
      event.preventDefault();
    } else if (event.key === 'Home' && side === 'left') {
      this.resetCols();
      event.preventDefault();
    } else {
      return;
    }
    this.persistCols();
  }

  protected resetCols(): void {
    this.colLeft.set(340);
    this.colRight.set(320);
    this.persistCols();
  }

  private static clampCol(width: number, max = StudioComponent.COL_MAX): number {
    return Math.min(max, Math.max(StudioComponent.COL_MIN, Math.round(width)));
  }

  /** Tope dinámico del Take Reel: nunca más de la mitad de la pantalla. */
  private colRightMax(): number {
    const half = Math.floor(window.innerWidth / 2);
    return Math.max(StudioComponent.COL_MIN, Math.min(StudioComponent.COL_MAX, half));
  }

  private colMaxFor(side: 'left' | 'right'): number {
    return side === 'right' ? this.colRightMax() : StudioComponent.COL_MAX;
  }

  /** Re-clampa la columna derecha si la ventana se achica. */
  protected onWinResize(): void {
    this.colRight.set(StudioComponent.clampCol(this.colRight(), this.colRightMax()));
  }

  private restoreCols(): void {
    const saved = this.readCols();
    if (saved) {
      this.colLeft.set(StudioComponent.clampCol(saved.left));
      this.colRight.set(StudioComponent.clampCol(saved.right, this.colRightMax()));
    }
  }

  private persistCols(): void {
    try {
      if (!isPlatformBrowser(this.platformId)) {
        return;
      }
      localStorage.setItem(
        StudioComponent.COLS_KEY,
        JSON.stringify({ left: this.colLeft(), right: this.colRight() }),
      );
    } catch {
      // Almacenamiento no disponible: los anchos viven solo en la sesión.
    }
  }

  private readCols(): { left: number; right: number } | null {
    try {
      if (!isPlatformBrowser(this.platformId)) {
        return null;
      }
      const raw = localStorage.getItem(StudioComponent.COLS_KEY);
      if (!raw) {
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        typeof (parsed as { left?: unknown }).left === 'number' &&
        typeof (parsed as { right?: unknown }).right === 'number'
      ) {
        const cols = parsed as { left: number; right: number };
        if (Number.isFinite(cols.left) && Number.isFinite(cols.right)) {
          return cols;
        }
      }
    } catch {
      // JSON corrupto o sin acceso: se usan los anchos por defecto.
    }
    return null;
  }

  // ─── Loaders ───────────────────────────────────────────────────
  /** Recarga el catálogo (botón del panel «Modelo»): descarta lo memorizado
   *  (Studio y selector) y vuelve a pedir la lista al back. */
  protected reloadModels(): void {
    if (this.loadingModels()) {
      return;
    }
    this.studioService.refreshModels();
    this.modelSelect()?.forceReload();
    this.loadModels();
  }

  private loadModels(): void {
    this.loadingModels.set(true);
    // Catálogo fresco: el maestro puede haber desactivado modelos después de
    // la última visita y la lista memorizada los seguía mostrando.
    this.studioService.refreshModels();
    this.studioService
      .listModels()
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('STUDIO.ERR_LOAD_MODELS'));
          return EMPTY;
        }),
        finalize(() => this.loadingModels.set(false)),
      )
      .subscribe((models) => {
        this.models.set(models);
        // Preselect the lightest downloaded video model for instant play.
        const preferred = models.find(
          (m) =>
            m.modality === 'video' &&
            m.type === 'downloaded' &&
            m.available &&
            m.name.includes('1.3B'),
        );
        if (preferred) {
          this.selectedModel.set(preferred);
        }
      });
  }

  private loadProjects(): void {
    this.loadingProjects.set(true);
    this.eventsService
      .listEvents()
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('STUDIO.ERR_LOAD_PROJECTS'));
          return EMPTY;
        }),
        finalize(() => this.loadingProjects.set(false)),
      )
      .subscribe((projects) => {
        this.projects.set(projects);
        const current = this.selectedProjectId();
        if (!current) {
          return;
        }
        const found = projects.find((project) => project.id === current);
        if (found) {
          this.activeProject.select(found);
          this.eventsStore.hydrateProject(found.id);
        } else {
          this.selectedProjectId.set(null);
          this.activeProject.clear();
        }
      });
  }

  /** Cambio de proyecto: los recursos se filtran a los asignados a ese
      proyecto y el historial por día cede prioridad (se limpia la sesión). */
  protected onProjectChange(projectId: string | null): void {
    this.selectedProjectId.set(projectId);
    if (projectId) {
      const project = this.projects().find((item) => item.id === projectId) ?? null;
      this.activeProject.select(project);
    } else {
      this.activeProject.clear();
    }
    // Cambio manual de proyecto: se descarta cualquier reuso pendiente.
    this.pendingReuseRefs = null;
    // Cambiar de proyecto descarta las refs restauradas por un reuso previo.
    this.reusedRefIds.set([]);
    this.selectedAssetIds.set(new Set());
    this.refSlots.update((slots) => ({ ...slots, character: null, location: null, props: null }));
    this.eventsStore.clearSession();
    if (projectId) {
      // Take reel del proyecto: sus generaciones de video entran al historial
      // del studio (las hechas en la Agencia incluidas).
      this.eventsStore.hydrateProject(projectId);
    }
    this.loadAssets();
  }

  /** Quita la asignación de proyecto (vuelve a la biblioteca global + auto Studio). */
  protected clearProject(): void {
    this.onProjectChange(null);
    this.projectDialogVisible.set(false);
  }

  /** Crea un proyecto desde la modal y lo selecciona al instante. */
  protected createProjectQuick(): void {
    const name = this.newProjectName().trim();
    if (!name || this.creatingProject()) {
      return;
    }
    this.creatingProject.set(true);
    this.eventsService
      .createEvent({ name })
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('STUDIO.ERR_CREATE_PROJECT'));
          return EMPTY;
        }),
        finalize(() => this.creatingProject.set(false)),
      )
      .subscribe((event) => {
        if (!event) {
          return;
        }
        this.projects.update((list) => [...list, event]);
        this.newProjectName.set('');
        // Elegirlo equivalente: filtra recursos y limpia la sesión del día.
        this.onProjectChange(event.id);
      });
  }

  private loadAssets(): void {
    this.loadingAssets.set(true);
    const eventId = this.selectedProjectId() ?? undefined;
    this.libraryService
      .listFilesPaginated({ page: 1, pageSize: 200, event_id: eventId })
      .pipe(
        catchError(() => EMPTY),
        finalize(() => {
          this.loadingAssets.set(false);
          // Si la carga falló, el reuso pendiente no debe aplicar en la próxima.
          this.pendingReuseRefs = null;
        }),
      )
      .subscribe((pageData) => {
        const files = [...(pageData.items ?? [])] as FileAsset[];
        // Las refs de un reuso traídas por id (fuera de esta página) no se pierden.
        const keep = new Set([...this.reusedRefIds(), ...this.selectedAssetIds()]);
        const inFiles = new Set(files.map((a) => a.id));
        const extras = this.assets().filter((a) => keep.has(a.id) && !inFiles.has(a.id));
        this.assets.set([...files, ...extras]);
        // Un reuso trae sus propias referencias por id: mandan sobre las que
        // el proyecto tenga asignadas (no se pisan con autoAssignRefs).
        if (this.pendingReuseRefs?.length) {
          this.restorePendingReuseRefs(files);
        } else {
          this.autoAssignRefs(files);
        }
        // Con la lista definitiva de recursos, re-resolver los @ del prompt
        // (p.ej. un REUSAR que cambió de proyecto antes de que llegaran).
        this.syncMentionsFromText();
        this.syncSelectionWithMentions();
      });
  }

  /**
   * Restaura las referencias del request reusado POR ID (no por los @ del
   * texto): así el video rehecho conserva personajes, locaciones y props
   * aunque el catálogo @ todavía no haya cargado o el proyecto no las tenga
   * asignadas (en ese caso se piden a la biblioteca).
   */
  private restorePendingReuseRefs(files: FileAsset[]): void {
    const refs = this.pendingReuseRefs;
    this.pendingReuseRefs = null;
    if (!refs?.length) {
      return;
    }
    const known = new Set([...files, ...this.assets()].map((a) => a.id));
    const missing = refs.filter((r) => !known.has(r.id));
    if (missing.length === 0) {
      this.applyReuseRefs(refs);
      return;
    }
    forkJoin(
      missing.map((r) => this.libraryService.getFile(r.id).pipe(catchError(() => of(null)))),
    ).subscribe((extra) => {
      const found = extra.filter((a): a is FileAsset => !!a);
      if (found.length) {
        this.assets.update((list) => [
          ...list,
          ...found.filter((a) => !list.some((x) => x.id === a.id)),
        ]);
      }
      this.applyReuseRefs(refs);
    });
  }

  /** Selecciona y ubica en los slots las refs restauradas (orden del request). */
  private applyReuseRefs(refs: { id: string }[]): void {
    const byId = new Map(this.assets().map((a) => [a.id, a]));
    const picked = refs.map((r) => byId.get(r.id)).filter((a): a is FileAsset => !!a);
    if (!picked.length) {
      return;
    }
    this.reusedRefIds.set(picked.map((a) => a.id));
    this.selectedAssetIds.set(new Set(picked.slice(0, this.maxSelectedRefs).map((a) => a.id)));
    const slots = { ...this.refSlots() };
    REF_SLOT_DEFS.forEach((slot, i) => {
      if (picked[i]) {
        slots[slot.key] = picked[i].id;
      }
    });
    this.refSlots.set(slots);
    // Las refs restauradas se muestran sin que el usuario tenga que abrir el panel.
    this.showAssetGallery.set(true);
    this.refsAutoOpened = true;
  }

  /**
   * Al elegir un proyecto que ya tiene imágenes asignadas, éstas se cargan
   * como referencias: llenan los slots tipados y quedan seleccionadas para
   * la generación (hasta maxSelectedRefs).
   */
  private autoAssignRefs(files: FileAsset[]): void {
    if (!this.selectedProjectId()) {
      return;
    }
    const images = files.filter((f) => (f.mime_type ?? '').startsWith('image/'));
    if (images.length === 0) {
      return;
    }
    const slots = { ...this.refSlots() };
    (['character', 'location', 'props'] as RefSlotDef['key'][]).forEach((key, i) => {
      if (images[i]) {
        slots[key] = images[i].id;
      }
    });
    this.refSlots.set(slots);
    this.selectedAssetIds.set(new Set(images.slice(0, this.maxSelectedRefs).map((f) => f.id)));
  }

  // ─── Mode & model ──────────────────────────────────────────────
  protected setMode(mode: 'video' | 'image'): void {
    this.mode.set(mode);
    const current = this.selectedModel();
    if (!current || current.modality !== mode) {
      const list = this.modeModels();
      // Imagen → el modelo por defecto de la app (Google/Nano Banana), no el
      // primero que devuelva el catálogo, que cambia según lo que haya cargado
      // el worker del tenant.
      const preferredImage =
        mode === 'image'
          ? DEFAULT_IMAGE_MODEL_PREFERENCE.map((name) => list.find((m) => m.name === name)).find(
              (model): model is StudioModel => model !== undefined,
            )
          : undefined;
      this.selectedModel.set(preferredImage ?? list[0] ?? null);
    }
  }

  protected onModelChange(name: string | null): void {
    const model = this.models().find((m) => m.name === name) ?? null;
    this.selectedModel.set(model);
  }

  protected toggleRatio(value: string): void {
    this.ratio.set(value);
  }

  /** Cambio de ratio: ignora valores no soportados por el modelo elegido. */
  protected onRatioChange(value: string | null): void {
    if (!value) {
      return;
    }
    const allowed = this.allowedRatios();
    if (allowed && !allowed.has(value)) {
      return;
    }
    this.ratio.set(value);
  }

  // ─── Assets ────────────────────────────────────────────────────
  /** Desvincula un slot (no borra el asset de la biblioteca). */
  protected clearSlot(slot: RefSlotDef['key']): void {
    this.refSlots.update((slots) => ({ ...slots, [slot]: null }));
  }

  /** Quita la miniatura de la lista local (sin borrar el asset en el backend). */
  protected removeAsset(assetId: string): void {
    this.assets.update((list) => list.filter((a) => a.id !== assetId));
    this.reusedRefIds.update((ids) => ids.filter((id) => id !== assetId));
    const next = new Set(this.selectedAssetIds());
    if (next.delete(assetId)) {
      this.selectedAssetIds.set(next);
    }
    this.refSlots.update((slots) => {
      let changed = false;
      const out = { ...slots };
      for (const key of Object.keys(out) as RefSlotDef['key'][]) {
        if (out[key] === assetId) {
          out[key] = null;
          changed = true;
        }
      }
      return changed ? out : slots;
    });
    if (this.previewAsset()?.id === assetId) {
      this.previewAsset.set(null);
      this.assetPopover()?.hide();
    }
  }

  /** Abre el popover de vista previa de una miniatura. */
  protected openPreview(asset: FileAsset, event: Event): void {
    this.previewAsset.set(asset);
    this.assetPopover()?.toggle(event);
  }

  protected closePreview(): void {
    this.previewAsset.set(null);
    this.assetPopover()?.hide();
  }

  /** Abre la imagen a pantalla completa desde el popover. */
  protected openFullscreen(asset: FileAsset): void {
    this.fullscreenAsset.set(asset);
    this.closePreview();
  }

  protected closeFullscreen(): void {
    this.fullscreenAsset.set(null);
  }

  /** Nombre corto del archivo para el popover. */
  protected shortName(name: string): string {
    return name.length > 28 ? name.slice(0, 26) + '…' : name;
  }

  protected toggleAsset(id: string): void {
    const next = new Set(this.selectedAssetIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      if (next.size >= this.maxSelectedRefs) {
        this.flashRefError(
          this.translate.instant('STUDIO.REF_ERR_MAX', { max: this.maxSelectedRefs }),
        );
        return;
      }
      next.add(id);
    }
    this.selectedAssetIds.set(next);
  }

  /**
   * Recursos elegidos en la modal de biblioteca: se incorporan a la lista
   * local, quedan seleccionados como referencias y llenan los slots vacíos.
   */
  protected onLibraryPicked(picked: FileAsset[]): void {
    if (picked.length === 0) {
      return;
    }
    this.assets.update((list) => {
      const known = new Set(list.map((a) => a.id));
      return [...list, ...picked.filter((p) => !known.has(p.id))];
    });
    const next = new Set(this.selectedAssetIds());
    for (const p of picked) {
      if (next.size >= this.maxSelectedRefs) {
        break;
      }
      next.add(p.id);
    }
    this.selectedAssetIds.set(next);
    const slots = { ...this.refSlots() };
    let remaining = [...picked];
    (['character', 'location', 'props'] as RefSlotDef['key'][]).forEach((key) => {
      if (slots[key]) {
        return;
      }
      const idx = remaining.findIndex((p) => (p.mime_type ?? '').startsWith('image/'));
      if (idx >= 0) {
        slots[key] = remaining[idx].id;
        remaining = remaining.filter((_, i) => i !== idx);
      }
    });
    this.refSlots.set(slots);
  }

  /** Refleja el asset guardado en la grilla local (nombre/chip al instante). */
  protected onEditorSaved(saved: FileAsset): void {
    this.assets.update((list) => list.map((item) => (item.id === saved.id ? saved : item)));
    this.editorAsset.set(saved);
  }

  /** Tras un cambio de fondo en el editor, refresca el asset abierto. */
  protected onEditorChanged(): void {
    const asset = this.editorAsset();
    if (!asset) {
      return;
    }
    this.libraryService
      .getFile(asset.id)
      .pipe(catchError(() => EMPTY))
      .subscribe((fresh) => {
        if (fresh) {
          this.assets.update((list) => list.map((item) => (item.id === fresh.id ? fresh : item)));
          this.editorAsset.set(fresh);
        } else {
          this.removeAsset(asset.id);
          this.editorVisible.set(false);
          this.editorAsset.set(null);
        }
      });
  }

  /** Muestra el aviso de límite solo en el momento de la violación; se auto-oculta. */
  private flashRefError(message: string): void {
    this.refError.set(message);
    if (this.refErrorTimer) {
      clearTimeout(this.refErrorTimer);
    }
    this.refErrorTimer = setTimeout(() => this.refError.set(null), 5000);
  }

  private clearRefError(): void {
    if (this.refErrorTimer) {
      clearTimeout(this.refErrorTimer);
      this.refErrorTimer = null;
    }
    this.refError.set(null);
  }

  /**
   * Upload a picked image into a typed reference slot (character/location/
   * props). On success the asset is prepended to the gallery (thumbnail
   * listed immediately) and bound to its slot.
   */
  protected onSlotPicked(event: Event, slot: RefSlotDef['key']): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    if (!/^image\/(png|jpeg)$/.test(file.type)) {
      this.flashRefError(this.translate.instant('STUDIO.REF_ERR_NOT_IMAGE', { name: file.name }));
      input.value = '';
      return;
    }
    if (file.size > this.maxRefBytes) {
      this.flashRefError(
        this.translate.instant('STUDIO.REF_ERR_TOO_BIG', {
          name: file.name,
          max: this.maxRefLabel,
        }),
      );
      input.value = '';
      return;
    }
    this.clearRefError();
    this.uploadingSlot.set(slot);
    // La referencia se guarda en su sección de galería (files.category):
    // character / location / props, igual que los slots tipados.
    this.libraryService
      .uploadFile(file, slot, this.selectedProjectId() ?? undefined)
      .pipe(
        catchError(() => {
          this.flashRefError(this.translate.instant('STUDIO.REF_ERR_UPLOAD', { name: file.name }));
          return EMPTY;
        }),
        finalize(() => {
          this.uploadingSlot.set(null);
          input.value = '';
        }),
      )
      .subscribe((asset) => {
        this.assets.update((list) => [asset, ...list]);
        this.refSlots.update((slots) => ({ ...slots, [slot]: asset.id }));
        if (!this.selectedAssetIds().has(asset.id)) {
          this.toggleAsset(asset.id);
        }
        // Abrir el editor para nombrar y detallar la referencia recién subida.
        this.editorAsset.set(asset);
        this.editorVisible.set(true);
      });
  }

  /** Library URL for a slot thumbnail; falls back to a placeholder frame. */
  protected assetThumbUrl(assetId: string): string {
    const asset = this.assets().find((a) => a.id === assetId);
    return this.resolveThumbUrl(asset?.thumbnail_url || asset?.url);
  }

  /** Resuelve una ruta relativa de thumb/url a URL absoluta del back. */
  private resolveThumbUrl(url?: string | null): string {
    if (!url) {
      return '';
    }
    const origin = environment.API_URL.replace(/\/api\/v1\/?$/, '');
    const path = url.startsWith('/') ? url : `/${url}`;
    return /^https?:\/\//i.test(url) ? url : `${origin}${path}`;
  }

  /** Miniatura del primer recurso del ingrediente (menú/chip @); '' si no tiene. */
  protected ingredientThumbUrl(ing: IngredientWithFiles): string {
    const first = this.assetsOfIngredient(ing)[0];
    return this.resolveThumbUrl(first?.thumbnail_url || first?.url);
  }

  /** Oculta miniaturas rotas (el thumb conserva fondo + tooltip del nombre). */
  protected onThumbError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    img?.style.setProperty('display', 'none');
  }

  // ─── Generate ──────────────────────────────────────────────────
  protected canGenerate(): boolean {
    // El upscaler se explica con la imagen: sin texto alcanza si hay una.
    const listo = this.prompt().trim().length > 0 || this.upscaleWithImage();
    return !!this.selectedModel() && listo && !this.submitting();
  }

  /** ¿Upscaler elegido y con una imagen de referencia en el pedido? */
  private upscaleWithImage(): boolean {
    if (!this.upscaleModel()) return false;
    const cited = this.mentionedAssets().some((a) => (a.mime_type ?? '').startsWith('image/'));
    return cited || this.reusedRefAssets().length > 0;
  }

  protected generate(): void {
    const model = this.selectedModel();
    const rawText = this.prompt().trim();
    if (!model || (!rawText && !this.upscaleWithImage()) || this.submitting()) {
      return;
    }
    this.error.set(null);
    this.submitting.set(true);

    // Menciones @ válidas → content items image; el texto se envía limpio
    // (sin tokens @) porque el backend compila el prompt del texto puro.
    // Los ingredientes citados expanden a TODOS sus recursos.
    this.syncMentionsFromText();
    // Primero las refs del request reusado (mismo orden y esencia del video
    // base), después las menciones @: así un reuso conserva sus referencias
    // aunque los @ del texto ya no resuelvan contra el catálogo actual.
    const mentions: FileAsset[] = [...this.reusedRefAssets()];
    for (const asset of this.mentionedAssets()) {
      if (!mentions.some((a) => a.id === asset.id)) {
        mentions.push(asset);
      }
    }
    for (const ing of this.mentionedIngredients()) {
      for (const asset of this.assetsOfIngredient(ing)) {
        if (!mentions.some((a) => a.id === asset.id)) {
          mentions.push(asset);
        }
      }
    }
    const text = mentions.length
      ? this.stripMentions(rawText)
          .replace(/\s{2,}/g, ' ')
          .trim()
      : rawText;
    const finalText = [text, cameraMovementPrompt(this.camera())].filter(Boolean).join('\n\n');

    const ratio = this.ratio();
    const duration = this.mode() === 'video' ? this.duration() : 0;
    const payload: GenerateRequest = {
      model: model.name,
      content: [
        ...mentions.map((a) => ({ type: 'image' as const, id: a.id, name: a.filename })),
        ...this.reusedAudio().map((a) => ({ type: 'audio' as const, id: a.id, name: a.name })),
        { type: 'text' as const, text: finalText },
      ],
      ...(this.lighting() ? { look: this.lighting(), look_intensity: this.lookIntensity() } : {}),
      ratio,
      duration: duration || undefined,
      resolution: this.resolution(),
      // El seed solo aplica a modelos del inference worker.
      seed: this.workerModel() ? this.seed().trim() || undefined : undefined,
      // ensureTakeSlot resuelve proyecto/pieza (auto "Studio" si no hay uno).
      event_id: this.selectedProjectId() ?? '',
      program_id: undefined,
      piece_id: '',
      piece_code: this.takeCode(),
      generation_number: 0,
    };
    this.launchGeneration(payload, {
      prompt: finalText,
      modelName: model.name,
      modelDisplayName: model.displayName,
      modelType: model.type,
      ratio,
      resolution: this.resolution(),
      duration,
      eventName: this.selectedProject()?.name ?? null,
      refImages: mentions.map((a) => ({ id: a.id, name: a.filename })),
    });
  }

  /**
   * Lanza una generación (nueva o re-generada): crea la toma pendiente en el
   * reel, resuelve proyecto/pieza y envía el request. `display` alimenta la
   * tarjeta mientras viaja; el request queda guardado para poder re-generar.
   */
  /** Lanza un clip pendiente de la cola con su prompt, insumos y configuracion. */
  protected generateFromQueue(item: QueueItem): void {
    const model = this.models().find((entry) => entry.name === item.model);
    if (!model) {
      this.error.set(this.translate.instant('STUDIO.PENDING_MODEL_MISSING'));
      return;
    }
    const payload = this.queuePayload(item);
    this.launchGeneration(payload, {
      prompt: item.prompt,
      modelName: model.name,
      modelDisplayName: item.modelDisplayName || model.displayName,
      modelType: model.type,
      ratio: item.ratio,
      resolution: item.resolution,
      duration: item.duration,
      eventName: null,
      refImages: item.assets
        .filter((asset) => asset.kind === 'image')
        .map((asset) => ({ id: asset.id, name: asset.name })),
    });
    this.queue.remove(item.id);
  }

  /** Lanza todos los clips pendientes (cada uno con su configuracion). */
  protected generateAllFromQueue(): void {
    const items = [...this.queueItems()];
    for (const item of items) {
      this.generateFromQueue(item);
    }
  }

  /**
   * Vuelve a lanzar una toma que falló con el mismo request original (prompt,
   * modelo, refs, ratio y duración), sin obligar a reescribir nada.
   */
  protected retryTake(take: StudioTake): void {
    if (!take.request) {
      this.error.set(this.translate.instant('STUDIO.RETRY_UNAVAILABLE'));
      return;
    }

    const model = this.models().find((entry) => entry.name === take.modelName);
    this.launchGeneration(take.request, {
      prompt: take.prompt,
      modelName: take.modelName,
      modelDisplayName: take.modelDisplayName || model?.displayName || take.modelName,
      modelType: take.modelType,
      ratio: take.ratio,
      resolution: take.resolution,
      duration: take.duration,
      eventName: take.eventName ?? null,
      refImages: take.refImages ?? [],
    });
  }

  private queuePayload(item: QueueItem): GenerateRequest {
    return {
      model: item.model,
      content: [
        ...item.assets
          .filter((asset) => asset.kind === 'image')
          .map((asset) => ({ type: 'image' as const, id: asset.id, name: asset.name })),
        ...item.assets
          .filter((asset) => asset.kind === 'audio')
          .map((asset) => ({ type: 'audio' as const, id: asset.id, name: asset.name })),
        ...item.assets
          .filter((asset) => asset.kind === 'video')
          .map((asset) => ({ type: 'video' as const, id: asset.id, name: asset.name })),
        {
          type: 'text' as const,
          text: [item.prompt, cameraMovementPrompt(this.camera())].filter(Boolean).join('\n\n'),
        },
      ],
      ...(this.lighting() ? { look: this.lighting(), look_intensity: this.lookIntensity() } : {}),
      ratio: item.ratio,
      duration: item.duration || undefined,
      resolution: item.resolution,
      event_id: this.selectedProjectId() ?? '',
      piece_id: '',
      piece_code: item.label,
      generation_number: 0,
    };
  }

  /** Carga un clip de la cola en el compositor para ajustarlo antes de generar. */
  protected loadFromQueue(item: QueueItem): void {
    const model = this.models().find((entry) => entry.name === item.model);
    if (!model) {
      this.error.set(this.translate.instant('STUDIO.PENDING_MODEL_MISSING'));
      return;
    }
    this.applyReuseRequest(this.queuePayload(item), item.prompt);
  }

  protected removeFromQueue(id: string): void {
    this.queue.remove(id);
  }

  private launchGeneration(
    payload: GenerateRequest,
    display: {
      prompt: string;
      modelName: string;
      modelDisplayName: string;
      modelType: StudioModelType;
      ratio: string;
      resolution: string;
      duration: number;
      eventName: string | null;
      refImages: { id: string; name: string }[];
    },
  ): void {
    const takeId = `pending_${Date.now()}`;
    const take: StudioTake = {
      id: takeId,
      prompt: display.prompt,
      modelName: display.modelName,
      modelDisplayName: display.modelDisplayName,
      modelType: display.modelType,
      ratio: display.ratio,
      resolution: display.resolution,
      duration: display.duration,
      status: 'queued',
      progress: 0,
      videoUrl: null,
      error: null,
      createdAt: Date.now(),
      ratingGood: false,
      ratingFinal: false,
      eventName: display.eventName,
      refImages: display.refImages,
      request: payload,
    };
    this.eventsStore.upsert(take);
    this.selectedTakeId.set(takeId);

    // Centralización: la generación se liga al proyecto del request (o al
    // auto "Studio" cuando no tiene). Reutilizable al regenerar tomas.
    this.studioService
      .ensureTakeSlot(
        `Studio ${new Date().toLocaleDateString()}`,
        payload.piece_code,
        payload.event_id || undefined,
      )
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('STUDIO.ERR_PREPARE_PROJECT'));
          this.submitting.set(false);
          // Nada se creó en el server: se descarta la take pendiente
          // (en rehacer, la toma original queda intacta para reintentar).
          this.eventsStore.remove(takeId);
          return EMPTY;
        }),
      )
      .subscribe(({ project, piece }) => {
        const finalPayload: GenerateRequest = {
          ...payload,
          event_id: project.id,
          piece_id: piece.id,
          piece_code: piece.piece_code ?? piece.id,
          generation_number: ++this.takeCounter,
        };
        const modality =
          (this.models().find((m) => m.name === payload.model)?.modality as Modality) ??
          this.mode();
        this.agencyService
          .generate(modality, finalPayload)
          .pipe(
            catchError((err: unknown) => {
              this.error.set(this.startErrorMessage(err));
              this.submitting.set(false);
              // Nada se creó en el server: se descarta la take pendiente
              // (en rehacer, la toma original queda intacta para reintentar).
              this.eventsStore.remove(takeId);
              return EMPTY;
            }),
          )
          .subscribe((response) => {
            this.eventsStore.patch(takeId, {
              id: response.taskId,
              costCredits: response.cost_credits ?? 0,
              costUsd: response.cost_usd ?? 0,
              transactionId: response.provider_transaction_id || null,
            });
            this.eventsStore.track(response.taskId);
            this.selectedTakeId.set(response.taskId);
            this.submitting.set(false);
          });
      });
  }

  // ─── Take list helpers ─────────────────────────────────────────
  protected selectTake(take: StudioTake): void {
    this.selectedTakeId.set(take.id);
  }

  /** Abre el modal de detalle (y deja la toma seleccionada en el visor). */
  protected openTakeDetail(take: StudioTake): void {
    this.selectedTakeId.set(take.id);
    this.takeDetailId.set(take.id);
    this.takeDetailVisible.set(true);
  }

  /** Cierra el modal de detalle. */
  protected closeTakeDetail(): void {
    this.takeDetailVisible.set(false);
    this.takeDetailId.set(null);
  }

  /** Aspect-ratio de la toma para el media del modal (fallback 16:9). */
  protected takeAr(take: StudioTake): string {
    const m = /^([\d.]+)\s*:\s*([\d.]+)$/.exec(take.ratio ?? '');
    if (!m) return '1.7778';
    const w = Number(m[1]);
    const h = Number(m[2]);
    return w > 0 && h > 0 ? (w / h).toFixed(4) : '1.7778';
  }

  /** El artefacto de la toma es imagen (png/jpg/webp) y no video. */
  protected isImageTake(take: StudioTake): boolean {
    return /\.(png|jpe?g|webp|gif|avif)(?:[?#]|$)/i.test(take.videoUrl ?? '');
  }

  /** Etiqueta de gasto del modal: "$0.094 · 1.5 cr" o "—". */
  protected takeCostLabel(take: StudioTake): string {
    const parts: string[] = [];
    if ((take.costUsd ?? 0) > 0) parts.push(this.formatCostUsd(take.costUsd!));
    if ((take.costCredits ?? 0) > 0) parts.push(this.formatCredits(take.costCredits!));
    return parts.join(' · ') || '—';
  }

  /** Formato de la toma: "16:9 · 720p · 5s" o "—". */
  protected takeFormatLabel(take: StudioTake): string {
    const parts = [
      take.ratio ?? '',
      take.resolution ?? '',
      take.duration ? `${take.duration}s` : '',
    ];
    return parts.filter((p) => p !== '').join(' · ') || '—';
  }

  protected cancelTake(take: StudioTake): void {
    this.eventsStore.cancel(take.id);
  }

  /** Alterna el check "Buena toma" (persistente por video): excluye
      "Elegida final", solo puede haber una calificación o ninguna. */
  protected toggleGood(take: StudioTake): void {
    this.eventsStore.setRating(take.id, !take.ratingGood, false);
  }

  /** Alterna el check "Elegida final" (persistente por video): excluye
      "Buena toma", solo puede haber una calificación o ninguna. */
  protected toggleFinal(take: StudioTake): void {
    this.eventsStore.setRating(take.id, false, !take.ratingFinal);
  }

  /** Limpia ambas calificaciones del video (CLEAR). */
  protected clearRating(take: StudioTake): void {
    if (!take.ratingGood && !take.ratingFinal) {
      return;
    }
    this.eventsStore.setRating(take.id, false, false);
  }

  // ─── Gasto del proveedor (logs de la app) ───────────────────

  /** Hay gasto registrado para la toma (créditos o USD). */
  protected hasCost(take: StudioTake): boolean {
    return (take.costUsd ?? 0) > 0 || (take.costCredits ?? 0) > 0;
  }

  /** USD compacto (0.094 → "$0.094", 1.5 → "$1.50"). */
  protected formatCostUsd(value: number): string {
    const rounded = Math.round(value * 1000) / 1000;
    const text = rounded.toFixed(rounded >= 1 ? 2 : 3).replace(/\.?0+$/, '');
    return `$${text}`;
  }

  /** Créditos del proveedor (1.5 → "1.5 cr"). */
  protected formatCredits(value: number): string {
    return `${Math.round(value * 100) / 100} cr`;
  }

  /** Tooltip explicativo del gasto: qué significa "cr", el equivalente USD
      y la política de reembolso del proveedor. */
  protected costTooltip(take: StudioTake): string {
    const bits: string[] = [];
    if ((take.costCredits ?? 0) > 0) {
      bits.push(
        this.translate.instant('STUDIO.COST_CREDITS_MEANING', {
          value: this.formatCredits(take.costCredits!),
        }),
      );
    }
    if ((take.costUsd ?? 0) > 0) {
      bits.push(
        this.translate.instant('STUDIO.COST_USD_MEANING', {
          value: this.formatCostUsd(take.costUsd!),
        }),
      );
    }
    let text = this.translate.instant('STUDIO.COST_TOOLTIP', { bits: bits.join(', ') });
    if (take.transactionId) {
      text += this.translate.instant('STUDIO.COST_TOOLTIP_TX', { id: take.transactionId });
    }
    return text;
  }

  /** Reuso pendiente desde /projects (request guardado en sessionStorage). */
  private readonly pendingReuse = signal<{ req: GenerateRequest; prompt: string } | null>(null);

  /** Refs del request reusado pendientes de resolver (ids de la biblioteca). */
  private pendingReuseRefs: { id: string; name: string }[] | null = null;

  /** Ids de las refs restauradas por el último reuso: se reenvían al generar. */
  private readonly reusedRefIds = signal<string[]>([]);

  /** Recursos restaurados por el último reuso, en el orden del request. */
  private readonly reusedRefAssets = computed(() => {
    const byId = new Map(this.assets().map((a) => [a.id, a]));
    return this.reusedRefIds()
      .map((id) => byId.get(id))
      .filter((a): a is FileAsset => !!a);
  });

  /** Reusar: carga el request original de la toma en el studio (prompt,
      modelo, formato, seed y proyecto) sin generar nada, para que el
      usuario ajuste lo que necesite y lance la generación manualmente. */
  protected reuse(take: StudioTake): void {
    if (!take.request || this.submitting()) {
      return;
    }
    this.takeDetailId.set(null);
    this.takeDetailVisible.set(false);
    this.error.set(null);
    this.applyReuseRequest(take.request, take.prompt);
  }

  /** Mensaje del back (escapado: el aviso renderiza HTML) o el genérico. */
  private startErrorMessage(err: unknown): string {
    const generic = this.translate.instant('STUDIO.ERR_START_GENERATION') as string;
    const body =
      err instanceof HttpErrorResponse ? (err.error as { message?: string } | null) : null;
    const detail = body?.message?.trim();
    if (!detail) {
      return generic;
    }
    const safe = detail.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `${generic} ${safe}`;
  }

  /** Audios de referencia del request reusado (Seedance los acepta como
      ingredientes): se reenvían al generar aunque el form solo muestre imágenes. */
  protected readonly reusedAudio = signal<{ id: string; name: string }[]>([]);

  protected clearReusedAudio(): void {
    this.reusedAudio.set([]);
  }

  /** Requests a lanzar al instante al llegar desde otro agente (VideoMachine). */
  private pendingAutostart: GenerateRequest[] = [];

  /** Lanza un request tal cual (insumos + prompt) sin pasar por el form. */
  private launchFromRequest(req: GenerateRequest): void {
    const prompt = (req.content ?? []).find((c) => c.type === 'text')?.text ?? '';
    const model = this.models().find((m) => m.name === req.model);
    this.submitting.set(true);
    this.launchGeneration(req, {
      prompt,
      modelName: req.model,
      modelDisplayName: model?.displayName ?? req.model,
      modelType: model?.type ?? 'api',
      ratio: req.ratio || '9:16',
      resolution: req.resolution || this.resolution(),
      duration: req.duration ?? 0,
      eventName: null,
      refImages: (req.content ?? [])
        .filter((c) => c.type === 'image' && !!c.id)
        .map((c) => ({ id: String(c.id), name: c.name ?? String(c.id) })),
    });
  }

  /** Aplica un request guardado al formulario del studio (sin generar). */
  private applyReuseRequest(req: GenerateRequest, prompt: string): void {
    this.setMode('video');
    this.prompt.set(prompt);
    this.ratio.set(req.ratio || '9:16');
    this.resolution.set(req.resolution || '720p');
    this.duration.set(req.duration || 5);
    this.seed.set(req.seed ?? '');
    this.lighting.set(req.look ?? null);
    this.lookIntensity.set(
      req.look_intensity === 'subtle' || req.look_intensity === 'strong'
        ? req.look_intensity
        : 'medium',
    );
    this.reusedAudio.set(
      (req.content ?? [])
        .filter((c) => c.type === 'audio' && !!c.id)
        .map((c) => ({ id: String(c.id), name: c.name ?? String(c.id) })),
    );
    const model = this.models().find((m) => m.name === req.model);
    if (model) {
      this.selectedModel.set(model);
    }
    // Referencias originales del request: se restauran POR ID al cargar los
    // recursos (no dependen de que los @ del texto resuelvan contra el
    // catálogo actual). Sin esto el video rehecho perdía personajes/props.
    const refs = (req.content ?? [])
      .filter((c) => c.type === 'image' && !!c.id)
      .map((c) => ({ id: String(c.id), name: c.name ?? String(c.id) }));
    // Proyecto de la generación original (si tuvo uno y sigue existiendo):
    // onProjectChange recarga SUS recursos (slots + selección) y limpia la
    // sesión de día.
    const eventId = req.event_id || '';
    if (eventId && this.projects().some((p) => p.id === eventId)) {
      this.onProjectChange(eventId);
      // Después del cambio (que descarta pendientes): esta carga los aplica.
      this.pendingReuseRefs = refs;
    } else if (refs.length) {
      // Sin proyecto (p.ej. llegada desde Infoproductos): los recursos ya
      // cargados alcanzan, o se piden por id.
      this.pendingReuseRefs = refs;
      this.restorePendingReuseRefs(this.assets());
    }
    // Los @ del prompt restauran los recursos citados: menciones, selección
    // y slots (al llegar los assets del proyecto se re-resuelven solos).
    this.syncMentionsFromText();
    this.syncSelectionWithMentions();
    // Arrancar al inicio del prompt reusado: con prompts largos el caret caía
    // al final y el textarea scrolleado, fuera de la vista del overlay.
    setTimeout(() => {
      const textarea = this.promptTextarea;
      if (!textarea) {
        return;
      }
      textarea.focus();
      textarea.setSelectionRange(0, 0);
      textarea.scrollTop = 0;
    });
  }

  /** Miniatura pública de una imagen de referencia (asset ya cargado). */
  protected refThumbUrl(refId: string): string {
    const asset = this.assets().find((a) => a.id === refId);
    return asset?.thumbnail_url || asset?.url || '';
  }

  private takeCode(): string {
    const stamp = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `STU-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}`;
  }

  protected takeStatusSeverity(
    status: StudioTake['status'],
  ): 'success' | 'danger' | 'info' | 'warn' | 'secondary' {
    switch (status) {
      case 'succeeded':
        return 'success';
      case 'failed':
        return 'danger';
      case 'running':
        return 'info';
      case 'cancelled':
        return 'warn';
      default:
        return 'secondary';
    }
  }

  /** Por dónde salió la toma: "Mi GPU" (bridge) o worker central. */
  protected takeDispatchLabel(dispatch: NonNullable<StudioTake['dispatch']>): string {
    return this.translate.instant(
      dispatch === 'central' ? 'STUDIO.DISPATCH_CENTRAL' : 'STUDIO.DISPATCH_BRIDGE',
    );
  }

  protected takeDispatchTitle(dispatch: NonNullable<StudioTake['dispatch']>): string {
    return this.translate.instant(
      dispatch === 'central' ? 'STUDIO.DISPATCH_CENTRAL_TITLE' : 'STUDIO.DISPATCH_BRIDGE_TITLE',
    );
  }

  protected takeStatusLabel(status: StudioTake['status']): string {
    const labels: Record<StudioTake['status'], string> = {
      queued: this.translate.instant('STUDIO.STATUS_QUEUED'),
      running: this.translate.instant('STUDIO.STATUS_RUNNING'),
      succeeded: this.translate.instant('STUDIO.STATUS_SUCCEEDED'),
      failed: this.translate.instant('STUDIO.STATUS_FAILED'),
      cancelled: this.translate.instant('STUDIO.STATUS_CANCELLED'),
    };
    return labels[status];
  }

  protected formatTime(ts: number): string {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  /**
   * Atajos de teclado UI-only: solo invocan métodos/sets existentes.
   * - Ctrl/Cmd+Enter: generar si se puede.
   * - `/` fuera de campos editables: foco al prompt.
   * - Escape: cierra lo abierto por prioridad (menciones, popovers, fullscreen, diálogos).
   */
  protected onShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      if (this.canGenerate()) {
        this.generate();
      }
      return;
    }
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('input, textarea, select, [contenteditable]')
      ) {
        return;
      }
      event.preventDefault();
      this.promptTextarea?.focus();
      return;
    }
    if (event.key === 'Escape') {
      if (this.mentionMenuOpen()) {
        this.closeMentionMenu();
        return;
      }
      const duration = this.durationPopover();
      if (duration?.overlayVisible) {
        duration.hide();
        return;
      }
      const asset = this.assetPopover();
      if (asset?.overlayVisible) {
        asset.hide();
        return;
      }
      if (this.fullscreenAsset()) {
        this.closeFullscreen();
        return;
      }
      if (this.projectDialogVisible()) {
        this.projectDialogVisible.set(false);
        return;
      }
      if (this.libraryPickerVisible()) {
        this.libraryPickerVisible.set(false);
      }
    }
  }
}

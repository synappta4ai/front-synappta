import { CurrencyPipe, DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppDatePipe } from '@pipes/app-date.pipe';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, debounceTime, EMPTY, finalize, lastValueFrom, of, Subject } from 'rxjs';

import { Button } from 'primeng/button';
import { IconField } from 'primeng/iconfield';
import { InputIcon } from 'primeng/inputicon';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';

import { ServerUrlPipe } from '@pipes/server-url.pipe';
import { formatBytesValue } from '@pipes/format-bytes.pipe';
import {
  AssetSectionKey,
  assetMatchesSection,
  FileAsset,
  FileIngredientRef,
  FileListFilters,
} from '@modules/library/interfaces';
import { AgencyService } from '@modules/agency/services';
import { GenerationLog } from '@modules/agency/interfaces';
import { LibraryService } from '@modules/library/services';
import { ActiveProjectStore } from '@modules/projects/services';
import { SendToEditorButtonComponent } from '@modules/editor/ui/send-to-editor-button/send-to-editor-button.component';
import { AssetEditDialogComponent } from '@shared/components/asset-edit-dialog/asset-edit-dialog';
import { CoverflowComponent } from '@shared/components/coverflow/coverflow.component';
import { ImgFadeDirective } from '@shared/components/img-fade/img-fade.directive';
import { VideoFrameDirective } from '@shared/components/video-frame/video-frame.directive';
import { PageContainerComponent } from '@shared/components/page-container/page-container.component';
import { GuideOverlay } from '@shared/components/guide/guide-overlay.component';
import { tourSteps } from '@shared/components/guide/guide-tours';
import { downloadRemoteFile } from '@utils/download-url';
import { humanFileName } from '@utils/human-filename';
import { UiStateComponent } from '@shared/components/ui-state/ui-state.component';
import {
  fileBaseName,
  fileExtension,
  PendingUpload,
  UploadRenameDialogComponent,
} from '@shared/components/upload-rename-dialog/upload-rename-dialog.component';

/** Clasificación de la biblioteca: medios por MIME + secciones de assets. */
type ResFilter = 'all' | 'images' | 'videos' | 'audio' | AssetSectionKey | 'other';

interface ResOption {
  value: ResFilter;
  labelKey: string;
  icon: string;
}

/**
 * Card de la galería. Los recursos que comparten un ingrediente (personaje,
 * locación, prop) se muestran juntos: `files` son todas sus imágenes y
 * `primary` es la más reciente, la que representa la card.
 */
interface ResourceGroup {
  key: string;
  primary: FileAsset;
  files: FileAsset[];
  /** Ingredientes del grupo, sin repetir (un archivo puede tener varios). */
  ingredients: FileIngredientRef[];
}

/** Cuántos mini iconos entran en la card antes de resumir con "+N". */
const GROUP_THUMBS_VISIBLE = 5;

interface GenerationMeta {
  model: string;
  cost: number;
  user: string;
}

/** Clave laxa para comparar nombres de ingrediente: "Enrrique" ≡ "Enrique". */
function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/(.)\1+/g, '$1');
}
/** Cuántos chips de ingrediente se muestran antes de resumir con "+N". */
const INGREDIENTS_VISIBLE = 3;

@Component({
  selector: 'app-resources',
  imports: [
    FormsModule,
    PageContainerComponent,
    AssetEditDialogComponent,
    Button,
    IconField,
    InputIcon,
    InputText,
    Message,
    DatePipe,
    CurrencyPipe,
    ServerUrlPipe,
    ImgFadeDirective,
    VideoFrameDirective,
    SendToEditorButtonComponent,
    CoverflowComponent,
    TranslatePipe,
    GuideOverlay,
    UploadRenameDialogComponent,
    AppDatePipe,
    UiStateComponent,
  ],
  providers: [ServerUrlPipe],
  templateUrl: './resources.component.html',
  styleUrl: './resources.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResourcesComponent {
  // ─── Guía contextual ──────────────────────────────────────────
  protected readonly guideScope = 'resources.v1';
  protected readonly guideSteps = tourSteps(this.guideScope, [
    {
      id: 'toolbar',
      target: '[data-guide="res-toolbar"]',
      placement: 'bottom' as const,
      done: () => this.total() > 0,
    },
    {
      id: 'tabs',
      target: '[data-guide="res-tabs"]',
      placement: 'bottom' as const,
    },
    {
      id: 'coverflow',
      target: '[data-guide="res-coverflow"]',
      placement: 'top' as const,
    },
  ]);

  private readonly libraryService = inject(LibraryService);
  /** Trazabilidad: qué modelo/usuario/costo hay detrás de un recurso. */
  private readonly agencyService = inject(AgencyService);
  private readonly activeProject = inject(ActiveProjectStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly serverUrl = inject(ServerUrlPipe);
  private readonly translate = inject(TranslateService);

  protected readonly pageSize = 48;

  protected readonly files = signal<FileAsset[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly total = signal(0);

  protected readonly searchInput = signal('');
  private readonly searchTerm = signal('');
  private readonly search$ = new Subject<string>();

  protected readonly filter = signal<ResFilter>('all');

  protected readonly filterOptions: ResOption[] = [
    { value: 'all', labelKey: 'LIBRARY.FILTER_ALL', icon: 'md md-grid_view' },
    { value: 'images', labelKey: 'LIBRARY.FILTER_IMAGES', icon: 'md md-image' },
    { value: 'videos', labelKey: 'LIBRARY.FILTER_VIDEOS', icon: 'md md-videocam' },
    { value: 'audio', labelKey: 'LIBRARY.FILTER_AUDIO', icon: 'md md-play_circle' },
    { value: 'character', labelKey: 'LIBRARY.FILTER_CHARACTER', icon: 'md md-person' },
    { value: 'location', labelKey: 'LIBRARY.FILTER_LOCATION', icon: 'md md-place' },
    { value: 'props', labelKey: 'LIBRARY.FILTER_PROPS', icon: 'md md-inventory_2' },
    { value: 'other', labelKey: 'LIBRARY.FILTER_OTHER', icon: 'md md-description' },
  ];

  /**
   * Metadatos de la generación que produjo un archivo (modelo, costo, autor).
   * Se indexan por nombre de archivo porque el modelo de `files` no guarda el
   * vínculo con la generación; si no hay coincidencia, la ficha muestra "—".
   */
  private readonly generationByFile = signal<Record<string, GenerationMeta>>({});

  private loadGenerationMeta(): void {
    this.agencyService
      .listGenerationLogs({ limit: 300 })
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((page) => {
        if (!page) {
          return;
        }
        const map: Record<string, GenerationMeta> = {};
        for (const log of page.logs ?? []) {
          for (const output of log.outputs ?? []) {
            const url = output.localUrl || output.url || '';
            const base = decodeURIComponent(url.split('?')[0].split('/').pop() ?? '').trim().toLowerCase();
            if (!base) {
              continue;
            }
            map[base] = {
              model: log.model_name,
              cost: log.estimated_cost ?? 0,
              user: log.user_display_name ?? '',
            };
          }
        }
        this.generationByFile.set(map);
      });
  }

  /** Ficha de la generación detrás del recurso, si el catálogo la reconoce. */
  protected generationMeta(file: FileAsset): GenerationMeta | null {
    return this.generationByFile()[file.filename.trim().toLowerCase()] ?? null;
  }

  protected cardModel(file: FileAsset): string {
    return this.generationMeta(file)?.model || '';
  }

  protected cardUser(file: FileAsset): string {
    return this.generationMeta(file)?.user || '';
  }

  protected cardCost(file: FileAsset): number | null {
    return this.generationMeta(file)?.cost ?? null;
  }

  /** Descripción de cada personaje/locación/prop, por id de ingrediente. */
  private readonly ingredientDescriptions = signal<Record<string, string>>({});
  /** El mismo dato por nombre normalizado: hay ingredientes duplicados por nombre. */
  private readonly ingredientDescriptionsByName = signal<Record<string, string>>({});

  /** Nombres de proyecto, por id (catálogo ya cargado por ActiveProjectStore). */
  private readonly projectNamesById = computed<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const project of this.activeProject.projects()) {
      map[project.id] = project.name;
    }
    return map;
  });

  /** Proyectos a los que está ligado el recurso (nombres, no ids). */
  protected projectLabel(group: ResourceGroup): string {
    const ids = group.primary.project_ids ?? [];
    const names = ids.map((id) => this.projectNamesById()[id]).filter((name): name is string => !!name);
    if (names.length > 0) {
      return names.join(', ');
    }
    return ids.length > 0
      ? this.translate.instant('LIBRARY.PROJECTS_COUNT', { count: ids.length })
      : '';
  }

  /** Descripción del primer ingrediente del grupo, si el catálogo la tiene. */
  /**
   * Ingredientes sin repetir por nombre: un mismo grupo puede arrastrar la
   * misma referencia varias veces (una por archivo) y la ficha la mostraba
   * dos veces.
   */
  protected uniqueIngredients(group: ResourceGroup): FileIngredientRef[] {
    const seen = new Set<string>();
    const out: FileIngredientRef[] = [];
    for (const ing of group.ingredients) {
      const key = normalizeName(ing.name);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      out.push(ing);
    }
    return out;
  }

  protected ingredientDescription(group: ResourceGroup): string {
    const byId = this.ingredientDescriptions();
    const byName = this.ingredientDescriptionsByName();
    for (const ing of group.ingredients) {
      const description = (byId[ing.id] || byName[normalizeName(ing.name)] || '').trim();
      if (description) {
        return description;
      }
    }
    return '';
  }

  // ── Carrusel coverflow ───────────────────────────────────────────────────
  /** Índice activo del carrusel. Se reinicia al cambiar filtro o búsqueda. */
  protected readonly cfIndex = signal(0);

  /** El carrusel pide una identidad estable por item. */
  protected readonly groupKey = (group: ResourceGroup): string => group.key;

  protected readonly positionLabel = (index: number, total: number): string =>
    this.translate.instant('SHARED.COVERFLOW.POSITION', { index, total });

  protected setFilter(value: ResFilter): void {
    this.filter.set(value);
    this.cfIndex.set(0);
  }

  /**
   * La tarjeta activa usa el archivo completo (nitidez); las de fondo, la
   * miniatura. La miniatura queda de fondo en CSS para que el cambio no parpadee.
   */
  /** Original a resolución completa: solo la tarjeta activa lo pide. */
  protected fullUrl(file: FileAsset): string {
    return file.url || this.thumbUrl(file);
  }

  protected thumbUrl(file: FileAsset): string {
    return file.thumbnail_url || file.url || '';
  }

  protected kindIcon(file: FileAsset): string {
    if (file.mime_type?.startsWith('image/')) return 'md md-image';
    if (file.mime_type?.startsWith('video/')) return 'md md-videocam';
    if (file.mime_type?.startsWith('audio/')) return 'md md-play_circle';
    return 'md md-description';
  }

  protected kindLabel(file: FileAsset): string {
    if (file.mime_type?.startsWith('image/')) return this.translate.instant('LIBRARY.FILTER_IMAGES');
    if (file.mime_type?.startsWith('video/')) return this.translate.instant('LIBRARY.FILTER_VIDEOS');
    if (file.mime_type?.startsWith('audio/')) return this.translate.instant('LIBRARY.FILTER_AUDIO');
    return this.translate.instant('LIBRARY.FILTER_OTHER');
  }

  /**
   * Título de la tarjeta en lenguaje humano. Si el archivo se llama
   * `hf_20261126_...png` no se muestra eso: se muestra qué es y de cuándo es.
   * El nombre técnico sigue disponible en el tooltip.
   */
  protected displayName(file: FileAsset): string {
    const human = humanFileName(file.filename);
    if (human) {
      return human;
    }
    return this.translate.instant('LIBRARY.CARD_UNTITLED', { kind: this.kindLabel(file) });
  }

  // ── Modal "Editar elemento" (componente compartido) ─────────────────────
  protected readonly editorVisible = signal(false);
  protected readonly editorAsset = signal<FileAsset | null>(null);

  protected readonly uploading = signal(false);
  protected readonly uploadProgress = signal<{ done: number; total: number } | null>(null);

  /** Archivos elegidos esperando nombre (diálogo de renombrado previo). */
  protected readonly pendingUploads = signal<PendingUpload[]>([]);
  protected readonly renameOpen = signal(false);

  /** Miniaturas que fallaron (archivo ausente/500 en el servidor). */
  protected readonly brokenThumbs = signal<ReadonlySet<string>>(new Set());

  protected markThumbBroken(id: string): void {
    if (this.brokenThumbs().has(id)) {
      return;
    }
    const next = new Set(this.brokenThumbs());
    next.add(id);
    this.brokenThumbs.set(next);
  }

  constructor() {
    this.loadIngredientDescriptions();
    this.loadGenerationMeta();
    this.search$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.searchTerm.set(value);
      this.page.set(1);
      this.cfIndex.set(0);
      this.load();
    });

    this.load();
  }

  // ── Datos ────────────────────────────────────────────────────────────────

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    const filters: FileListFilters = {
      page: this.page(),
      pageSize: this.pageSize,
      q: this.searchTerm() || undefined,
    };
    this.libraryService
      .listFilesPaginated(filters)
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('LIBRARY.ERRORS.LOAD'));
          return EMPTY;
        }),
        finalize(() => this.loading.set(false)),
      )
      .subscribe((res) => {
        this.files.set([...((res.items ?? []) as FileAsset[])]);
        this.total.set(res.total ?? 0);
      });
  }

  protected onSearchInput(value: string): void {
    this.searchInput.set(value);
    this.search$.next(value);
  }

  protected prevPage(): void {
    if (this.page() <= 1) return;
    this.page.update((value) => value - 1);
    this.cfIndex.set(0);
    this.load();
  }

  protected nextPage(): void {
    if (!this.hasNext()) return;
    this.page.update((value) => value + 1);
    this.cfIndex.set(0);
    this.load();
  }

  protected hasNext(): boolean {
    return this.page() * this.pageSize < this.total();
  }

  // ── Clasificación ────────────────────────────────────────────────────────

  /**
   * El listado de /files solo trae id/tipo/nombre del ingrediente; la
   * descripción vive en el catálogo, que se pide una vez y se cachea.
   */
  private loadIngredientDescriptions(): void {
    this.libraryService
      .listIngredients()
      .pipe(
        catchError(() => of([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((list) => {
        const byId: Record<string, string> = {};
        const byName: Record<string, string> = {};
        for (const item of list) {
          const description = item.ingredient.description?.trim();
          if (!description) {
            continue;
          }
          byId[item.ingredient.id] = description;
          byName[normalizeName(item.ingredient.name)] = description;
        }
        this.ingredientDescriptions.set(byId);
        this.ingredientDescriptionsByName.set(byName);
      });
  }

  private matchesFilter(file: FileAsset, key: ResFilter): boolean {
    switch (key) {
      case 'all':
        return true;
      case 'images':
        return !!file.mime_type?.startsWith('image/');
      case 'videos':
        return !!file.mime_type?.startsWith('video/');
      case 'audio':
        return !!file.mime_type?.startsWith('audio/');
      case 'other':
        return (
          !file.mime_type?.startsWith('image/') &&
          !file.mime_type?.startsWith('video/') &&
          !file.mime_type?.startsWith('audio/')
        );
      default:
        return assetMatchesSection(file, key);
    }
  }

  protected readonly groupThumbsVisible = GROUP_THUMBS_VISIBLE;
  protected readonly ingredientsVisible = INGREDIENTS_VISIBLE;

  /**
   * Agrupa por ingrediente: dos recursos del mismo personaje/locación/prop
   * caen en una sola card. Un archivo sin ingredientes queda solo, y si dos
   * grupos comparten ingrediente (archivos con dos refs) se unen también.
   */
  private groupFiles(files: FileAsset[]): ResourceGroup[] {
    const parent = files.map((_, index) => index);
    const find = (start: number): number => {
      let index = start;
      while (parent[index] !== index) {
        parent[index] = parent[parent[index]];
        index = parent[index];
      }
      return index;
    };
    const union = (a: number, b: number): void => {
      const rootA = find(a);
      const rootB = find(b);
      if (rootA !== rootB) {
        parent[rootB] = rootA;
      }
    };

    const owner = new Map<string, number>();
    files.forEach((file, index) => {
      for (const ref of file.ingredients ?? []) {
        const first = owner.get(ref.id);
        if (first === undefined) {
          owner.set(ref.id, index);
        } else {
          union(first, index);
        }
      }
    });

    const byRoot = new Map<number, ResourceGroup>();
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const root = find(index);
      let group = byRoot.get(root);
      if (!group) {
        group = { key: `file:${file.id}`, primary: file, files: [], ingredients: [] };
        byRoot.set(root, group);
      }
      group.files.push(file);
    }

    // El endpoint devuelve los archivos más nuevos primero: el primero del
    // grupo (y por lo tanto su miniatura) es el recurso más reciente.
    return [...byRoot.values()].map((group) => {
      const ingredients: FileIngredientRef[] = [];
      const seen = new Set<string>();
      for (const file of group.files) {
        for (const ref of file.ingredients ?? []) {
          if (!seen.has(ref.id)) {
            seen.add(ref.id);
            ingredients.push(ref);
          }
        }
      }
      const first = ingredients[0];
      return {
        ...group,
        ingredients,
        key: first ? `ing:${first.id}` : group.key,
      };
    });
  }

  /** Una card por ingrediente (o recurso suelto) de la página actual. */
  protected readonly groups = computed(() => this.groupFiles(this.files()));

  protected readonly counts = computed<Record<ResFilter, number>>(() => {
    const counts: Record<ResFilter, number> = {
      all: 0,
      images: 0,
      videos: 0,
      audio: 0,
      character: 0,
      location: 0,
      props: 0,
      other: 0,
    };
    for (const group of this.groups()) {
      counts.all += 1;
      for (const key of [
        'images',
        'videos',
        'audio',
        'character',
        'location',
        'props',
        'other',
      ] as const) {
        if (group.files.some((file) => this.matchesFilter(file, key))) {
          counts[key] += 1;
        }
      }
    }
    return counts;
  });

  /** Cards que pasan el filtro activo (entra si alguno de sus archivos entra). */
  protected readonly filteredGroups = computed(() => {
    const filter = this.filter();
    return filter === 'all'
      ? this.groups()
      : this.groups().filter((group) =>
          group.files.some((file) => this.matchesFilter(file, filter)),
        );
  });

  // ── Subida ───────────────────────────────────────────────────────────────

  protected onUpload(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (files.length === 0 || this.uploading()) {
      return;
    }
    // Se pide el nombre ANTES de subir: los recursos se guardaban con el nombre
    // del archivo original (`hf_2026...png`), imposible de encontrar después.
    this.pendingUploads.set(
      files.map((file) => ({ file, name: fileBaseName(file.name) })),
    );
    this.renameOpen.set(true);
    input.value = '';
  }

  /** El usuario confirmó los nombres: se suben tal como los nombró. */
  protected onRenameConfirmed(items: PendingUpload[]): void {
    this.renameOpen.set(false);
    const named = items.map(
      (item) =>
        new File([item.file], item.name + fileExtension(item.file.name), {
          type: item.file.type,
          lastModified: item.file.lastModified,
        }),
    );
    this.pendingUploads.set([]);
    this.uploading.set(true);
    this.uploadProgress.set({ done: 0, total: named.length });
    void this.uploadSequentially(named);
  }

  protected onRenameCancelled(): void {
    this.renameOpen.set(false);
    this.pendingUploads.set([]);
  }

  private async uploadSequentially(files: File[]): Promise<void> {
    let done = 0;
    for (const file of files) {
      const category = file.type.startsWith('video/')
        ? 'videos'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'images';
      try {
        await lastValueFrom(
          this.libraryService.uploadFile(
            file,
            category,
            this.activeProject.projectId() ?? undefined,
          ),
        );
      } catch {
        this.error.set(this.translate.instant('LIBRARY.ERRORS.UPLOAD', { name: file.name }));
      }
      done += 1;
      this.uploadProgress.set({ done, total: files.length });
    }
    this.uploading.set(false);
    this.uploadProgress.set(null);
    this.page.set(1);
    this.load();
  }

  /** Abre la modal "Editar elemento" del componente compartido. */
  /**
   * Clic/tap sobre la foto: si la tarjeta ya está al frente se abre el visor;
   * si está de lado, el clic solo la trae al centro (lo hace el carrusel).
   */
  protected openCard(group: ResourceGroup, isActive: boolean): void {
    if (isActive) {
      this.openViewer(group.primary);
    }
  }

  protected openViewer(file: FileAsset): void {
    this.editorAsset.set(file);
    this.editorVisible.set(true);
  }

  /** Refleja un asset guardado en la grilla (chip de ingrediente al instante). */
  protected mergeAsset(saved: FileAsset): void {
    this.files.update((list) => list.map((item) => (item.id === saved.id ? saved : item)));
  }

  protected absoluteUrl(url: string | null | undefined): string {
    return this.serverUrl.transform(url);
  }

  protected download(url: string | null | undefined, filename?: string | null): void {
    void downloadRemoteFile(url ?? '', filename ?? undefined);
  }

  protected formatSize(size: number | null): string {
    return formatBytesValue(size);
  }

  protected ingTypeLabel(type: string | null): string {
    const key =
      type === 'character'
        ? 'LIBRARY.ING_CHARACTER'
        : type === 'location'
          ? 'LIBRARY.ING_LOCATION'
          : type === 'props' || type === 'prop'
            ? 'LIBRARY.ING_PROP'
            : null;
    return key
      ? this.translate.instant(key)
      : (type ?? this.translate.instant('LIBRARY.ING_RESOURCE'));
  }

  /** Tooltip con los ingredientes que no entran como chip (resumen "+N"). */
  protected hiddenIngredientsTitle(group: ResourceGroup): string {
    return group.ingredients
      .slice(INGREDIENTS_VISIBLE)
      .map((ing) => `${this.ingTypeLabel(ing.type)}: ${ing.name}`)
      .join('\n');
  }
}

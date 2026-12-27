import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormControl,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

import { Popover } from 'primeng/popover';
import { Select } from 'primeng/select';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';

import { TranslateService } from '@ngx-translate/core';

import { AiModel, CredentialProvider, Modality } from '../../interfaces';
import { ModelCatalogService } from '../../services';
import { GpuCapabilityService } from '@modules/gpu/services/gpu-capability.service';
import { DEFAULT_IMAGE_MODEL_PREFERENCE } from '@core/constants';
import { UiStateComponent } from '@shared/components/ui-state/ui-state.component';

/** Estado de carga del catálogo que alimenta el desplegable. */
type CatalogState =
  | { readonly status: 'loading'; readonly models: readonly AiModel[] }
  | { readonly status: 'error'; readonly models: readonly AiModel[] }
  | { readonly status: 'ready'; readonly models: readonly AiModel[] };

const LOADING: CatalogState = { status: 'loading', models: [] };

/** Con más modelos que este umbral el buscador se activa solo. */
const FILTER_AUTO_THRESHOLD = 5;

/** Modelo por defecto cuando el consumidor no elige uno (solo modalidad imagen). */
const DEFAULT_IMAGE_MODELS = DEFAULT_IMAGE_MODEL_PREFERENCE;

/**
 * Margen sobre la VRAM del catálogo para decir "corre cómodo" (mismo criterio
 * que el panel de GPU): `vram_gb` es el pico del pipeline y falta el resto
 * (activaciones, CUDA, escritorio), así que con el spec justo entra pero deja
 * la GPU al límite.
 */
const FIT_HEADROOM = 1.25;

/** Cuánto le cuesta a un modelo correr en la GPU del tenant. */
type ModelFit = 'good' | 'tight' | 'insufficient';

/**
 * Selector de modelos del catálogo, reusable y por modalidad.
 *
 * Se le dice qué listar por props: `modality` acepta una modalidad o varias
 * (texto, voz, imagen, video) y, si hace falta, se acota con `ratio`,
 * `provider` o `names`. El catálogo sale de `ModelCatalogService`, memorizado
 * por modalidad: dos selectores de la misma pantalla (p. ej. texto + imagen)
 * comparten una sola petición.
 *
 * Extras opcionales para los consumidores migrados (Agency, Studio):
 * `autoLabel` antepone la opción vacía ("automático"), `extraOptions`
 * agrega modelos fuera del catálogo (p. ej. el LLM de la credencial,
 * siempre de la modalidad pedida), `filter` fuerza el buscador (si no,
 * se activa solo con más de 5 modelos), `showBadges` muestra
 * worker/VRAM/no disponible (Studio) y `tooltip` el hint del desplegable.
 * Cada fila lleva tabs redondos con icono por cada ingrediente que el modelo
 * acepta (texto, imagen, video, audio), el proveedor y un botón de
 * información con un popover: tipo, ingredientes, etiquetas del maestro,
 * metadata y detalle del worker.
 *
 * El valor es el `name` del modelo (sirve en `ngModel` y en formularios
 * reactivos); `selectionChange` entrega el modelo completo cuando el consumidor
 * necesita sus `defaults`.
 *
 * ```html
 * <app-model-select modality="image" [ratio]="'3:2'" [(ngModel)]="model" />
 * <app-model-select modality="video" formControlName="model" />
 * ```
 */
@Component({
  selector: 'app-model-select',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    Popover,
    Select,
    Tag,
    Tooltip,
    UiStateComponent,
  ],
  templateUrl: './model-select.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => ModelSelectComponent),
      multi: true,
    },
  ],
})
export class ModelSelectComponent implements ControlValueAccessor {
  private readonly catalog = inject(ModelCatalogService);
  private readonly gpuCaps = inject(GpuCapabilityService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Modalidad(es) a listar: 'text' | 'audio' | 'image' | 'video'. */
  readonly modality = input<Modality | readonly Modality[]>('image');
  /** Sólo modelos que declaren esta relación de aspecto. */
  readonly ratio = input<string | null>(null);
  /** Sólo modelos de este proveedor de credenciales. */
  readonly provider = input<CredentialProvider | null>(null);
  /** Sólo estos nombres (para herramientas atadas a un modelo concreto). */
  readonly names = input<readonly string[] | null>(null);
  /** Auto-select: gana el primer nombre de esta lista que exista en el catálogo. */
  readonly prefer = input<readonly string[] | null>(null);
  /** Sólo modelos que acepten imágenes de referencia (max_references > 0 o ruta multi-referencia). */
  readonly requiresReferences = input(false);
  /** Texto ya traducido de la opción vacía ('' = automático); sin valor no hay opción vacía. */
  readonly autoLabel = input<string | null>(null);
  /** Modelos fuera del catálogo que se agregan al final (p. ej. LLM de la credencial). */
  readonly extraOptions = input<readonly AiModel[]>([]);
  /** Fuerza el buscador del desplegable (Studio); si no, aparece solo con más de 5 modelos. */
  readonly filter = input(false);
  /** Muestra badges de worker/VRAM/no disponible (Studio). */
  readonly showBadges = input(false);
  /** Texto ya traducido del badge de worker; sin valor no se muestra. */
  readonly workerLabel = input<string | null>(null);
  /** Texto ya traducido del badge de no disponible; sin valor no se muestra. */
  readonly unavailableLabel = input<string | null>(null);
  /** Texto ya traducido del hint con tooltip; sin valor no hay tooltip. */
  readonly tooltip = input<string | null>(null);
  /** Elige el primer modelo cuando el control llega vacío. */
  readonly autoSelect = input(true);
  /** Id del `<select>`, para asociarle un `<label for>`. */
  readonly inputId = input('model-select');
  /** Texto ya traducido; sin valor usa la clave i18n por defecto. */
  readonly placeholder = input<string | null>(null);

  /** Modelo elegido completo (nombre, defaults, proveedor). */
  readonly selectionChange = output<AiModel | null>();

  private readonly modalities = computed<readonly Modality[]>(() => {
    const value = this.modality();
    return typeof value === 'string' ? [value] : [...value];
  });

  /** Reintento manual: el servicio limpia su caché en error, así que re-suscribir refetchea. */
  private readonly retryTick = signal(0);

  protected readonly state = toSignal(
    toObservable(computed(() => ({ modalities: this.modalities(), tick: this.retryTick() }))).pipe(
      switchMap(({ modalities }) =>
        this.catalog.byModalities(modalities).pipe(
          map((models): CatalogState => ({ status: 'ready', models })),
          startWith(LOADING),
          catchError(() => of<CatalogState>({ status: 'error', models: [] })),
        ),
      ),
    ),
    { initialValue: LOADING },
  );

  protected reload(): void {
    this.retryTick.update((v) => v + 1);
  }

  /**
    * Recarga pedida desde afuera (botón del panel): olvida el catálogo
    * memorizado por el servicio y vuelve a pedirlo. Las GPU del worker
    * aparecen/desaparecen sin reiniciar la app, así que la lista puede
    * quedar vieja.
    */
  forceReload(): void {
    this.catalog.refresh();
    // La VRAM puede haber cambiado (GPU emparejada, pausa, otro equipo): el
    // color del chip [Worker] sale de esa medición, no de la lista.
    this.gpuCaps.refresh();
    this.retryTick.update((v) => v + 1);
  }

  /** VRAM total (MB) de la GPU del tenant; `null` = sin GPU o back caído. */
  private readonly workerVramMb = toSignal(this.gpuCaps.vramMb(), { initialValue: null });

  /**
   * Veredicto de encaje para un modelo ya descargado contra la VRAM real del
   * tenant (mismo criterio que el panel de GPU). Sin GPU conocida, sin spec o
   * para modelos no descargados no se inventa nada: `null`.
   */
  protected fitFor(model: AiModel): ModelFit | null {
    const totalMb = this.workerVramMb();
    if (totalMb === null || !this.isDownloaded(model)) return null;
    const needGb = this.vramGb(model) ?? 0;
    if (needGb <= 0) return null;
    // La GPU reporta la VRAM usable, algo por debajo de la comercial (una de
    // 8 GB marca ~8123 MB): se redondea hacia arriba al GB para comparar con
    // el spec del catálogo y no marcar en rojo un modelo que sí entra.
    const totalGb = Math.ceil(totalMb / 1024);
    if (totalGb >= needGb * FIT_HEADROOM) return 'good';
    if (totalGb >= needGb) return 'tight';
    return 'insufficient';
  }

  /** Orden de recomendación: lo que corre cómodo primero, lo que no entra al final. */
  private fitRank(model: AiModel): number {
    switch (this.fitFor(model)) {
      case 'good':
        return 0;
      case 'insufficient':
        return 2;
      default:
        return 1;
    }
  }

  /** Control interno: el desplegable habla formularios, el exterior también. */
  protected readonly control = new FormControl<string>('', { nonNullable: true });
  protected readonly value = signal('');

  /** p-select exige un array mutable; el filtro siempre devuelve uno nuevo. */
  protected readonly filtered = computed<AiModel[]>(() => {
    const names = this.names();
    const ratio = this.ratio();
    const provider = this.provider();
    const requiresReferences = this.requiresReferences();
    const catalog = [...this.state().models]
      .filter(
        (model) =>
          (!names || names.includes(model.name)) &&
          (!ratio || (model.defaults?.ratios ?? []).includes(ratio)) &&
          (!provider || model.credential_provider === provider) &&
          (!requiresReferences || (model.max_references ?? 0) > 0 || !!model.reference_endpoint),
      )
      // Recomendación por hardware: los modelos que corren cómodos en la GPU
      // del tenant primero y los que no entran al final. Sin VRAM conocida el
      // orden queda intacto (todos con el mismo rank).
      .sort((a, b) => this.fitRank(a) - this.fitRank(b));
    const autoLabel = this.autoLabel();
    const auto: AiModel[] = autoLabel !== null ? [this.autoOption(autoLabel)] : [];
    // Los extras son de la modalidad del selector: un LLM de la credencial
    // no puede colarse en un desplegable de imagen (ni al revés).
    const allowed = new Set<Modality>(this.modalities());
    const extras = this.extraOptions().filter((model) => allowed.has(model.modality));
    return [...auto, ...catalog, ...extras];
  });

  /** Buscador visible si el consumidor lo pide o si hay más de 5 modelos. */
  protected readonly showFilter = computed(
    () =>
      this.filter() ||
      this.filtered().filter((model) => model.name !== '').length > FILTER_AUTO_THRESHOLD,
  );

  /** Opción vacía ("automático"): mismo shape para que el p-select la trate igual. */
  private autoOption(label: string): AiModel {
    const modalities = this.modalities();
    return {
      name: '',
      display_name: label,
      modality: modalities[0] ?? 'text',
      generator: '',
      credential_provider: '' as AiModel['credential_provider'],
      base_url: '',
      endpoint: '',
      gallery_sync: false,
      defaults: {},
    };
  }

  /**
   * Insumos que el modelo recibe además del texto ("ingredientes"): imagen,
   * video y audio. Lista vacía = solo texto. Se arma con lo que el catálogo
   * declara de verdad: `input_modalities` y las rutas/cupos de referencia.
   */
  protected ingredients(model: AiModel): string[] {
    const kinds: string[] = [];
    const modalities = new Set((model.input_modalities ?? []).map((m) => m.toLowerCase()));
    const takesImages =
      modalities.has('image') || (model.max_references ?? 0) > 0 || !!model.image_endpoint;
    if (takesImages) kinds.push('image');
    if (modalities.has('video')) kinds.push('video');
    if (modalities.has('audio')) kinds.push('audio');
    return kinds;
  }

  /**
    * Color del chip [Worker]: verde = corre cómodo en la GPU del tenant,
    * amarillo = justo, rojo = no entra o los pesos no están ahí. Gris = no
    * se conoce la GPU (no se inventa un veredicto).
    */
  protected workerSeverity(model: AiModel): 'success' | 'warn' | 'danger' | 'secondary' {
    if (this.isUnavailable(model)) return 'danger';
    switch (this.fitFor(model)) {
      case 'good':
        return 'success';
      case 'tight':
        return 'warn';
      case 'insufficient':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  /** Texto del tooltip del chip [Worker]: el detalle que no va en la fila. */
  protected workerTooltip(model: AiModel): string {
    const fit = this.fitFor(model) ?? 'unknown';
    const parts = [this.translate.instant('SHARED.MODEL_FIT_' + fit.toUpperCase())];
    const vram = this.vramGb(model);
    if (vram) {
      parts.push(this.translate.instant('SHARED.MODEL_WORKER_VRAM', { vram }));
    }
    if (this.isUnavailable(model)) {
      parts.push(this.translate.instant('SHARED.MODEL_WORKER_NOT_DOWNLOADED'));
    }
    return parts.join(' ');
  }

  /**
   * Tabs de ingredientes de la fila: texto (siempre) más lo que el modelo
   * acepta leer además del texto. Cada tab muestra su icono y un tooltip.
   */
  protected ingredientTabs(model: AiModel): string[] {
    return ['text', ...this.ingredients(model)];
  }

  /** Clases del icono de cada ingrediente (`md` base + glifo). */
  protected ingredientIcon(kind: string): string {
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

  /** Proveedor visible: el worker para modelos descargados, o el del catálogo. */
  protected providerLabel(model: AiModel): string {
    if (this.isDownloaded(model)) {
      return this.workerLabel() ?? 'Worker';
    }
    return model.credential_provider ? this.providerTag(model.credential_provider) : '';
  }

  /** Tooltip de una tab: dice que el modelo acepta ese ingrediente. */
  protected ingredientHint(kind: string): string {
    return this.translate.instant('SHARED.MODEL_ACCEPTS', {
      kind: this.translate.instant('SHARED.INGREDIENT_' + kind.toUpperCase()),
    });
  }

  /** Lista legible de ingredientes para el popover de información. */
  protected ingredientList(model: AiModel): string {
    return this.ingredientTabs(model)
      .map((kind) => this.translate.instant('SHARED.INGREDIENT_' + kind.toUpperCase()))
      .join(' · ');
  }

  /** Metadata del maestro como pares clave-valor para el popover. */
  protected metadataEntries(model: AiModel): { key: string; value: string }[] {
    return Object.entries(model.metadata ?? {}).map(([key, value]) => ({ key, value }));
  }

  protected isDownloaded(model: AiModel): boolean {
    return model.type === 'downloaded';
  }

  protected vramGb(model: AiModel): number | null {
    return model.downloaded?.vram_gb ?? null;
  }

  protected isUnavailable(model: AiModel): boolean {
    return model.downloaded ? model.downloaded.available === false : false;
  }

  /** Los servidores que corre el propio tenant llevan chip verde con su
   *  nombre comercial; el resto conserva el identificador del catálogo. */
  /** Primera etiqueta del maestro: lo que entra en el chip (null = texto genérico). */
  protected recommendTag(model: AiModel): string | null {
    return this.recommendTagsList(model)[0] ?? null;
  }

  /** Todas las etiquetas del maestro, para el tooltip del chip (null = sin tooltip). */
  protected recommendTags(model: AiModel): string | null {
    const tags = this.recommendTagsList(model);
    return tags.length > 1 ? tags.join(' · ') : null;
  }

  private recommendTagsList(model: AiModel): string[] {
    return (model.recommend_tags ?? []).map((t) => t.trim()).filter((t) => t !== '');
  }

  protected providerTag(provider: CredentialProvider): string {
    switch (provider) {
      case 'ollama':
        return 'Ollama';
      case 'lmstudio':
        return 'LM Studio';
      default:
        return provider;
    }
  }

  protected isLocalProvider(provider: CredentialProvider): boolean {
    return provider === 'ollama' || provider === 'lmstudio';
  }

  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly failed = computed(() => this.state().status === 'error');
  protected readonly empty = computed(
    () => this.state().status === 'ready' && this.filtered().length === 0,
  );

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    this.control.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => this.commit(name));

    // Mantiene una selección válida: si el valor no está en el catálogo (o
    // llega vacío y `autoSelect` está activo), adopta el primero disponible.
    effect(() => {
      const options = this.filtered();
      if (this.state().status !== 'ready' || options.length === 0) {
        return;
      }
      const current = this.value();
      if (current && options.some((model) => model.name === current)) {
        return;
      }
      if (!current && !this.autoSelect()) {
        return;
      }
      const isImageOnly =
        this.modalities().includes('image') && !this.modalities().includes('video');
      // El modelo por defecto de la app solo aplica cuando el consumidor no
      // impone una lista (`prefer`) y cuando el selector NO tiene opción
      // «Automático»: en Agency, '' significa "que decida el back" y pisarlo
      // con un modelo concreto cambiaría el comportamiento de esa pantalla.
      const preferNames =
        this.prefer() ??
        (isImageOnly && !this.autoLabel() ? DEFAULT_IMAGE_MODELS : []);
      const preferred = preferNames.find((name) => options.some((model) => model.name === name));
      this.control.setValue(preferred ?? options[0]!.name);
    });
  }

  writeValue(value: string | null): void {
    const name = value ?? '';
    this.value.set(name);
    this.control.setValue(name, { emitEvent: false });
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    if (isDisabled) {
      this.control.disable({ emitEvent: false });
      return;
    }
    this.control.enable({ emitEvent: false });
  }

  private commit(name: string): void {
    this.value.set(name);
    this.onChange(name);
    this.onTouched();
    this.selectionChange.emit(this.state().models.find((model) => model.name === name) ?? null);
  }
}

import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { AppDatePipe } from '@pipes/app-date.pipe';
import { UiStateComponent } from '@shared/components/ui-state/ui-state.component';
import { humanFileName } from '@utils/human-filename';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, EMPTY, finalize, of } from 'rxjs';

import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { IconField } from 'primeng/iconfield';
import { InputIcon } from 'primeng/inputicon';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';

import { ServerUrlPipe } from '@pipes/server-url.pipe';
import { formatDurationValue } from '@pipes/format-duration.pipe';
import { DispatchOrigin, GenerateRequest, GenerationLog } from '@modules/agency/interfaces';
import { AgencyService, TaskDispatchService } from '@modules/agency/services';
import { AdminService } from '@modules/admin/services/admin.service';
import type { BudgetCharge } from '@modules/admin/interfaces';
import { CoverflowComponent } from '@shared/components/coverflow/coverflow.component';
import { ImgFadeDirective } from '@shared/components/img-fade/img-fade.directive';
import { VideoFrameDirective } from '@shared/components/video-frame/video-frame.directive';
import { GuideOverlay } from '@shared/components/guide/guide-overlay.component';
import { tourSteps } from '@shared/components/guide/guide-tours';
import { PageContainerComponent } from '@shared/components/page-container/page-container.component';
import { UiIcon } from '@shared/components/ui-icon/ui-icon.component';
import { downloadRemoteFile } from '@utils/download-url';

type TypeFilter = 'all' | 'video' | 'image';

interface TypeOption {
  value: TypeFilter;
  labelKey: string;
  icon: string;
}

type StatusSeverity = 'success' | 'danger' | 'info' | 'warn' | 'secondary';

/** Agrupación por día local de `created_at` (orden cronológico descendente). */
interface DateGroup {
  /** Etiqueta localizada del día (mes en el idioma activo). */
  label: string;
  /** Epoch del día (medianoche local) para ordenar los grupos. */
  ts: number;
  logs: GenerationLog[];
}

@Component({
  selector: 'app-my-generations',
  imports: [
    FormsModule,
    GuideOverlay,
    PageContainerComponent,
    Button,
    Dialog,
    IconField,
    InputIcon,
    InputText,
    Message,
    Select,
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    ImgFadeDirective,
    VideoFrameDirective,
    CoverflowComponent,
    TranslatePipe,
    UiIcon,
    AppDatePipe,
    UiStateComponent,
  ],
  providers: [ServerUrlPipe],
  templateUrl: './my-generations.component.html',
  styleUrl: './my-generations.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyGenerationsComponent {
  // ─── Guía contextual ──────────────────────────────────────────
  protected readonly guideScope = 'my-generations.v1';
  protected readonly guideSteps = tourSteps(this.guideScope, [
    {
      id: 'toolbar',
      target: '[data-guide="mygen-toolbar"]',
      placement: 'bottom' as const,
      done: () => this.filtered().length > 0,
    },
    {
      id: 'days',
      target: '[data-guide="mygen-days"]',
      placement: 'bottom' as const,
    },
    {
      id: 'coverflow',
      target: '[data-guide="mygen-coverflow"]',
      placement: 'top' as const,
    },
  ]);
  private readonly agencyService = inject(AgencyService);
  private readonly adminService = inject(AdminService);
  private readonly dispatchRegistry = inject(TaskDispatchService);
  private readonly router = inject(Router);
  private readonly serverUrl = inject(ServerUrlPipe);
  private readonly translate = inject(TranslateService);

  private readonly pageSize = 48;
  private cursorTo: string | null = null;

  protected readonly logs = signal<GenerationLog[]>([]);
  /** Presupuesto aplicado por tarea (task_id -> cargo). */
  protected readonly budgetCharges = signal<Record<string, BudgetCharge>>({});
  protected readonly loading = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly exhausted = signal(false);

  protected readonly typeFilter = signal<TypeFilter>('all');
  protected readonly search = signal('');
  protected readonly projectId = signal<string | null>(null);
  /** Día seleccionado del filtro (epoch medianoche local); null = todos. */
  protected readonly selectedDay = signal<number | null>(null);

  protected readonly typeOptions: TypeOption[] = [
    { value: 'all', labelKey: 'AGENCY.HISTORY.FILTER_ALL', icon: 'md md-grid_view' },
    { value: 'video', labelKey: 'AGENCY.HISTORY.FILTER_VIDEOS', icon: 'md md-videocam' },
    { value: 'image', labelKey: 'AGENCY.HISTORY.FILTER_IMAGES', icon: 'md md-image' },
  ];

  protected readonly detailVisible = signal(false);
  protected readonly selected = signal<GenerationLog | null>(null);

  constructor() {
    // Cada vez que cambia el conjunto filtrado (tipo, día, búsqueda, proyecto)
    // el carrusel vuelve a la primera tarjeta: quedarse en el índice 30 de una
    // lista de 4 deja el carrusel en el vacío.
    effect(() => {
      const list = this.filtered();
      if (list === this.lastList) {
        return;
      }
      this.lastList = list;
      this.cfIndex.set(0);
    });
    this.load(true);
  }

  // ── Datos ────────────────────────────────────────────────────────────────

  /** Reintento desde el estado de error: recarga desde el principio. */
  protected reload(): void {
    this.load(true);
  }

  private load(reset: boolean): void {
    if (reset) {
      this.loading.set(true);
      this.error.set(null);
    } else {
      this.loadingMore.set(true);
    }

    const params: { limit: number; resource_type?: string; to?: string } = {
      limit: this.pageSize,
    };
    const type = this.typeFilter();
    if (type !== 'all') {
      params.resource_type = type;
    }
    if (!reset && this.cursorTo) {
      params.to = this.cursorTo;
    }

    this.agencyService
      .taskHistory(params)
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('AGENCY.HISTORY.ERRORS.LOAD'));
          return EMPTY;
        }),
        finalize(() => {
          if (reset) {
            this.loading.set(false);
          } else {
            this.loadingMore.set(false);
          }
        }),
      )
      .subscribe((rows) => {
        const list = rows ?? [];
        if (reset) {
          this.logs.set([...list]);
        } else {
          const seen = new Set(this.logs().map((log) => log.task_id));
          this.logs.set([...this.logs(), ...list.filter((log) => !seen.has(log.task_id))]);
        }
        this.exhausted.set(list.length < this.pageSize);
        this.cursorTo = list.length > 0 ? list[list.length - 1].created_at : null;
        this.loadBudgetCharges();
      });
  }

  private loadBudgetCharges(): void {
    const ids = Array.from(new Set(this.logs().map((l) => l.task_id).filter((id) => !!id)));
    if (ids.length === 0) {
      this.budgetCharges.set({});
      return;
    }
    this.adminService
      .getBudgetChargesByTasks(ids)
      .pipe(catchError(() => of<BudgetCharge[]>([])))
      .subscribe((items) => {
        const map: Record<string, BudgetCharge> = {};
        for (const ch of items ?? []) {
          if (!map[ch.task_id]) {
            map[ch.task_id] = ch;
          }
        }
        this.budgetCharges.set(map);
      });
  }

  protected budgetChargeOf(taskId: string): BudgetCharge | null {
    return this.budgetCharges()[taskId] ?? null;
  }

  protected budgetChargeAmount(ch: BudgetCharge): number {
    return ch.charged_usd > 0 ? ch.charged_usd : ch.estimated_usd;
  }

  protected loadMore(): void {
    if (this.loadingMore() || !this.cursorTo) {
      return;
    }
    this.load(false);
  }

  protected changeType(value: TypeFilter): void {
    if (this.typeFilter() === value) {
      return;
    }
    this.typeFilter.set(value);
    this.cursorTo = null;
    this.selectedDay.set(null);
    this.load(true);
  }

  protected toggleDayFilter(ts: number | null): void {
    this.selectedDay.set(this.selectedDay() === ts ? null : ts);
  }

  protected onSearch(value: string): void {
    this.search.set(value);
  }

  // ── Carrusel coverflow ───────────────────────────────────────────────────
  protected readonly cfIndex = signal(0);
  private lastList: readonly GenerationLog[] | null = null;

  protected readonly logKey = (log: GenerationLog): string => log.task_id;

  protected readonly positionLabel = (index: number, total: number): string =>
    this.translate.instant('SHARED.COVERFLOW.POSITION', { index, total });

  protected statusTone(status: string): string {
    if (status === 'completed' || status === 'succeeded') return 'cf-card__badge--ok';
    if (status === 'failed') return 'cf-card__badge--fail';
    return '';
  }

  /** Proyecto que identifica la generación: el asignado al recurso o el original. */
  protected projectLabel(log: GenerationLog): string {
    return log.assigned_event_name || log.event_name || '';
  }

  protected projectRef(log: GenerationLog): string {
    return log.assigned_event_id || log.event_id || '';
  }

  protected clearFilters(): void {
    this.search.set('');
    this.projectId.set(null);
    this.selectedDay.set(null);
    this.changeType('all');
  }

  // ── Vistas derivadas ─────────────────────────────────────────────────────

  protected readonly typeCounts = computed<Record<TypeFilter, number>>(() => {
    const logs = this.logs();
    return {
      all: logs.length,
      video: logs.filter((log) => this.isVideo(log)).length,
      image: logs.filter((log) => !this.isVideo(log)).length,
    };
  });

  protected readonly baseFiltered = computed(() => {
    const query = this.search().trim().toLowerCase();
    const projectId = this.projectId();
    return this.logs().filter((log) => {
      if (projectId && this.projectRef(log) !== projectId) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        (log.model_name ?? '').toLowerCase().includes(query) ||
        this.projectLabel(log).toLowerCase().includes(query) ||
        (log.piece_code ?? '').toLowerCase().includes(query) ||
        (log.piece_name ?? '').toLowerCase().includes(query) ||
        (log.task_id ?? '').toLowerCase().includes(query) ||
        (log.user_display_name ?? '').toLowerCase().includes(query)
      );
    });
  });

  protected readonly filtered = computed(() => {
    const day = this.selectedDay();
    if (day === null) {
      return this.baseFiltered();
    }
    return this.baseFiltered().filter((log) => {
      const ts = new Date(log.created_at).getTime();
      if (Number.isNaN(ts)) {
        return false;
      }
      const start = new Date(ts);
      const dayTs = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
      return dayTs === day;
    });
  });

  /** Fechas disponibles para las píldoras (sin aplicar el día elegido). */
  protected readonly dateGroups = computed<DateGroup[]>(() => {
    const groups = new Map<number, DateGroup>();
    for (const log of this.baseFiltered()) {
      const date = new Date(log.created_at);
      if (Number.isNaN(date.getTime())) {
        continue;
      }
      const ts = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
      let group = groups.get(ts);
      if (!group) {
        group = { label: this.formatDayLabel(date), ts, logs: [] };
        groups.set(ts, group);
      }
      group.logs.push(log);
    }
    return [...groups.values()].sort((a, b) => b.ts - a.ts);
  });

  protected readonly projectOptions = computed<{ label: string; value: string }[]>(() => {
    const noName = this.translate.instant('AGENCY.HISTORY.NO_NAME');
    const map = new Map<string, string>();
    for (const log of this.logs()) {
      const id = this.projectRef(log);
      if (id) {
        map.set(id, this.projectLabel(log) || noName);
      }
    }
    return [...map.entries()]
      .map(([value, label]) => ({ label, value }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });

  protected readonly totalCost = computed(() =>
    this.filtered().reduce((sum, log) => sum + (log.estimated_cost ?? 0), 0),
  );

  protected readonly totalCredits = computed(() =>
    this.filtered().reduce((sum, log) => sum + (log.cost_credits ?? 0), 0),
  );

  /** Tiempo total de generación (s) de lo filtrado: updated_at - created_at. */
  protected readonly totalTime = computed(() =>
    this.filtered().reduce((sum, log) => sum + this.elapsedOf(log), 0),
  );

  // ── Acciones ─────────────────────────────────────────────────────────────

  /** Clic en la foto/video: abre el detalle si la tarjeta ya está al frente. */
  protected openCard(log: GenerationLog, isActive: boolean): void {
    if (isActive) {
      this.open(log);
    }
  }

  protected open(log: GenerationLog): void {
    this.selected.set(log);
    this.detailVisible.set(true);
  }

  protected close(): void {
    this.detailVisible.set(false);
    this.selected.set(null);
  }

  /** Reutiliza el prompt/payload original en el Studio (mismo flujo que Proyectos). */
  protected reuse(log: GenerationLog): void {
    if (!log.request) {
      this.error.set(this.translate.instant('AGENCY.HISTORY.ERRORS.NO_PAYLOAD'));
      return;
    }
    sessionStorage.setItem('studio:reuse', log.request);
    void this.router.navigate(['/studio']);
  }

  protected download(url: string, filename?: string): void {
    void downloadRemoteFile(url, filename);
  }

  protected absoluteUrl(url: string): string {
    return this.serverUrl.transform(url);
  }

  protected rate(log: GenerationLog, kind: 'good' | 'final'): void {
    const good = kind === 'good' ? !log.rating_good : false;
    const final = kind === 'final' ? !log.rating_final : false;
    this.patchLog(log, { rating_good: good, rating_final: final });
    this.agencyService
      .updateTaskRating(log.task_id, good, final)
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('AGENCY.HISTORY.ERRORS.RATING'));
          return EMPTY;
        }),
      )
      .subscribe();
  }

  protected clearRating(log: GenerationLog): void {
    this.patchLog(log, { rating_good: false, rating_final: false });
    this.agencyService
      .updateTaskRating(log.task_id, false, false)
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('AGENCY.HISTORY.ERRORS.RATING_CLEAR'));
          return EMPTY;
        }),
      )
      .subscribe();
  }

  private patchLog(log: GenerationLog, patch: Partial<GenerationLog>): void {
    this.logs.set(
      this.logs().map((row) =>
        row.task_id === log.task_id ? ({ ...row, ...patch } as GenerationLog) : row,
      ),
    );
    const selected = this.selected();
    if (selected && selected.task_id === log.task_id) {
      this.selected.set({ ...selected, ...patch } as GenerationLog);
    }
  }

  // ── Helpers de plantilla ─────────────────────────────────────────────────

  /** Etiqueta del día con el mes en el idioma activo (reactivo al cambiar de idioma). */
  private formatDayLabel(date: Date): string {
    const lang = this.translate.currentLang() ?? 'es';
    return new Intl.DateTimeFormat(lang, {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  }

  protected isVideo(log: GenerationLog): boolean {
    return (log.resource_type ?? 'video') !== 'image';
  }

  protected outputUrl(log: GenerationLog): string {
    const outputs = log.outputs ?? [];
    const out =
      outputs.find((output) => output.type === 'video') ??
      outputs.find((output) => output.type === 'image') ??
      outputs[0];
    return out?.localUrl || out?.url || '';
  }

  /** Derivado liviano para grillas; si el back aún no lo generó, usa el original. */
  protected outputThumb(log: GenerationLog): string {
    const outputs = log.outputs ?? [];
    const out =
      outputs.find((output) => output.type === 'image') ??
      outputs.find((output) => output.type === 'video') ??
      outputs[0];
    return out?.thumbnailUrl || out?.localUrl || out?.url || '';
  }

  /** Versión intermedia para el visor; el original queda para descargar. */
  protected outputPreview(log: GenerationLog): string {
    const outputs = log.outputs ?? [];
    const out =
      outputs.find((output) => output.type === 'image') ??
      outputs.find((output) => output.type === 'video') ??
      outputs[0];
    return out?.previewUrl || out?.thumbnailUrl || out?.localUrl || out?.url || '';
  }

  protected hasOutput(log: GenerationLog): boolean {
    return !!this.outputUrl(log);
  }

  protected downloadName(log: GenerationLog, url: string): string {
    const base = decodeURIComponent(url.split('?')[0].split('/').pop() ?? '');
    if (base.includes('.')) {
      return base;
    }
    const ext = this.isVideo(log) ? 'mp4' : 'png';
    const name = log.task_id || this.translate.instant('AGENCY.HISTORY.DEFAULT_FILENAME');
    return `${name}.${ext}`;
  }

  protected downloadOutput(log: GenerationLog, url: string): void {
    void downloadRemoteFile(url, this.downloadName(log, url));
  }

  protected statusKey(status: string | null): string {
    switch (status) {
      case 'succeeded':
      case 'completed':
        return 'AGENCY.HISTORY.STATUS_COMPLETED';
      case 'failed':
        return 'AGENCY.HISTORY.STATUS_FAILED';
      case 'running':
        return 'AGENCY.HISTORY.STATUS_RUNNING';
      case 'pending':
        return 'AGENCY.HISTORY.STATUS_PENDING';
      case 'cancelled':
        return 'AGENCY.HISTORY.STATUS_CANCELLED';
      case 'canceling':
        return 'AGENCY.HISTORY.STATUS_CANCELING';
      default:
        return status ?? '—';
    }
  }

  /**
   * Por dónde salió cada generación. El listado viene de generation_logs, que
   * no guardan el despacho: se resuelve con lo que el status ya respondió
   * para ese task id (null = desconocido, p. ej. una toma de otro navegador).
   */
  protected dispatchOrigin(taskId: string | null): DispatchOrigin | null {
    return this.dispatchRegistry.origin(taskId);
  }

  protected dispatchLabel(origin: DispatchOrigin): string {
    return this.translate.instant(
      origin === 'bridge' ? 'AGENCY.HISTORY.DISPATCH_BRIDGE' : 'AGENCY.HISTORY.DISPATCH_CENTRAL',
    );
  }

  protected dispatchTitle(origin: DispatchOrigin): string {
    return this.translate.instant(
      origin === 'bridge'
        ? 'AGENCY.HISTORY.DISPATCH_BRIDGE_TITLE'
        : 'AGENCY.HISTORY.DISPATCH_CENTRAL_TITLE',
    );
  }

  protected severity(status: string | null): StatusSeverity {
    switch (status) {
      case 'succeeded':
      case 'completed':
        return 'success';
      case 'failed':
        return 'danger';
      case 'running':
        return 'info';
      case 'pending':
      case 'canceling':
        return 'warn';
      default:
        return 'secondary';
    }
  }

  protected cost(log: GenerationLog): number {
    return log.estimated_cost ?? 0;
  }

  protected duration(seconds: number | null): string {
    if (!seconds || seconds <= 0) {
      return '';
    }
    return formatDurationValue(seconds, 's');
  }

  /** Segundos que tardó la generación: updated_at - created_at (0 si falta). */
  protected elapsedOf(log: GenerationLog): number {
    const start = new Date(log.created_at).getTime();
    const end = log.updated_at ? new Date(log.updated_at).getTime() : NaN;
    if (Number.isNaN(start)) {
      return 0;
    }
    const done = Number.isNaN(end) ? start : end;
    return Math.max(0, (done - start) / 1000);
  }

  /** Tiempo de generación formateado (— si aún no terminó). */
  protected elapsedLabel(log: GenerationLog): string {
    const secs = this.elapsedOf(log);
    if (secs <= 0) {
      return '—';
    }
    return formatDurationValue(secs, 's');
  }

  protected promptOf(log: GenerationLog): string {
    if (!log.request) {
      return '';
    }
    try {
      const request = JSON.parse(log.request) as GenerateRequest;
      const text = (request.content ?? []).find((part) => part.type === 'text');
      return text?.text ?? '';
    } catch {
      return '';
    }
  }

  /**
   * Título de la tarjeta. El nombre del modelo (`openrouter/google/gemini-…`)
   * no describe nada de lo que se generó: se usa el prompt, que es lo que la
   * persona recuerda haber pedido.
   */
  protected cardTitle(log: GenerationLog): string {
    const prompt = this.promptOf(log).trim();
    if (prompt) {
      return prompt.length > 90 ? `${prompt.slice(0, 90).trimEnd()}…` : prompt;
    }
    const human = humanFileName(log.model_name);
    return human || this.translate.instant('AGENCY.HISTORY.MODEL_UNKNOWN');
  }
}

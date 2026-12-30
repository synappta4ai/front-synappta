import { CurrencyPipe, DatePipe } from '@angular/common';
import { formatDurationValue } from '@pipes/format-duration.pipe';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, EMPTY, finalize, forkJoin, of } from 'rxjs';

import { Button } from 'primeng/button';
import { Card } from 'primeng/card';
import { Checkbox } from 'primeng/checkbox';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { InputNumber } from 'primeng/inputnumber';
import { Textarea } from 'primeng/textarea';
import { Tag } from 'primeng/tag';
import { Message } from 'primeng/message';
import { Tabs, Tab, TabList, TabPanel, TabPanels } from 'primeng/tabs';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { ConfirmationService } from 'primeng/api';
import { Tooltip } from 'primeng/tooltip';

import { EventsService } from '@modules/events/services/events.service';
import { Event, NewProjectBudgetDraft } from '@modules/events/interfaces';
import { AdminService } from '@modules/admin/services/admin.service';
import type { Budget, BudgetCharge } from '@modules/admin/interfaces';
import { ActiveProjectStore } from '@modules/projects/services';
import { AgencyService } from '@modules/agency/services';
import type { GenerationLog } from '@modules/agency/interfaces';
import { LibraryService } from '@modules/library/services';
import { ASSET_SECTIONS, assetMatchesSection } from '@modules/library/interfaces';
import type { AssetSectionKey, FileAsset } from '@modules/library/interfaces';

/** Filtro de recursos del proyecto: todas las secciones, una, u "Otros". */
type ResourceFilter = 'all' | AssetSectionKey | 'other';
import { ServerUrlPipe } from '@core/pipes/server-url.pipe';
import { AssetPickerDialogComponent, PageContainerComponent } from '@shared/components/index';
import { GuideOverlay } from '@shared/components/guide/guide-overlay.component';
import { tourSteps } from '@shared/components/guide/guide-tours';
import { UiIcon } from '@shared/components/ui-icon/ui-icon.component';

interface ProjectBudgetForm {
  amount_usd: number;
  transferable: boolean;
  overspend_enabled: boolean;
  overspend_cap_pct: number;
  expires_at: string;
  applies_to_video: boolean;
  applies_to_image: boolean;
}

const SECTION_LABEL_KEYS: Record<AssetSectionKey, string> = {
  character: 'PROJECTS.FILTERS.CHARACTER',
  location: 'PROJECTS.FILTERS.LOCATION',
  props: 'PROJECTS.FILTERS.PROPS',
};

@Component({
  selector: 'app-projects',
  imports: [
    FormsModule,
    GuideOverlay,
    CurrencyPipe,
    DatePipe,
    TranslatePipe,
    PageContainerComponent,
    Button,
    Card,
    Checkbox,
    Dialog,
    InputText,
    InputNumber,
    Textarea,
    Tag,
    Message,
    Tabs,
    Tab,
    TabList,
    TabPanel,
    TabPanels,
    ConfirmDialog,
    AssetPickerDialogComponent,
    ServerUrlPipe,
    Tooltip,
    UiIcon,
  ],
  providers: [ConfirmationService],
  templateUrl: './projects.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsComponent {
  // ─── Guía contextual ──────────────────────────────────────────
  protected readonly guideScope = 'projects.v1';
  protected readonly guideSteps = tourSteps(this.guideScope, [
    {
      id: 'new',
      target: '[data-guide="proj-new"]',
      placement: 'bottom' as const,
    },
    {
      id: 'list',
      target: '[data-guide="proj-list"]',
      placement: 'right' as const,
      done: () => !!this.selectedProject(),
    },
    {
      id: 'detail',
      target: '[data-guide="proj-detail"]',
      placement: 'top' as const,
    },
  ]);

  private readonly eventsService = inject(EventsService);
  private readonly adminService = inject(AdminService);
  protected readonly activeProject = inject(ActiveProjectStore);
  private readonly agencyService = inject(AgencyService);
  private readonly libraryService = inject(LibraryService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  // ─── State ──────────────────────────────────────────────────────
  protected readonly projects = signal<readonly Event[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal(false);
  protected readonly showInactive = signal(false);

  // Selected project detail
  protected readonly selectedProject = signal<Event | null>(null);
  /** Generaciones (videos/imágenes) hechas en el proyecto. */
  protected readonly generations = signal<readonly GenerationLog[]>([]);
  /** Presupuesto aplicado por tarea de generación (task_id -> cargo). */
  protected readonly budgetCharges = signal<Record<string, BudgetCharge>>({});
  /** Recursos de la biblioteca asignados al proyecto. */
  protected readonly projectFiles = signal<readonly FileAsset[]>([]);
  protected readonly loadingDetail = signal(false);
  /** Presupuestos creados por el usuario actual (puede editar su vencimiento). */
  protected readonly myBudgets = signal<Budget[]>([]);
  protected readonly expiryDialogVisible = signal(false);
  protected readonly expiryBudget = signal<Budget | null>(null);
  protected readonly expiryDate = signal('');
  protected readonly expirySaving = signal(false);
  /** Diálogo de asignación de recursos de la biblioteca. */
  protected readonly assignDialogVisible = signal(false);
  protected readonly assigning = signal(false);
  /** Thumbs que fallaron al cargar (se muestra un placeholder). */
  private readonly brokenThumbs = signal<Set<string>>(new Set());

  // New entity dialogs
  protected readonly projectDialogVisible = signal(false);
  protected readonly saving = signal(false);

  protected readonly newProject = signal({ name: '', description: '', venue: '' });

  // Presupuesto del proyecto: elegir uno activo sin dueño o crearlo en una modal.
  protected readonly availableBudgets = signal<readonly Budget[]>([]);
  protected readonly selectedBudgetId = signal<string | null>(null);
  protected readonly newBudgetDraft = signal<NewProjectBudgetDraft | null>(null);
  protected readonly budgetDialogVisible = signal(false);
  protected readonly budgetForm = signal<ProjectBudgetForm>({
    amount_usd: 100,
    transferable: true,
    overspend_enabled: false,
    overspend_cap_pct: 0,
    expires_at: '',
    applies_to_video: true,
    applies_to_image: true,
  });

  constructor() {
    // Deep-link: /projects?project=<id> opens the detail panel directly.
    const projectId = this.route.snapshot.queryParamMap.get('project');
    this.loadProjects(projectId);
  }

  // ─── Projects ───────────────────────────────────────────────────
  protected loadProjects(selectId?: string | null): void {
    this.loading.set(true);
    this.error.set(null);
    this.eventsService
      .listEvents(this.showInactive())
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('PROJECTS.ERRORS.LOAD'));
          return EMPTY;
        }),
        finalize(() => this.loading.set(false)),
      )
      .subscribe((projects) => {
        this.projects.set(projects);
        if (selectId) {
          const target = projects.find((p) => p.id === selectId);
          if (target) {
            void this.selectProject(target);
          }
        }
      });
  }

  protected toggleShowInactive(): void {
    this.showInactive.update((value) => !value);
    this.loadProjects();
  }

  protected openProjectDialog(): void {
    this.newProject.set({ name: '', description: '', venue: '' });
    this.selectedBudgetId.set(null);
    this.newBudgetDraft.set(null);
    this.projectDialogVisible.set(true);
    this.adminService.listAvailableBudgets().subscribe({
      next: (items) => this.availableBudgets.set(items),
      error: () => this.availableBudgets.set([]),
    });
  }

  protected patchBudgetForm(patch: Partial<ProjectBudgetForm>): void {
    this.budgetForm.update((f) => ({ ...f, ...patch }));
  }

  protected openBudgetDialog(): void {
    this.budgetForm.set({
      amount_usd: 100,
      transferable: true,
      overspend_enabled: false,
      overspend_cap_pct: 0,
      expires_at: '',
      applies_to_video: true,
      applies_to_image: true,
    });
    this.budgetDialogVisible.set(true);
  }

  protected confirmNewBudget(): void {
    const f = this.budgetForm();
    if (f.amount_usd <= 0 || (!f.applies_to_video && !f.applies_to_image)) {
      return;
    }
    this.newBudgetDraft.set({
      amount_usd: f.amount_usd,
      transferable: f.transferable,
      overspend_enabled: f.overspend_enabled,
      overspend_cap_pct: f.overspend_cap_pct,
      expires_at: f.expires_at ? new Date(f.expires_at + 'T23:59:59').toISOString() : null,
      applies_to_video: f.applies_to_video,
      applies_to_image: f.applies_to_image,
    });
    this.selectedBudgetId.set(null);
    this.budgetDialogVisible.set(false);
  }

  protected saveProject(): void {
    const data = this.newProject();
    if (!data.name.trim()) {
      return;
    }
    this.saving.set(true);
    this.eventsService
      .createEvent({
        name: data.name.trim(),
        description: data.description.trim() || undefined,
        venue: data.venue.trim() || undefined,
        budget_id: this.selectedBudgetId() ?? undefined,
        new_budget: this.newBudgetDraft() ?? undefined,
      })
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('PROJECTS.ERRORS.CREATE'));
          return EMPTY;
        }),
        finalize(() => this.saving.set(false)),
      )
      .subscribe((project) => {
        this.projectDialogVisible.set(false);
        this.flashSaved();
        this.activeProject.refresh();
        this.loadProjects(project.id);
      });
  }

  protected confirmDeleteProject(project: Event): void {
    this.confirmationService.confirm({
      message: this.translate.instant('PROJECTS.CONFIRM_DELETE_MESSAGE', { name: project.name }),
      header: this.translate.instant('PROJECTS.CONFIRM_DELETE_TITLE'),
      icon: 'md md-warning',
      acceptButtonProps: {
        label: this.translate.instant('PROJECTS.CONFIRM_DELETE_ACCEPT'),
        severity: 'danger',
      },
      rejectButtonProps: {
        label: this.translate.instant('PROJECTS.CONFIRM_DELETE_REJECT'),
        severity: 'secondary',
      },
      accept: () => {
        this.eventsService
          .deleteEvent(project.id)
          .pipe(
            catchError(() => {
              this.error.set(this.translate.instant('PROJECTS.ERRORS.DELETE'));
              return EMPTY;
            }),
          )
          .subscribe(() => {
            if (this.selectedProject()?.id === project.id) {
              this.selectedProject.set(null);
              this.generations.set([]);
              this.budgetCharges.set({});
              this.projectFiles.set([]);
            }
            if (this.activeProject.projectId() === project.id) {
              this.activeProject.clear();
            }
            this.activeProject.refresh();
            this.loadProjects();
          });
      },
    });
  }

  // ─── Detail: programs + pieces ─────────────────────────────────
  protected isActiveProject(project: Event): boolean {
    return this.activeProject.projectId() === project.id;
  }

  protected setActiveProject(project: Event, active: boolean): void {
    if (active) {
      this.activeProject.select(project);
    } else if (this.isActiveProject(project)) {
      this.activeProject.clear();
    }
  }

  protected selectProject(project: Event): void {
    this.selectedProject.set(project);
    this.resourceFilter.set('all');
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { project: project.id },
      queryParamsHandling: 'merge',
    });
    this.loadDetail(project.id);
  }

  protected closeDetail(): void {
    this.selectedProject.set(null);
    this.generations.set([]);
    this.budgetCharges.set({});
    this.projectFiles.set([]);
    this.router.navigate([], { relativeTo: this.route, queryParams: { project: null } });
  }

  /** Carga las generaciones hechas en el proyecto y sus recursos asignados. */
  private loadDetail(projectId: string): void {
    this.loadingDetail.set(true);
    forkJoin({
      logs: this.agencyService
        .taskHistory({ event_id: projectId, limit: 200 })
        .pipe(catchError(() => of<GenerationLog[]>([]))),
      files: this.libraryService
        .listFilesByEvent(projectId)
        .pipe(catchError(() => of<FileAsset[]>([]))),
    })
      .pipe(finalize(() => this.loadingDetail.set(false)))
      .subscribe(({ logs, files }) => {
        this.adminService
          .listMyBudgets()
          .pipe(catchError(() => of<Budget[]>([])))
          .subscribe((mine) => this.myBudgets.set(mine ?? []));
        const list = logs ?? [];
        this.generations.set(list);
        this.projectFiles.set(files ?? []);
        this.budgetCharges.set({});
        const taskIds = Array.from(new Set(list.map((l) => l.task_id).filter((id) => !!id)));
        if (taskIds.length > 0) {
          this.adminService
            .getBudgetChargesByTasks(taskIds)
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
      });
  }

  /** Presupuestos creados por el usuario actual para un proyecto. */
  protected creatorBudgetsFor(projectId: string): Budget[] {
    return this.myBudgets().filter((b) => b.owner_type === 'project' && b.owner_id === projectId);
  }

  protected openExpiry(b: Budget): void {
    this.expiryBudget.set(b);
    this.expiryDate.set(b.expires_at ? b.expires_at.slice(0, 10) : '');
    this.expiryDialogVisible.set(true);
  }

  /** El creador no admin solo envía fecha de vencimiento o su eliminación. */
  protected saveExpiry(clear = false): void {
    const b = this.expiryBudget();
    if (!b) {
      return;
    }
    const date = this.expiryDate();
    const payload = clear || !date
      ? { clear_expiry: true, reason: 'cambio de vencimiento' }
      : { expires_at: new Date(date + 'T23:59:59').toISOString(), reason: 'cambio de vencimiento' };
    this.expirySaving.set(true);
    this.adminService
      .updateBudget(b.id, payload)
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('PROJECTS.ERRORS.EXPIRY'));
          return EMPTY;
        }),
        finalize(() => this.expirySaving.set(false)),
      )
      .subscribe((updated) => {
        this.myBudgets.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.expiryDialogVisible.set(false);
        this.flashSaved();
      });
  }

  /** Cargo de presupuesto aplicado a una tarea de generación. */
  protected budgetChargeOf(taskId: string): BudgetCharge | null {
    return this.budgetCharges()[taskId] ?? null;
  }

  /** Monto descontado de una generación (cobrado o estimado si sigue reservada). */
  protected budgetChargeAmount(ch: BudgetCharge): number {
    return ch.charged_usd > 0 ? ch.charged_usd : ch.estimated_usd;
  }

  /** Costo total (USD) de las generaciones del proyecto abierto. */
  protected readonly projectCost = computed(() =>
    this.generations().reduce((sum, log) => sum + (log.estimated_cost ?? 0), 0),
  );

  /** Tiempo total de generación (s) del proyecto abierto. */
  protected readonly projectTime = computed(() =>
    this.generations().reduce((sum, log) => sum + this.elapsedOf(log), 0),
  );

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

  protected elapsedLabel(log: GenerationLog): string {
    const secs = this.elapsedOf(log);
    return secs > 0 ? formatDurationValue(secs, 's') : '—';
  }

  protected projectTimeLabel(): string {
    const secs = this.projectTime();
    return secs > 0 ? formatDurationValue(secs, 's') : '—';
  }

  /** Salida principal del log (video o imagen). */
  protected logOutput(log: GenerationLog): string {
    return log.outputs?.[0]?.localUrl || log.outputs?.[0]?.url || '';
  }

  protected isVideoLog(log: GenerationLog): boolean {
    return (log.resource_type ?? 'video') !== 'image';
  }

  /** Filtro de recursos activo (chips con contadores, como la galería). */
  protected readonly resourceFilter = signal<ResourceFilter>('all');

  /** Opciones del filtro (iconos verificados en el subset local .md-*). */
  protected readonly resourceFilterOptions: {
    value: ResourceFilter;
    labelKey: string;
    icon: string;
  }[] = [
    { value: 'all', labelKey: 'PROJECTS.FILTERS.ALL', icon: 'md md-grid_view' },
    { value: 'character', labelKey: 'PROJECTS.FILTERS.CHARACTER', icon: 'md md-person' },
    { value: 'location', labelKey: 'PROJECTS.FILTERS.LOCATION', icon: 'md md-place' },
    { value: 'props', labelKey: 'PROJECTS.FILTERS.PROPS', icon: 'md md-inventory_2' },
    { value: 'other', labelKey: 'PROJECTS.FILTERS.OTHER', icon: 'md md-image' },
  ];

  /** Cantidad de recursos por sección, para los contadores de los chips. */
  protected readonly resourceCounts = computed<Record<string, number>>(() => {
    const list = this.projectFiles();
    const counts: Record<string, number> = { all: list.length, other: 0 };
    for (const s of ASSET_SECTIONS) {
      counts[s.key] = 0;
    }
    for (const f of list) {
      const section = ASSET_SECTIONS.find((s) => assetMatchesSection(f, s.key));
      if (section) {
        counts[section.key] += 1;
      } else {
        counts['other'] += 1;
      }
    }
    return counts;
  });

  /** Recursos agrupados por sección, igual que la galería de la biblioteca
      (Personaje / Ubicación / Props + Otros), respetando el filtro activo. */
  protected readonly fileGroups = computed<{ labelKey: string; files: FileAsset[] }[]>(() => {
    const list = this.projectFiles();
    const filter = this.resourceFilter();
    const groups: { key: ResourceFilter; labelKey: string; files: FileAsset[] }[] = [
      ...ASSET_SECTIONS.map((s) => ({
        key: s.key as ResourceFilter,
        labelKey: SECTION_LABEL_KEYS[s.key],
        files: list.filter((f) => assetMatchesSection(f, s.key)),
      })),
      {
        key: 'other',
        labelKey: 'PROJECTS.SECTIONS.OTHER',
        files: list.filter((f) => !ASSET_SECTIONS.some((s) => assetMatchesSection(f, s.key))),
      },
    ];
    return (filter === 'all' ? groups : groups.filter((g) => g.key === filter)).filter(
      (g) => g.files.length > 0,
    );
  });

  protected openAssignDialog(): void {
    this.assignDialogVisible.set(true);
  }

  /** Confirma la asignación de recursos elegidos en el picker. */
  protected onAssignConfirmed(assets: FileAsset[]): void {
    const projectId = this.selectedProject()?.id;
    if (!projectId || !assets.length) {
      return;
    }
    this.assigning.set(true);
    forkJoin(
      assets.map((a) =>
        this.libraryService.linkFileEvent(a.id, projectId).pipe(
          catchError(() => {
            this.error.set(this.translate.instant('PROJECTS.ERRORS.ASSIGN', { name: a.filename }));
            return of(null);
          }),
        ),
      ),
    )
      .pipe(finalize(() => this.assigning.set(false)))
      .subscribe(() => {
        this.flashSaved();
        this.loadDetail(projectId);
      });
  }

  /** Quita un recurso del proyecto (queda en la biblioteca). */
  protected unassignFile(file: FileAsset): void {
    const projectId = this.selectedProject()?.id;
    if (!projectId) {
      return;
    }
    this.libraryService
      .unlinkFileEvent(file.id, projectId)
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('PROJECTS.ERRORS.UNASSIGN'));
          return EMPTY;
        }),
      )
      .subscribe(() => this.loadDetail(projectId));
  }

  protected thumbBroken(id: string): boolean {
    return this.brokenThumbs().has(id);
  }

  protected markThumbBroken(id: string): void {
    this.brokenThumbs.update((set) => new Set(set).add(id));
  }


  /** Alterna la calificación de una generación (una o ninguna, como el
      studio): parche optimista + persistencia en el backend. */
  protected rateLog(log: GenerationLog, kind: 'good' | 'final'): void {
    const good = kind === 'good' ? !log.rating_good : false;
    const final = kind === 'final' ? !log.rating_final : false;
    this.patchLog(log, { rating_good: good, rating_final: final });
    this.agencyService
      .updateTaskRating(log.task_id, good, final)
      .pipe(
        catchError(() => {
          this.patchLog(log, { rating_good: log.rating_good, rating_final: log.rating_final });
          this.error.set(this.translate.instant('PROJECTS.ERRORS.RATING'));
          return EMPTY;
        }),
      )
      .subscribe();
  }

  /** Limpia la calificación de una generación. */
  protected clearLogRating(log: GenerationLog): void {
    this.patchLog(log, { rating_good: false, rating_final: false });
    this.agencyService
      .updateTaskRating(log.task_id, false, false)
      .pipe(
        catchError(() => {
          this.patchLog(log, { rating_good: log.rating_good, rating_final: log.rating_final });
          this.error.set(this.translate.instant('PROJECTS.ERRORS.RATING'));
          return EMPTY;
        }),
      )
      .subscribe();
  }

  private patchLog(log: GenerationLog, patch: Partial<GenerationLog>): void {
    this.generations.update((list) =>
      list.map((l) => (l.task_id === log.task_id ? { ...l, ...patch } : l)),
    );
  }

  /** Reusar desde /projects: manda el request al studio vía sessionStorage
      y navega; el studio lo aplica apenas carga el catálogo de modelos. */
  protected reuseLog(log: GenerationLog): void {
    if (log.request) {
      sessionStorage.setItem('studio:reuse', log.request);
    }
    this.router.navigate(['/studio']);
  }

  private flashSaved(): void {
    this.saved.set(true);
    setTimeout(() => this.saved.set(false), 2500);
  }
}

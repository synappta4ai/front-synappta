import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, EMPTY, finalize } from 'rxjs';

import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Dialog } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from 'primeng/tabs';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';

import { AdminService } from '../../services/admin.service';
import type { Budget, BudgetAlertRule, BudgetCharge, BudgetMovement } from '../../interfaces';
import type { NotificationChannel } from '../../interfaces';

interface BudgetForm {
  owner_type: '' | 'project' | 'user';
  owner_id: string;
  amount_usd: number;
  transferable: boolean;
  overspend_enabled: boolean;
  overspend_cap_pct: number;
  expires_at: string;
  applies_to_video: boolean;
  applies_to_image: boolean;
  active: boolean;
  reason: string;
}

const EMPTY_FORM: BudgetForm = {
  owner_type: '',
  owner_id: '',
  amount_usd: 100,
  transferable: true,
  overspend_enabled: false,
  overspend_cap_pct: 0,
  expires_at: '',
  applies_to_video: true,
  applies_to_image: true,
  active: true,
  reason: '',
};

@Component({
  selector: 'app-admin-budgets',
  imports: [
    FormsModule,
    CurrencyPipe,
    DatePipe,
    TranslatePipe,
    Button,
    Checkbox,
    Dialog,
    InputNumber,
    InputText,
    Message,
    Select,
    TableModule,
    Tab,
    TabList,
    TabPanel,
    TabPanels,
    Tabs,
    Tag,
    Tooltip,
  ],
  templateUrl: './admin-budgets.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminBudgetsComponent {
  private readonly adminService = inject(AdminService);
  private readonly translate = inject(TranslateService);

  protected readonly budgets = signal<Budget[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal(false);

  protected readonly formVisible = signal(false);
  protected readonly editingId = signal<string | null>(null);
  /** En edición, el dueño solo se puede asignar si el presupuesto aún no tiene dueño. */
  protected readonly ownerLocked = signal(false);
  protected readonly form = signal<BudgetForm>({ ...EMPTY_FORM });

  protected readonly actionVisible = signal(false);
  protected readonly actionKind = signal<'allocate' | 'transfer' | 'adjust' | null>(null);
  protected readonly actionBudget = signal<Budget | null>(null);
  protected readonly actionAmount = signal(0);
  protected readonly actionReason = signal('');
  protected readonly actionTargetId = signal<string | null>(null);

  protected readonly historyVisible = signal(false);
  protected readonly historyBudget = signal<Budget | null>(null);
  protected readonly movements = signal<BudgetMovement[]>([]);
  protected readonly charges = signal<BudgetCharge[]>([]);
  protected readonly alertRules = signal<BudgetAlertRule[]>([]);
  protected readonly newThreshold = signal(80);
  protected readonly newChannel = signal('');
  protected readonly channels = signal<NotificationChannel[]>([]);

  readonly ownerTypeOptions = [
    { label: 'Sin dueño', value: '' },
    { label: 'Proyecto', value: 'project' },
    { label: 'Usuario', value: 'user' },
  ];

  constructor() {
    this.load();
    this.adminService.listNotificationChannels().subscribe({
      next: (items) => this.channels.set(items ?? []),
      error: () => this.channels.set([]),
    });
  }

  protected channelOptions(): { label: string; value: string }[] {
    return [
      { label: this.translate.instant('ADMIN.BUDGETS.ALL_CHANNELS'), value: '' },
      ...this.channels().map((c) => ({ label: c.name || c.service, value: c.name })),
    ];
  }

  protected load(): void {
    this.loading.set(true);
    this.adminService
      .listBudgets()
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('ADMIN.BUDGETS.LOAD_ERROR'));
          return EMPTY;
        }),
        finalize(() => this.loading.set(false)),
      )
      .subscribe((items) => this.budgets.set(items));
  }

  protected patchForm(patch: Partial<BudgetForm>): void {
    this.form.update((f) => ({ ...f, ...patch }));
  }

  protected openCreate(): void {
    this.editingId.set(null);
    this.ownerLocked.set(false);
    this.form.set({ ...EMPTY_FORM });
    this.formVisible.set(true);
  }

  protected openEdit(b: Budget): void {
    this.editingId.set(b.id);
    this.ownerLocked.set(!!b.owner_type);
    this.form.set({
      owner_type: b.owner_type,
      owner_id: b.owner_id,
      amount_usd: b.amount_usd,
      transferable: b.transferable,
      overspend_enabled: b.overspend_enabled,
      overspend_cap_pct: b.overspend_cap_pct,
      expires_at: b.expires_at ? b.expires_at.slice(0, 10) : '',
      applies_to_video: b.applies_to_video,
      applies_to_image: b.applies_to_image,
      active: b.active,
      reason: '',
    });
    this.formVisible.set(true);
  }

  protected openClone(b: Budget): void {
    this.editingId.set(null);
    this.ownerLocked.set(false);
    this.form.set({
      // El clon nace sin dueño para no duplicar el presupuesto activo del original.
      owner_type: '',
      owner_id: '',
      amount_usd: b.amount_usd,
      transferable: b.transferable,
      overspend_enabled: b.overspend_enabled,
      overspend_cap_pct: b.overspend_cap_pct,
      expires_at: b.expires_at ? b.expires_at.slice(0, 10) : '',
      applies_to_video: b.applies_to_video,
      applies_to_image: b.applies_to_image,
      active: true,
      reason: '',
    });
    this.formVisible.set(true);
  }

  protected save(): void {
    const f = this.form();
    if (
      f.amount_usd <= 0 ||
      (!f.applies_to_video && !f.applies_to_image) ||
      (f.owner_type !== '' && !f.owner_id.trim())
    ) {
      this.error.set(this.translate.instant('ADMIN.BUDGETS.FORM_INVALID'));
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const expiresAt = f.expires_at ? new Date(f.expires_at + 'T23:59:59').toISOString() : null;
    const id = this.editingId();
    const req$ = id
      ? this.adminService.updateBudget(id, {
          ...(!this.ownerLocked() && f.owner_type
            ? { owner_type: f.owner_type as 'project' | 'user', owner_id: f.owner_id.trim() }
            : {}),
          amount_usd: f.amount_usd,
          transferable: f.transferable,
          overspend_enabled: f.overspend_enabled,
          overspend_cap_pct: f.overspend_cap_pct,
          expires_at: expiresAt,
          clear_expiry: !expiresAt,
          applies_to_video: f.applies_to_video,
          applies_to_image: f.applies_to_image,
          active: f.active,
          reason: f.reason || 'edición admin',
        })
      : this.adminService.createBudget({
          owner_type: f.owner_type,
          owner_id: f.owner_type ? f.owner_id.trim() : undefined,
          amount_usd: f.amount_usd,
          transferable: f.transferable,
          overspend_enabled: f.overspend_enabled,
          overspend_cap_pct: f.overspend_cap_pct,
          expires_at: expiresAt,
          applies_to_video: f.applies_to_video,
          applies_to_image: f.applies_to_image,
        });
    req$
      .pipe(
        catchError((err: { error?: { message?: string } }) => {
          this.error.set(err?.error?.message ?? this.translate.instant('ADMIN.BUDGETS.SAVE_ERROR'));
          return EMPTY;
        }),
        finalize(() => this.saving.set(false)),
      )
      .subscribe(() => {
        this.formVisible.set(false);
        this.flashSaved();
        this.load();
      });
  }

  protected toggleActive(b: Budget): void {
    this.adminService
      .updateBudget(b.id, { active: !b.active, reason: b.active ? 'desactivación' : 'reactivación' })
      .pipe(
        catchError(() => {
          this.error.set(this.translate.instant('ADMIN.BUDGETS.SAVE_ERROR'));
          return EMPTY;
        }),
      )
      .subscribe(() => this.load());
  }

  protected openAction(kind: 'allocate' | 'transfer' | 'adjust', b: Budget): void {
    this.actionKind.set(kind);
    this.actionBudget.set(b);
    this.actionAmount.set(0);
    this.actionReason.set('');
    this.actionTargetId.set(null);
    this.actionVisible.set(true);
  }

  protected runAction(): void {
    const b = this.actionBudget();
    const kind = this.actionKind();
    if (!b || !kind) {
      return;
    }
    if (kind === 'transfer' && !this.actionTargetId()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const amount = kind === 'adjust' ? this.actionAmount() : Math.abs(this.actionAmount());
    let obs$: import('rxjs').Observable<unknown>;
    if (kind === 'allocate') {
      obs$ = this.adminService.allocateBudget(b.id, amount, this.actionReason());
    } else if (kind === 'transfer') {
      obs$ = this.adminService.transferBudget(
        b.id,
        this.actionTargetId() ?? '',
        amount,
        this.actionReason(),
      );
    } else {
      obs$ = this.adminService.adjustBudget(b.id, this.actionAmount(), this.actionReason());
    }
    obs$
      .pipe(
        catchError((err: { error?: { message?: string } }) => {
          this.error.set(err?.error?.message ?? this.translate.instant('ADMIN.BUDGETS.SAVE_ERROR'));
          return EMPTY;
        }),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({ next: () => {
        this.actionVisible.set(false);
        this.flashSaved();
        this.load();
      } });
  }

  protected openHistory(b: Budget): void {
    this.historyBudget.set(b);
    this.movements.set([]);
    this.charges.set([]);
    this.alertRules.set([]);
    this.historyVisible.set(true);
    this.loadHistory(b.id);
  }

  private loadHistory(id: string): void {
    this.adminService.getBudgetMovements(id).subscribe((res) => {
      this.movements.set(res.movements ?? []);
      const b = res.budget;
      this.historyBudget.set(b);
      const idx = this.budgets().findIndex((x) => x.id === id);
      if (idx >= 0) {
        this.budgets.update((list) => list.map((x) => (x.id === id ? b : x)));
      }
    });
    this.adminService.getBudgetCharges(id).subscribe({
      next: (items) => this.charges.set(items ?? []),
      error: () => this.charges.set([]),
    });
    this.adminService.listBudgetAlertRules(id).subscribe((rules) => this.alertRules.set(rules));
  }

  protected addAlertRule(): void {
    const b = this.historyBudget();
    if (!b) {
      return;
    }
    this.adminService.createBudgetAlertRule(b.id, this.newThreshold(), this.newChannel()).subscribe(() => {
      this.adminService.listBudgetAlertRules(b.id).subscribe((r) => this.alertRules.set(r));
    });
  }

  protected removeAlertRule(rule: BudgetAlertRule): void {
    const b = this.historyBudget();
    if (!b) {
      return;
    }
    this.adminService.deleteBudgetAlertRule(b.id, rule.id).subscribe(() => {
      this.alertRules.update((list) => list.filter((r) => r.id !== rule.id));
    });
  }

  protected transferTargets(b: Budget | null): Budget[] {
    if (!b) {
      return [];
    }
    return this.budgets().filter((x) => x.id !== b.id && x.transferable);
  }

  protected kindLabel(key: string): string {
    return `ADMIN.BUDGETS.KINDS.${key.toUpperCase()}`;
  }

  private flashSaved(): void {
    this.saved.set(true);
    setTimeout(() => this.saved.set(false), 2500);
  }
}

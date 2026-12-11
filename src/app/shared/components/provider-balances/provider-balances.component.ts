import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { Popover } from 'primeng/popover';

import type { BalanceProvider, ProviderBalance } from '@interfaces/provider-balance.interface';
import { ProviderBalanceService } from '@services/provider-balance.service';

const PROVIDERS: readonly BalanceProvider[] = ['openrouter', 'higgsfield'];

/**
 * Indicador permanente de saldo de los proveedores de modelos. Muestra un
 * badge por proveedor; al hacer clic abre un popover con el saldo disponible.
 */
@Component({
  selector: 'app-provider-balances',
  imports: [TranslatePipe, Popover],
  templateUrl: './provider-balances.component.html',
  styleUrl: './provider-balances.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderBalancesComponent implements OnInit {
  private readonly service = inject(ProviderBalanceService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly popover = viewChild<Popover>('balancesPopover');

  protected readonly providers = PROVIDERS;
  protected readonly balances = signal<readonly ProviderBalance[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly selected = signal<ProviderBalance | null>(null);

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    this.refresh();
  }

  protected refresh(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .balances()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (providers) => {
          this.balances.set(providers);
          const current = this.selected();
          if (current) {
            this.selected.set(
              providers.find((item) => item.provider === current.provider) ?? current,
            );
          }
        },
        error: () => this.failed.set(true),
      });
  }

  protected open(provider: BalanceProvider, event: Event): void {
    const current = this.balanceFor(provider);
    this.selected.set(current ?? { provider, status: 'error' });
    this.refresh();
    this.popover()?.toggle(event);
  }

  protected balanceFor(provider: BalanceProvider): ProviderBalance | undefined {
    return this.balances().find((item) => item.provider === provider);
  }

  protected dotClass(provider: BalanceProvider): string {
    if (this.loading() && !this.balanceFor(provider)) {
      return 'provider-dot provider-dot--loading';
    }
    const balance = this.balanceFor(provider);
    if (!balance || balance.status !== 'ok' || balance.balance === undefined) {
      return 'provider-dot provider-dot--unknown';
    }
    return balance.balance > 0 ? 'provider-dot provider-dot--ok' : 'provider-dot provider-dot--bad';
  }

  protected providerLabel(provider: string): string {
    this.translate.currentLang();
    return this.translate.instant(
      provider === 'openrouter' ? 'BALANCES.OPENROUTER' : 'BALANCES.HIGGSFIELD',
    );
  }

  protected money(value: number | undefined | null): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return '\u2014';
    }
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(value);
  }

  protected isNegative(value: number | undefined): boolean {
    return typeof value === 'number' && value <= 0;
  }

  protected note(record: ProviderBalance): string {
    if (this.failed()) {
      return this.translate.instant('BALANCES.ERROR');
    }
    return record.reason ?? this.translate.instant('BALANCES.ERROR');
  }
}

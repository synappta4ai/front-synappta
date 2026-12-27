import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Bloque de estado para superficies asíncronas (DESIGN.md §3.5).
 *
 * Los cuatro estados de un panel se resuelven con un solo componente para que
 * el vacío, la espera y el fallo se lean igual en toda la app:
 *
 * - `loading` → esqueleto con la forma del contenido, sin texto que salte.
 * - `empty`   → qué es este lugar y cuál es la acción primaria.
 * - `error`   → frase humana + reintento + detalle técnico plegado.
 *
 * ```html
 * <app-ui-state
 *   kind="error"
 *   [title]="'…' | translate"
 *   [message]="'…' | translate"
 *   [actionLabel]="'…' | translate"
 *   (action)="reload()"
 * />
 * ```
 */
@Component({
  selector: 'app-ui-state',
  imports: [TranslatePipe],
  templateUrl: './ui-state.component.html',
  styleUrl: './ui-state.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiStateComponent {
  readonly kind = input<'loading' | 'empty' | 'error'>('empty');
  /** Título corto. Sin valor, se usa el genérico del estado. */
  readonly title = input<string>('');
  /** Una frase: qué pasó o qué se puede hacer. */
  readonly message = input<string>('');
  /** Botón de acción (Reintentar, Elegir modelo…). Sin texto, no hay botón. */
  readonly actionLabel = input<string | null>(null);
  /** Detalle técnico (status HTTP, endpoint). Se muestra plegado. */
  readonly detail = input<string | null>(null);

  readonly action = output<void>();

  protected readonly opened = signal(false);
  protected readonly hasDetail = computed(() => !!this.detail()?.trim());

  protected readonly icon = computed(() => {
    switch (this.kind()) {
      case 'error':
        return 'md-block';
      case 'loading':
        return 'md-refresh';
      default:
        return 'md-search';
    }
  });

  protected readonly defaultTitle = computed(() => {
    switch (this.kind()) {
      case 'error':
        return 'SHARED.UI_STATE.ERROR_TITLE';
      case 'loading':
        return 'SHARED.UI_STATE.LOADING';
      default:
        return 'SHARED.UI_STATE.EMPTY_TITLE';
    }
  });

  protected toggleDetail(): void {
    this.opened.update((v) => !v);
  }
}

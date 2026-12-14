import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/**
 * Panel de parámetros que se puede contraer a una sola fila, como una sección
 * de una ventana de Windows.
 *
 * El contenido **no se destruye** al contraerlo (se oculta con CSS), así los
 * selects y pickers de adentro conservan su estado y no vuelven a pedir datos
 * al catálogo cada vez que se abre. Cuando está contraído muestra un resumen
 * (`summary`) para no perder el contexto de lo elegido.
 *
 * `storageKey` recuerda la elección del usuario entre sesiones (localStorage).
 */
@Component({
  selector: 'app-collapsible-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel" [class.panel-collapsed]="!open()">
      <button
        type="button"
        class="panel-head panel-toggle"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="title()"
        (click)="toggle()"
      >
        <span class="panel-toggle-label">
          <i [class]="'md ' + icon()" aria-hidden="true"></i>
          {{ title() }}
        </span>
        @if (!open() && summary()) {
          <span class="panel-toggle-summary">{{ summary() }}</span>
        }
        <i class="md md-expand_more panel-toggle-caret" aria-hidden="true"></i>
      </button>
      <div class="panel-body" [class.is-hidden]="!open()">
        <ng-content />
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: contents;
      }

      .panel-toggle {
        width: 100%;
        min-height: 1.5rem;
        padding: 0;
        border: 0;
        background: transparent;
        cursor: pointer;
        gap: 0.5rem;
        text-align: left;
        text-transform: none;
      }

      .panel-toggle:hover .panel-toggle-label,
      .panel-toggle:focus-visible .panel-toggle-label {
        color: var(--color-ink);
      }

      .panel-toggle-label {
        display: inline-flex;
        align-items: center;
        min-width: 0;
        flex: 0 0 auto;
        transition: color var(--dur-1) var(--ease-app);
      }

      .panel-toggle-summary {
        flex: 1 1 auto;
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--color-ink-muted);
        text-align: right;
      }

      .panel-toggle-caret {
        margin-left: auto;
        font-size: 1.05rem;
        transition: transform var(--dur-2) var(--ease-app);
      }

      /* Contraído = una fila fina: padding mínimo y sin el aire del header. */
      .panel.panel-collapsed {
        padding: 0.25rem 0.5rem;
      }

      .panel-collapsed .panel-toggle {
        min-height: 1.6rem;
        margin-bottom: 0;
      }

      .panel-collapsed .panel-toggle-caret {
        transform: rotate(-90deg);
      }

      .panel-collapsed .panel-toggle-summary {
        margin-left: auto;
      }

      .panel-body.is-hidden {
        display: none;
      }
    `,
  ],
})
export class CollapsiblePanelComponent {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly icon = input('md-tune');
  readonly title = input('');
  /** Texto que se muestra en la fila cuando el panel está contraído. */
  readonly summary = input<string | null>(null);
  /** Clave para recordar el estado entre visitas. Sin clave, no persiste. */
  readonly storageKey = input<string | null>(null);
  readonly initiallyOpen = input(true);

  private readonly openState = signal(true);
  readonly open = computed(() => this.openState());

  constructor() {
    // Los inputs no existen todavía al construir: la preferencia guardada se
    // aplica en el primer render del cliente.
    afterNextRender(() => {
      if (!this.browser) {
        return;
      }
      this.openState.set(this.initiallyOpen());
      const key = this.storageKey();
      if (!key) {
        return;
      }
      const stored = localStorage.getItem(`synapta.panel.${key}`);
      if (stored === '0' || stored === '1') {
        this.openState.set(stored === '1');
      }
    });
  }

  protected toggle(): void {
    this.openState.update((value) => !value);
    const key = this.storageKey();
    if (this.browser && key) {
      localStorage.setItem(`synapta.panel.${key}`, this.openState() ? '1' : '0');
    }
  }
}

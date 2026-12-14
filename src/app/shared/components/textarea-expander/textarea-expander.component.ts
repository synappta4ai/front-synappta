import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  Renderer2,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

/**
 * Botón "ampliar" para TODA caja de texto editable de la app.
 *
 * Se monta una sola vez en el layout privado y no se cablea por campo: recorre
 * el DOM, decora cada `<textarea>` y coloca el botón dentro del contenedor del
 * campo, anclado a su esquina superior derecha (absolute + ResizeObserver, así
 * sigue pegado cuando la caja crece). Al pulsarlo abre un editor centrado al
 * 60% de la altura de la pantalla con el mismo texto.
 *
 * El valor viaja por el DOM (`value` + evento `input`): los `FormControl`,
 * `ngModel` o bindings del dueño reaccionan igual que si el usuario hubiera
 * tecleado en la caja original.
 */
@Component({
  selector: 'app-textarea-expander',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div class="ta-overlay" role="dialog" aria-modal="true" [attr.aria-label]="label()">
        <div class="ta-backdrop" (click)="close()"></div>
        <section class="ta-panel">
          <header class="ta-head">
            <span class="ta-title">{{ label() }}</span>
            <span class="ta-count">{{ draft().length }}</span>
            <button
              type="button"
              class="ta-close"
              (click)="close()"
              [attr.aria-label]="'SHARED.CLOSE' | translate"
            >
              <i class="md md-close" aria-hidden="true"></i>
            </button>
          </header>
          <textarea
            #draftArea
            class="ta-area"
            data-no-expand
            [value]="draft()"
            (input)="onDraft($event)"
            [attr.aria-label]="label()"
          ></textarea>
        </section>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: contents;
      }

      .ta-overlay {
        position: fixed;
        inset: 0;
        z-index: 1200;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .ta-backdrop {
        position: absolute;
        inset: 0;
        background: rgb(0 0 0 / 55%);
      }

      .ta-panel {
        position: relative;
        display: flex;
        flex-direction: column;
        /* 60% de la pantalla: el alto que se pidió para leer prompts largos. */
        height: 60vh;
        min-height: 12rem;
        width: min(1120px, 92vw);
        border: 1px solid var(--color-surface-border);
        border-radius: var(--radius-lg, 0.75rem);
        background: var(--color-surface);
        box-shadow: 0 24px 60px rgb(0 0 0 / 45%);
        overflow: hidden;
      }

      .ta-head {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.6rem 0.75rem 0.6rem 1rem;
        border-bottom: 1px solid var(--color-surface-border);
        background: var(--color-surface-2);
      }

      .ta-title {
        flex: 1 1 auto;
        font-size: 0.8125rem;
        font-weight: 700;
        color: var(--color-ink);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .ta-count {
        font-size: 0.75rem;
        color: var(--color-ink-muted);
        font-variant-numeric: tabular-nums;
      }

      .ta-close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 1.75rem;
        height: 1.75rem;
        border: 0;
        border-radius: var(--radius-md, 0.5rem);
        background: transparent;
        color: var(--color-ink);
        cursor: pointer;
      }

      .ta-close:hover {
        background: var(--color-surface-hover);
      }

      .ta-area {
        flex: 1 1 auto;
        width: 100%;
        resize: none;
        border: 0;
        padding: 1rem 1.15rem;
        background: var(--color-surface);
        color: var(--color-ink);
        font: inherit;
        font-size: 0.9375rem;
        line-height: 1.55;
        outline: none;
        overflow: auto;
      }
    `,
  ],
})
export class TextareaExpanderComponent implements OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly renderer = inject(Renderer2);
  private readonly translate = inject(TranslateService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly draftArea = viewChild<ElementRef<HTMLTextAreaElement>>('draftArea');

  protected readonly open = signal(false);
  protected readonly draft = signal('');
  protected readonly label = signal('');

  private source: HTMLTextAreaElement | null = null;
  private readonly buttons = new Map<HTMLTextAreaElement, HTMLButtonElement>();
  private readonly observers = new Map<HTMLTextAreaElement, ResizeObserver>();
  private mutation: MutationObserver | null = null;
  private readonly cleanups: (() => void)[] = [];
  private sweepTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (!this.browser) {
      return;
    }
    // El body puede no existir todavía durante la hidratación: inicializar en
    // el siguiente tick evita un TypeError que dejaba el componente mudo.
    setTimeout(() => this.init(), 0);
  }

  private init(): void {
    const doc = this.document;
    this.cleanups.push(
      this.renderer.listen(doc, 'keydown', (event: KeyboardEvent) => {
        if (event.key === 'Escape' && this.open()) {
          this.close();
        }
      }),
    );
    this.cleanups.push(this.renderer.listen(window, 'resize', () => this.placeAll()));

    // Las páginas montan sus cajas después: un observer barato (debounced)
    // mantiene decorada toda caja nueva que aparezca.
    if (typeof MutationObserver !== 'undefined' && doc.body) {
      this.mutation = new MutationObserver(() => this.scheduleSweep());
      this.mutation.observe(doc.body, { childList: true, subtree: true });
    }
    this.decorateAll();
  }

  ngOnDestroy(): void {
    this.mutation?.disconnect();
    this.mutation = null;
    if (this.sweepTimer) {
      clearTimeout(this.sweepTimer);
    }
    for (const off of this.cleanups) {
      off();
    }
    this.cleanups.length = 0;
    for (const [area, button] of this.buttons) {
      button.remove();
      this.renderer.removeAttribute(area, 'data-expander');
    }
    this.buttons.clear();
    for (const observer of this.observers.values()) {
      observer.disconnect();
    }
    this.observers.clear();
  }

  private scheduleSweep(delay = 220): void {
    if (this.sweepTimer) {
      clearTimeout(this.sweepTimer);
    }
    this.sweepTimer = setTimeout(() => {
      this.sweepTimer = null;
      this.decorateAll();
    }, delay);
  }

  /** Decora toda caja de texto editable que todavía no tenga botón. */
  private decorateAll(): void {
    const areas = Array.from(this.document.querySelectorAll<HTMLTextAreaElement>('textarea'));
    for (const area of areas) {
      if (area.dataset['noExpand'] !== undefined || area.dataset['expander']) {
        continue;
      }
      if (area.readOnly || area.disabled || area.closest('.ta-overlay')) {
        continue;
      }
      const parent = area.parentElement;
      if (!parent) {
        continue;
      }
      this.renderer.setAttribute(area, 'data-expander', '1');
      const button = this.renderer.createElement('button') as HTMLButtonElement;
      button.type = 'button';
      button.className = 'ta-corner';
      const label = this.translate.instant('SHARED.EXPAND_FIELD');
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
      button.innerHTML = '<i class="md md-fullscreen" aria-hidden="true"></i>';
      this.renderer.listen(button, 'click', (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        this.openEditor(area);
      });
      this.renderer.appendChild(parent, button);
      this.buttons.set(area, button);
      this.position(area, button, parent);

      // La caja crece con el contenido (field-sizing): el botón la sigue.
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => this.position(area, button, parent));
        observer.observe(area);
        this.observers.set(area, observer);
      }
      this.renderer.listen(area, 'input', () => this.position(area, button, parent));
    }
  }

  private placeAll(): void {
    for (const [area, button] of this.buttons) {
      const parent = area.parentElement;
      if (parent) {
        this.position(area, button, parent);
      }
    }
  }

  /** Coloca el botón en la esquina superior derecha real de la caja. */
  private position(area: HTMLTextAreaElement, button: HTMLButtonElement, parent: HTMLElement): void {
    if (!area.isConnected) {
      return;
    }
    if (getComputedStyle(parent).position === 'static') {
      this.renderer.setStyle(parent, 'position', 'relative');
    }
    const areaRect = area.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    if (areaRect.width < 60 || areaRect.height < 28) {
      this.renderer.setStyle(button, 'display', 'none');
      return;
    }
    const top = Math.round(areaRect.top - parentRect.top + 6);
    const left = Math.round(areaRect.right - parentRect.left - 34);
    this.renderer.setStyle(button, 'display', 'inline-flex');
    this.renderer.setStyle(button, 'top', `${top}px`);
    this.renderer.setStyle(button, 'left', `${left}px`);
  }

  private openEditor(area: HTMLTextAreaElement): void {
    this.source = area;
    this.draft.set(area.value);
    this.label.set(this.resolveLabel(area));
    this.open.set(true);
    setTimeout(() => {
      const el = this.draftArea()?.nativeElement;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  }

  protected onDraft(event: Event): void {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected close(): void {
    const area = this.source;
    if (area && area.value !== this.draft()) {
      area.value = this.draft();
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    this.open.set(false);
    area?.focus();
  }

  /** Etiqueta del campo: aria-label, `<label for>`, label contenedor o placeholder. */
  private resolveLabel(area: HTMLTextAreaElement): string {
    const aria = area.getAttribute('aria-label');
    if (aria) {
      return aria;
    }
    const id = area.id;
    if (id) {
      const label = this.document.querySelector(`label[for="${id}"]`);
      const text = label?.textContent?.trim();
      if (text) {
        return text;
      }
    }
    const wrapping = area.closest('label')?.textContent?.trim();
    if (wrapping) {
      return wrapping.slice(0, 80);
    }
    return area.placeholder?.trim() || '';
  }
}

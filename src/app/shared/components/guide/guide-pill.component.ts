import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Tooltip } from 'primeng/tooltip';

import { GuidePreferencesService } from '@core/services/guide-preferences.service';

interface PillPos {
  left: number;
  top: number;
}

/**
 * Pastilla de entrada a la guía.
 *
 * Mismo aspecto en todas las pantallas — acento verde, texto negro y halo del
 * mismo color — para que el ojo la reconozca como el mismo botón en cualquier
 * módulo. Arranca en el flujo del contenedor (centrada bajo el mensaje del
 * estado vacío, como en el Studio) y **se desprende al arrastrarla**: pasa a
 * `position: fixed` y guarda su sitio por scope. Doble clic la devuelve a su
 * lugar natural.
 */
@Component({
  selector: 'app-guide-pill',
  imports: [TranslatePipe, Tooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (guidePrefs.loaded() && !guidePrefs.hidden()) {
    <button
      #pill
      type="button"
      class="guide-pill"
      [class.is-free]="!!pos()"
      [style.left.px]="pos()?.left"
      [style.top.px]="pos()?.top"
      [pTooltip]="'GUIDE.HIDE_HINT' | translate"
      tooltipPosition="right"
      (click)="onClick($event)"
      (dblclick)="resetPos($event)"
      (pointerdown)="onPointerDown($event)"
    >
      <span class="guide-pill__q" aria-hidden="true">?</span>
      <span>{{ 'GUIDE.LABEL' | translate }}</span>
    </button>
    }
  `,
  styles: [
    `
      :host {
        display: contents;
      }

      .guide-pill {
        display: inline-flex;
        align-items: center;
        gap: 11px;
        height: 52px;
        margin-top: 10px;
        padding: 0 30px;
        border: none;
        border-radius: var(--radius-full, 999px);
        background: var(--color-accent);
        color: var(--color-on-accent);
        font: inherit;
        font-size: 16.5px;
        font-weight: 800;
        letter-spacing: 0.01em;
        cursor: pointer;
        touch-action: none;
        user-select: none;
        /* Elevación neutra de capa flotante: el halo del color de marca hacía
           que la guía compitiera con el CTA real de cada pantalla. */
        box-shadow: 0 8px 24px -14px rgb(0 0 0 / 45%);
        transition:
          filter var(--dur-1) var(--ease-app),
          transform var(--dur-1) var(--ease-app),
          box-shadow var(--dur-1) var(--ease-app);
      }

      .guide-pill__q {
        display: grid;
        place-items: center;
        width: 23px;
        height: 23px;
        border: 1.8px solid currentColor;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 800;
        line-height: 1;
      }

      .guide-pill:hover {
        filter: brightness(1.06);
        transform: translateY(-1px);
        box-shadow: 0 12px 28px -14px rgb(0 0 0 / 55%);
      }

      .guide-pill:active {
        transform: translateY(0);
      }

      .guide-pill:focus-visible {
        outline: 2px solid var(--color-ink);
        outline-offset: 3px;
      }

      /* Desprendida: flota donde el usuario la dejó. */
      .guide-pill.is-free {
        position: fixed;
        z-index: 8989;
        margin: 0;
      }

      .guide-pill.is-free:active {
        cursor: grabbing;
      }
    `,
  ],
})
export class GuidePillComponent {
  /** Scope de la guía: la posición se recuerda por pantalla y versión. */
  readonly scope = input.required<string>();
  /** Se emite con el clic (sin arrastre). */
  readonly open = output<void>();

  private readonly platformId = inject(PLATFORM_ID);
  protected readonly guidePrefs = inject(GuidePreferencesService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly pillRef = viewChild<ElementRef<HTMLButtonElement>>('pill');

  protected readonly pos = signal<PillPos | null>(null);

  private dragStart: { x: number; y: number; left: number; top: number } | null = null;
  private moved = false;
  private pointerId: number | null = null;

  private readonly storageKey = computed(() => `synappta.guide.pillpos.${this.scope()}`);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      untracked(() => this.restore());
    }
  }

  protected onClick(event: MouseEvent): void {
    // Un arrastre no debe abrir la guía.
    if (this.moved) {
      event.preventDefault();
      this.moved = false;
      return;
    }
    this.open.emit();
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const el = this.pillRef()?.nativeElement;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    this.dragStart = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
    this.moved = false;
    this.pointerId = event.pointerId;
    el.setPointerCapture(event.pointerId);

    const move = (e: PointerEvent) => this.onPointerMove(e);
    const up = (e: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      this.onPointerUp(e);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    event.preventDefault();
  }

  private onPointerMove(event: PointerEvent): void {
    const start = this.dragStart;
    const el = this.pillRef()?.nativeElement;
    if (!start || !el) return;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!this.moved && Math.hypot(dx, dy) < 4) return;
    this.moved = true;

    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const left = Math.min(Math.max(8, start.left + dx), window.innerWidth - width - 8);
    const top = Math.min(Math.max(8, start.top + dy), window.innerHeight - height - 8);
    this.pos.set({ left: Math.round(left), top: Math.round(top) });
  }

  private onPointerUp(event: PointerEvent): void {
    const el = this.pillRef()?.nativeElement;
    if (el && this.pointerId !== null) {
      try {
        el.releasePointerCapture(this.pointerId);
      } catch {
        /* el puntero ya se soltó */
      }
    }
    this.pointerId = null;
    this.dragStart = null;

    if (this.moved && this.pos() && isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.storageKey(), JSON.stringify(this.pos()));
    }
  }

  /** Doble clic: vuelve a su sitio natural dentro del estado vacío. */
  protected resetPos(event: MouseEvent): void {
    event.stopPropagation();
    this.pos.set(null);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem(this.storageKey());
    }
  }

  private restore(): void {
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) return;
      const parsed = JSON.parse(raw) as PillPos;
      if (typeof parsed?.left === 'number' && typeof parsed?.top === 'number') {
        this.pos.set({
          left: Math.min(Math.max(8, parsed.left), window.innerWidth - 120),
          top: Math.min(Math.max(8, parsed.top), window.innerHeight - 60),
        });
      }
    } catch {
      /* posición corrupta: se ignora */
    }
  }
}

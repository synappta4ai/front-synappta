import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Tooltip } from 'primeng/tooltip';

import { GuidePreferencesService } from '@core/services/guide-preferences.service';
import { GuideService } from './guide.service';
import { GuideRect, GuideStep } from './guide.types';

/**
 * Coach marks anclados al elemento real.
 *
 * Reglas de comportamiento:
 * - NO bloquea: el contenedor es `pointer-events: none`, así el usuario puede
 *   tocar el campo señalado (y cualquier otro) mientras la guía está abierta.
 * - NADA se integra a la UI existente: sin checklist en el layout, sin recuadro
 *   ni oscurecido sobre el control. Solo la tarjeta + la flecha, flotando.
 * - Avanza por estado: si el predicado `done()` del paso se cumple, salta solo.
 * - Si el ancla no existe (panel cerrado, sección no renderizada), la burbuja
 *   cae al centro sin agujero, en vez de romperse.
 */
@Component({
  selector: 'app-guide-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Tooltip],
  styles: [
    `
      :host {
        display: contents;
      }

      .guide-layer {
        position: fixed;
        inset: 0;
        z-index: 9000;
        pointer-events: none;
      }

      /* Cursor de "click aquí" (Lucide mouse-pointer-click, ISC), con destello.
         La punta del cursor queda apoyada sobre el control. */
      .guide-pointer {
        position: absolute;
        display: block;
        width: 64px;
        height: 64px;
        filter: drop-shadow(0 0 3px rgb(0 0 0 / 85%)) drop-shadow(0 6px 16px rgb(0 0 0 / 75%));
        transition:
          top 0.22s ease,
          left 0.22s ease;
      }

      /* El pulso va en el SVG, sobre su propia escala: la rotación del paso vive
         en el contenedor y así no se pisan. */
      .guide-pointer-svg {
        display: block;
        width: 100%;
        height: 100%;
        overflow: visible;
        fill: none;
        stroke: #ffffff;
        stroke-width: 2.1;
        stroke-linecap: round;
        stroke-linejoin: round;
        transform-origin: 37% 37%;
        animation: guide-pulse 1.45s ease-in-out infinite;
      }

      .guide-pointer-svg .spark {
        stroke-width: 2.6;
      }

      /* Pulso continuo de tamaño: crece y vuelve, en loop. */
      @keyframes guide-pulse {
        0%,
        100% {
          transform: scale(1);
        }
        50% {
          transform: scale(1.3);
        }
      }

      .guide-card {
        position: absolute;
        width: 404px;
        padding: 18px 18px 14px;
        border: 1px solid var(--color-surface-border);
        border-radius: var(--radius-xl);
        background: var(--color-surface-2);
        color: var(--color-ink);
        box-shadow: 0 26px 60px -16px rgb(0 0 0 / 62%);
        pointer-events: auto;
        transition:
          top 0.22s ease,
          left 0.22s ease;
      }

      .guide-card::before {
        content: '';
        position: absolute;
        inset: 0 0 auto;
        height: 2px;
        border-radius: var(--radius-xl) var(--radius-xl) 0 0;
        background: var(--color-accent);
        opacity: 0.9;
      }

      /* Barra de agarre: la ventana se arrastra desde acá. */
      .guide-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin: -6px -6px 6px;
        padding: 6px 6px 4px;
        border-radius: var(--radius-md) var(--radius-md) 0 0;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--color-ink-muted);
        cursor: grab;
        touch-action: none;
        user-select: none;
      }

      .guide-meta:active {
        cursor: grabbing;
      }

      .guide-grip {
        flex: 1;
        height: 2px;
        border-radius: 2px;
        background: color-mix(in srgb, var(--color-ink) 22%, transparent);
      }

      .guide-card.dragging {
        cursor: grabbing;
        transition: none;
        box-shadow:
          0 30px 64px -16px rgb(0 0 0 / 78%),
          0 0 0 1px rgb(231 254 100 / 35%);
      }

      .guide-count {
        color: var(--color-ink-muted);
        letter-spacing: 0.04em;
      }

      .guide-title {
        margin: 0 0 5px;
        font-size: 17px;
        font-weight: 800;
        line-height: 1.22;
        letter-spacing: -0.01em;
        color: var(--color-ink);
      }

      .guide-body {
        margin: 0;
        font-size: 13.5px;
        line-height: 1.5;
        color: var(--color-ink-muted);
      }

      .guide-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 12px;
      }

      .guide-btn {
        height: 30px;
        padding: 0 12px;
        border: 1px solid transparent;
        border-radius: var(--radius-full);
        font: inherit;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition:
          background 0.15s ease,
          color 0.15s ease,
          border-color 0.15s ease;
      }

      .guide-btn.ghost {
        margin-right: auto;
        padding: 0 4px;
        background: transparent;
        color: var(--color-ink-muted);
      }

      .guide-btn.ghost:hover {
        color: var(--color-ink);
      }

      .guide-btn.next {
        background: var(--color-accent);
        color: #14161a;
      }

      .guide-btn.next:hover {
        background: var(--color-accent-hover);
      }

      .guide-btn.next:active {
        background: var(--color-accent-active);
      }

      .guide-btn:focus-visible {
        outline: 2px solid var(--color-accent);
        outline-offset: 2px;
      }

      .guide-pointer path {
        stroke-dasharray: 0;
      }

      /* La regla global de prefers-reduced-motion en styles.css anula TODAS las
         animaciones con !important; el cursor de la guía es una señal funcional
         (dónde hacer clic), no decoración, así que se exceptúa. */
      @media (prefers-reduced-motion: reduce) {
        .guide-pointer-svg {
          animation-duration: 2.4s !important;
          animation-iteration-count: infinite !important;
        }
      }

      /* Cartel de bienvenida: flota centrado, sin oscurecer la app. */
      .guide-welcome-layer {
        position: fixed;
        inset: 0;
        z-index: 8995;
        display: grid;
        place-items: center;
        padding: 24px;
        pointer-events: none;
      }

      .guide-welcome {
        position: relative;
        width: min(392px, calc(100vw - 32px));
        padding: 20px 20px 16px;
        pointer-events: auto;
        animation: guide-in 0.28s ease-out;
      }

      @keyframes guide-in {
        from {
          opacity: 0;
          translate: 0 10px;
        }
        to {
          opacity: 1;
          translate: 0 0;
        }
      }

      .guide-welcome-eyebrow {
        margin: 0 0 8px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: var(--color-ink-muted);
      }

      .guide-welcome h3 {
        margin: 0 0 6px;
        font-size: 18px;
        font-weight: 800;
        line-height: 1.22;
        letter-spacing: -0.01em;
        color: var(--color-ink);
      }

      .guide-welcome p {
        margin: 0;
        font-size: 13.5px;
        line-height: 1.5;
        color: var(--color-ink-muted);
      }

      /* Entrada flotante a la guía: no vive en el layout, flota sobre él. */
      .guide-fab-layer {
        position: fixed;
        inset: 0;
        z-index: 8990;
        display: grid;
        /* Abajo a la izquierda: el centro inferior es donde viven la paginación
           (Recursos, Generaciones) y los CTA de los estados vacíos, y el FAB
           los tapaba. */
        place-items: end start;
        padding: 0 0 20px 20px;
        pointer-events: none;
      }

      :host {
        --guide-warm: var(--color-accent);
      }

      .guide-fab {
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        height: 52px;
        padding: 0 30px 0 24px;
        border: none;
        border-radius: var(--radius-full);
        background: var(--color-accent);
        color: var(--color-on-accent);
        font-family: inherit;
        font-size: 16.5px;
        font-weight: 800;
        letter-spacing: 0.01em;
        cursor: pointer;
        /* Elevación neutra: sin halo de marca compitiendo con el CTA. */
        box-shadow: 0 8px 24px -14px rgb(0 0 0 / 45%);
        transition:
          transform var(--dur-1) var(--ease-app),
          background-color var(--dur-1) var(--ease-app),
          box-shadow var(--dur-1) var(--ease-app);
      }

      .guide-fab .q {
        display: grid;
        place-items: center;
        width: 18px;
        height: 18px;
        border: 1.5px solid currentColor;
        border-radius: var(--radius-full);
        font-size: 13px;
        font-weight: 800;
        line-height: 1;
      }

      .guide-fab:hover {
        transform: translateY(-1px);
        filter: brightness(1.06);
        box-shadow: 0 12px 28px -14px rgb(0 0 0 / 55%);
      }

      /* El botón se puede mover: queda donde el usuario lo deje. */
      .guide-fab.is-free {
        position: fixed;
        margin: 0;
      }

      .guide-fab:focus-visible {
        opacity: 1;
        outline: 2px solid var(--color-accent);
        outline-offset: 2px;
      }

      @media (width <= 640px) {
        .guide-card {
          width: min(404px, calc(100vw - 24px));
        }

        .guide-fab-layer {
          padding: 0 0 16px;
        }
      }
    `,
  ],
  template: `
    @if (guidePrefs.loaded() && !guidePrefs.hidden()) {
    @if (welcome()) {
      <div class="guide-welcome-layer">
        <div class="guide-card guide-welcome" role="dialog" aria-live="polite">
          <p class="guide-welcome-eyebrow">{{ 'GUIDE.LABEL' | translate }}</p>
          <h3>{{ welcomeTitle() ?? ('GUIDE.WELCOME_TITLE' | translate) }}</h3>
          <p>{{ welcomeBody() ?? ('GUIDE.WELCOME_BODY' | translate) }}</p>
          <div class="guide-actions">
            <button class="guide-btn ghost" type="button" (click)="dismissWelcome()">
              {{ 'GUIDE.WELCOME_LATER' | translate }}
            </button>
            <button class="guide-btn next" type="button" (click)="startFromWelcome()">
              {{ 'GUIDE.WELCOME_START' | translate }}
            </button>
          </div>
        </div>
      </div>
    }
    @if (!active() && !welcome() && showFab()) {
      <div class="guide-fab-layer">
        <button
          class="guide-fab"
          type="button"
          [class.is-free]="!!fabPos()"
          [style.left.px]="fabPos()?.left"
          [style.top.px]="fabPos()?.top"
          [attr.aria-label]="'GUIDE.LABEL' | translate"
          [pTooltip]="'GUIDE.HIDE_HINT' | translate"
          tooltipPosition="right"
          (click)="onFabClick($event)"
          (dblclick)="resetFabPos($event)"
          (pointerdown)="onFabDown($event)"
          (pointermove)="onFabMove($event)"
          (pointerup)="onFabUp($event)"
          (pointercancel)="onFabUp($event)"
        >
          <span class="q">?</span>
          <span>{{ 'GUIDE.LABEL' | translate }}</span>
        </button>
      </div>
    }
    @if (active()) {
      <div class="guide-layer" #layer>
        @if (pointer(); as pt) {
          <span
            class="guide-pointer"
            aria-hidden="true"
            [style.top.px]="pt.tipY"
            [style.left.px]="pt.tipX"
            [style.transform]="'translate(-50%, -50%) rotate(' + pt.deg + 'deg)'"
          >
            <svg class="guide-pointer-svg" viewBox="0 0 24 24">
              <path class="spark" d="M14 4.1 12 6" />
              <path class="spark" d="m5.1 8-2.9-.8" />
              <path class="spark" d="m6 12-1.9 2" />
              <path class="spark" d="M7.2 2.2 8 5.1" />
              <path
                d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"
              />
            </svg>
          </span>
        }
        <div
          #bubble
          class="guide-card"
          [class.dragging]="dragging()"
          role="dialog"
          aria-live="polite"
          [attr.aria-labelledby]="'guide-title'"
          [style.top.px]="pos().top"
          [style.left.px]="pos().left"
        >
          <div
            class="guide-meta"
            [title]="'GUIDE.DRAG_HINT' | translate"
            (pointerdown)="onGrabStart($event)"
            (pointermove)="onGrabMove($event)"
            (pointerup)="onGrabEnd($event)"
            (pointercancel)="onGrabEnd($event)"
            (dblclick)="resetPos()"
          >
            <span>{{ 'GUIDE.LABEL' | translate }}</span>
            <span class="guide-grip"></span>
            <span class="guide-count">{{ humanIndex() }} / {{ total() }}</span>
          </div>
          <h3 class="guide-title" id="guide-title">
            {{ (step()?.titleKey ?? '') | translate }}
          </h3>
          <p class="guide-body">{{ (step()?.bodyKey ?? '') | translate }}</p>
          <div class="guide-actions">
            <button class="guide-btn ghost" type="button" (click)="skip()">
              {{ 'GUIDE.SKIP' | translate }}
            </button>
            <button class="guide-btn next" type="button" (click)="next()">
              {{ isLast() ? ('GUIDE.DONE' | translate) : ('GUIDE.NEXT' | translate) }}
            </button>
          </div>
        </div>
      </div>
    }
    }
  `,
})
export class GuideOverlay {
  /** El overlay se encarga de la entrada flotante: necesita saber qué reabrir. */
  readonly scope = input.required<string>();
  readonly steps = input.required<GuideStep[]>();
  /** El módulo puede tener su propia entrada (p. ej. pill en el estado vacío). */
  readonly showFab = input(true);
  /** Copy de la bienvenida; si no llega, se usa el genérico de GUIDE.WELCOME_*. */
  readonly welcomeTitle = input<string | null>(null);
  readonly welcomeBody = input<string | null>(null);

  private readonly guide = inject(GuideService);
  protected readonly guidePrefs = inject(GuidePreferencesService);
  private readonly doc = inject(DOCUMENT);
  private readonly bubble = viewChild<ElementRef<HTMLElement>>('bubble');
  /**
   * El overlay vive DENTRO del shell del Studio, y ese shell entra animado con
   * `transform`. Un `transform` en un ancestro convierte `position: fixed` en
   * relativo a ese ancestro, así que las coordenadas del viewport no valen:
   * todo se mide contra el rect del propio layer.
   */
  private readonly layer = viewChild<ElementRef<HTMLElement>>('layer');
  private readonly origin = signal({ left: 0, top: 0 });

  protected readonly active = this.guide.active;
  protected readonly step = this.guide.current;
  protected readonly total = this.guide.total;
  protected readonly humanIndex = this.guide.humanIndex;
  protected readonly isLast = computed(() => this.humanIndex() >= this.total());

  protected readonly rect = signal<GuideRect | null>(null);
  /** Posición elegida por el usuario al arrastrar (null = automática). */
  private readonly manualPos = signal<{ top: number; left: number } | null>(null);
  /** Posición del botón flotante cuando el usuario lo arrastra. */
  protected readonly fabPos = signal<{ left: number; top: number } | null>(null);
  private fabGrab: { x: number; y: number; left: number; top: number } | null = null;
  private fabMoved = false;
  protected readonly dragging = signal(false);
  private readonly welcomeDismissed = signal(false);
  /** Cartel de bienvenida: solo si no arrancó, no terminó y no lo cerró. */
  protected readonly welcome = computed(
    () =>
      !this.active() &&
      !this.welcomeDismissed() &&
      !this.guide.completed(this.scope()),
  );
  private grab: { x: number; y: number; top: number; left: number } | null = null;
  private readonly bubbleH = signal(170);
  private readonly vw = signal(0);
  private readonly vh = signal(0);
  private frame = 0;
  private readonly pad = 6;
  /** Hueco entre el borde del ancla y la tarjeta: lo ocupa la flecha. */
  private readonly gap = 104;
  /** Ancho de la ventana (debe coincidir con el CSS `.guide-card`). */
  private readonly cardW = 404;

  constructor() {
    // Mide el ancla en cada frame mientras la guía está abierta. Es más barato
    // que escuchar scroll/resize de todos los contenedores: cualquier panel que
    // se abra, cualquier animación, queda cubierto.
    afterNextRender(() => {
      const loop = () => {
        if (this.active()) this.measure();
        this.frame = requestAnimationFrame(loop);
      };
      this.frame = requestAnimationFrame(loop);
    });

    // Avance por estado: `done()` lee señales de la app, así que este effect
    // se re-evalúa solo cuando el usuario cumple el paso.
    effect(() => {
      const step = this.step();
      if (!step?.done || !this.active()) return;
      const done = step.done();
      if (done) untracked(() => this.guide.next());
    });

    // Si ya dijo "ahora no", no se le vuelve a mostrar el cartel.
    effect(() => {
      const key = `synappta.guide.welcome-off.${this.scope()}`;
      try {
        if (localStorage.getItem(key) === '1') untracked(() => this.welcomeDismissed.set(true));
      } catch {
        /* sin persistencia */
      }
    });

    // Posición arrastrada por el usuario: se recuerda por módulo.
    effect(() => {
      this.restoreFabPos();
      const key = this.posKey();
      if (!key || this.manualPos()) return;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { top: number; left: number };
        if (typeof parsed?.top === 'number' && typeof parsed?.left === 'number') {
          untracked(() => this.manualPos.set(parsed));
        }
      } catch {
        /* sin persistencia */
      }
    });

    // Al cambiar de paso: traer el ancla a la vista y ejecutar `onEnter`.
    effect(() => {
      const step = this.step();
      if (!step) return;
      untracked(() => {
        this.bringIntoView(step.target);
        this.measure(true);
        step.onEnter?.();
      });
    });
  }

  protected onGrabStart(ev: PointerEvent): void {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    const p = this.pos();
    this.grab = { x: ev.clientX, y: ev.clientY, top: p.top, left: p.left };
    this.dragging.set(true);
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    ev.preventDefault();
    ev.stopPropagation();
  }

  protected onGrabMove(ev: PointerEvent): void {
    const g = this.grab;
    if (!g) return;
    const vw = this.vw() || 1280;
    const vh = this.vh() || 800;
    const W = Math.min(this.cardW, vw - 24);
    const H = this.bubbleH();
    this.manualPos.set({
      left: this.clamp(g.left + (ev.clientX - g.x), 8, Math.max(8, vw - W - 8)),
      top: this.clamp(g.top + (ev.clientY - g.y), 8, Math.max(8, vh - H - 8)),
    });
  }

  protected onGrabEnd(ev: PointerEvent): void {
    if (!this.grab) return;
    this.grab = null;
    this.dragging.set(false);
    (ev.currentTarget as HTMLElement).releasePointerCapture?.(ev.pointerId);
    this.persistPos();
  }

  /** Doble clic en la barra: vuelve a la posición automática. */
  protected resetPos(): void {
    this.manualPos.set(null);
    try {
      localStorage.removeItem(this.posKey());
    } catch {
      /* modo privado / SSR */
    }
  }

  // ─── Botón flotante arrastrable ────────────────────────────────
  protected onFabDown(ev: PointerEvent): void {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    const el = ev.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    this.fabGrab = { x: ev.clientX, y: ev.clientY, left: rect.left, top: rect.top };
    this.fabMoved = false;
    el.setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  }

  protected onFabMove(ev: PointerEvent): void {
    const g = this.fabGrab;
    if (!g) return;
    const dx = ev.clientX - g.x;
    const dy = ev.clientY - g.y;
    if (!this.fabMoved && Math.hypot(dx, dy) < 4) return;
    this.fabMoved = true;
    const el = ev.currentTarget as HTMLElement;
    const w = el.offsetWidth || 150;
    const h = el.offsetHeight || 44;
    const vw = this.vw() || window.innerWidth;
    const vh = this.vh() || window.innerHeight;
    this.fabPos.set({
      left: Math.round(this.clamp(g.left + dx, 8, Math.max(8, vw - w - 8))),
      top: Math.round(this.clamp(g.top + dy, 8, Math.max(8, vh - h - 8))),
    });
  }

  protected onFabUp(ev: PointerEvent): void {
    (ev.currentTarget as HTMLElement).releasePointerCapture?.(ev.pointerId);
    this.fabGrab = null;
    const p = this.fabPos();
    if (this.fabMoved && p) {
      try {
        localStorage.setItem(`synappta.guide.fabpos.${this.scope()}`, JSON.stringify(p));
      } catch {
        /* modo privado */
      }
    }
  }

  /** Un arrastre no abre la guía: solo el clic seco. */
  protected onFabClick(ev: MouseEvent): void {
    if (this.fabMoved) {
      this.fabMoved = false;
      ev.preventDefault();
      return;
    }
    this.reopen();
  }

  protected resetFabPos(ev: MouseEvent): void {
    ev.stopPropagation();
    this.fabPos.set(null);
    try {
      localStorage.removeItem(`synappta.guide.fabpos.${this.scope()}`);
    } catch {
      /* modo privado */
    }
  }

  private clamp(v: number, min: number, max: number): number {
    return Math.min(Math.max(v, min), max);
  }

  private restoreFabPos(): void {
    try {
      const raw = localStorage.getItem(`synappta.guide.fabpos.${this.scope()}`);
      if (!raw) return;
      const p = JSON.parse(raw) as { left: number; top: number };
      if (typeof p?.left === 'number' && typeof p?.top === 'number') {
        this.fabPos.set({ left: p.left, top: p.top });
      }
    } catch {
      /* posición corrupta: se ignora */
    }
  }

  private posKey(): string {
    return `synappta.guide.pos.${this.scope()}`;
  }

  private persistPos(): void {
    const p = this.manualPos();
    if (!p) return;
    try {
      localStorage.setItem(this.posKey(), JSON.stringify(p));
    } catch {
      /* modo privado / SSR */
    }
  }

  protected next(): void {
    this.guide.next();
  }

  protected skip(): void {
    this.guide.skip();
  }

  protected reopen(): void {
    this.guide.start(this.scope(), this.steps());
  }

  protected startFromWelcome(): void {
    this.welcomeDismissed.set(true);
    this.guide.start(this.scope(), this.steps());
  }

  protected dismissWelcome(): void {
    this.welcomeDismissed.set(true);
    try {
      localStorage.setItem(`synappta.guide.welcome-off.${this.scope()}`, '1');
    } catch {
      /* sin persistencia */
    }
  }

  /**
   * Lado donde la tarjeta cabe de verdad. El `placement` del paso es solo la
   * preferencia: si no hay espacio (o la tarjeta quedaría encima del control),
   * se elige el lado con más aire. Evita el caso feo de tarjeta tapando el campo.
   */
  private choosePlacement(r: GuideRect, vw: number, vh: number, W: number, H: number):
    | 'top'
    | 'bottom'
    | 'left'
    | 'right' {
    const margin = 12;
    const needV = H + this.gap;
    const needH = W + this.gap;
    const space = {
      bottom: vh - margin - (r.top + r.height),
      top: r.top - margin,
      right: vw - margin - (r.left + r.width),
      left: r.left - margin,
    };
    const fits = {
      bottom: space.bottom >= needV,
      top: space.top >= needV,
      right: space.right >= needH,
      left: space.left >= needH,
    };

    const hint = (this.step()?.placement ?? 'bottom') as 'top' | 'bottom' | 'left' | 'right';
    if (fits[hint]) return hint;

    // orden de preferencia: el hint, luego el mismo eje, luego el otro
    const order: Array<'top' | 'bottom' | 'left' | 'right'> =
      hint === 'bottom' || hint === 'top'
        ? [hint, hint === 'bottom' ? 'top' : 'bottom', 'right', 'left']
        : [hint, hint === 'right' ? 'left' : 'right', 'bottom', 'top'];
    for (const side of order) if (fits[side]) return side;

    // nada cabe: el lado con más espacio disponible
    const sides = Object.entries(space) as Array<['top' | 'bottom' | 'left' | 'right', number]>;
    sides.sort((a, b) => b[1] - a[1]);
    return sides[0][0];
  }

  protected readonly pos = computed(() => {
    const r = this.rect();
    const vw = this.vw() || 1280;
    const vh = this.vh() || 800;
    const W = Math.min(this.cardW, vw - 24);
    const H = this.bubbleH();

    // Si el usuario la arrastró, esa posición manda: la ventana no se mueve sola.
    const manual = this.manualPos();
    if (manual) {
      return {
        top: Math.round(this.clamp(manual.top, 8, Math.max(8, vh - H - 8))),
        left: Math.round(this.clamp(manual.left, 8, Math.max(8, vw - W - 8))),
      };
    }
    const gap = this.gap;
    const margin = 12;

    if (!r) {
      return { top: Math.max(margin, vh / 2 - H / 2), left: Math.max(margin, vw / 2 - W / 2) };
    }

    const placement = this.choosePlacement(r, vw, vh, W, H);
    let top: number;
    let left: number;

    if (placement === 'left' || placement === 'right') {
      top = r.top + r.height / 2 - H / 2;
      left = placement === 'right' ? r.left + r.width + gap : r.left - W - gap;
      if (left < margin) left = r.left + r.width + gap;
      if (left + W > vw - margin) left = Math.max(margin, r.left - W - gap);
    } else {
      const below = r.top + r.height + gap;
      const above = r.top - H - gap;
      top = placement === 'top' ? above : below;
      if (top < margin) top = below;
      if (top + H > vh - margin) top = Math.max(margin, above);
      left = r.left + r.width / 2 - W / 2;
    }

    left = Math.min(Math.max(left, margin), Math.max(margin, vw - W - margin));
    top = Math.min(Math.max(top, margin), Math.max(margin, vh - H - margin));
    return { top: Math.round(top), left: Math.round(left) };
  });

  /**
   * Flecha que apunta al control: la punta queda 8 px fuera del borde del ancla
   * y el cuerpo se extiende hacia la tarjeta (queda debajo de ella, así no tapa
   * texto). Se orienta con el vector ancla→tarjeta recortado al borde del ancla,
   * de modo que funciona con cualquier `placement`.
   */
  protected readonly pointer = computed(() => {
    const r = this.rect();
    const p = this.pos();
    if (!r) return null;

    const vw = this.vw() || 1280;
    const W = Math.min(this.cardW, vw - 24);
    const H = this.bubbleH();

    // Si el usuario dejó la ventana encima del control, la flecha sobra.
    const overlaps =
      p.left < r.left + r.width &&
      p.left + W > r.left &&
      p.top < r.top + r.height &&
      p.top + H > r.top;
    if (overlaps) return null;

    const aCx = r.left + r.width / 2;
    const aCy = r.top + r.height / 2;
    const cCx = p.left + W / 2;
    const cCy = p.top + H / 2;

    let ux = cCx - aCx;
    let uy = cCy - aCy;
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;

    // Distancia del centro del ancla a su borde en la dirección de la tarjeta.
    const hw = r.width / 2;
    const hh = r.height / 2;
    const tx = Math.abs(ux) > 0.001 ? hw / Math.abs(ux) : Number.POSITIVE_INFINITY;
    const ty = Math.abs(uy) > 0.001 ? hh / Math.abs(uy) : Number.POSITIVE_INFINITY;
    const edge = Math.min(tx, ty);

    // La punta del cursor se apoya un poco DENTRO del control (efecto "click acá")
    // y el cuerpo cae del lado de la tarjeta.
    const inside = edge * 0.86;
    const tipX = Math.round(aCx + ux * inside);
    const tipY = Math.round(aCy + uy * inside);

    // En el glifo la punta está arriba-izquierda y el cuerpo baja a 45°.
    const deg = Math.round((Math.atan2(uy, ux) * 180) / Math.PI - 45);

    return { tipX, tipY, deg, origin: '41% 41%' };
  });

  private measure(force = false): void {
    if (typeof window === 'undefined') return;

    // Origen de coordenadas: el layer (no el viewport). Ver `layer`.
    const layerEl = this.layer()?.nativeElement;
    const lr = layerEl?.getBoundingClientRect();
    const originLeft = lr ? Math.round(lr.left) : 0;
    const originTop = lr ? Math.round(lr.top) : 0;
    const availW = lr && lr.width > 40 ? Math.round(lr.width) : window.innerWidth;
    const availH = lr && lr.height > 40 ? Math.round(lr.height) : window.innerHeight;

    if (this.vw() !== availW) this.vw.set(availW);
    if (this.vh() !== availH) this.vh.set(availH);
    const prevOrigin = this.origin();
    if (prevOrigin.left !== originLeft || prevOrigin.top !== originTop) {
      this.origin.set({ left: originLeft, top: originTop });
    }

    const bubbleEl = this.bubble()?.nativeElement;
    if (bubbleEl) {
      const h = Math.round(bubbleEl.getBoundingClientRect().height);
      if (h && h !== this.bubbleH()) this.bubbleH.set(h);
    }

    const step = this.step();
    if (!step) return;

    const el = this.doc.querySelector<HTMLElement>(step.target);
    if (!el) {
      if (this.rect() !== null) this.rect.set(null);
      return;
    }

    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) {
      if (this.rect() !== null) this.rect.set(null);
      return;
    }

    const next: GuideRect = {
      top: Math.round(r.top - originTop - this.pad),
      left: Math.round(r.left - originLeft - this.pad),
      width: Math.round(r.width + this.pad * 2),
      height: Math.round(r.height + this.pad * 2),
    };

    const prev = this.rect();
    if (
      force ||
      !prev ||
      Math.abs(prev.top - next.top) > 0.5 ||
      Math.abs(prev.left - next.left) > 0.5 ||
      Math.abs(prev.width - next.width) > 0.5 ||
      Math.abs(prev.height - next.height) > 0.5
    ) {
      this.rect.set(next);
    }
  }

  /** Trae el ancla a la vista cuando el paso está fuera del viewport. */
  private bringIntoView(target: string): void {
    if (typeof window === 'undefined') return;
    const el = this.doc.querySelector<HTMLElement>(target);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const visible = r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
    if (!visible) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

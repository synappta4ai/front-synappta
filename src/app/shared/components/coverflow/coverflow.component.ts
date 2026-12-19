import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  TemplateRef,
  computed,
  contentChild,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';

/** Un hueco del carrusel: el item, su distancia al centro y su transform. */
export interface CoverflowSlot<T> {
  readonly item: T;
  readonly index: number;
  readonly offset: number;
  readonly transform: string;
  readonly opacity: number;
  readonly zIndex: number;
}

/** Cuántas tarjetas a cada lado se montan (el resto no se renderiza). */
const WINDOW = 4;
/** Separación horizontal entre tarjetas, en % del ancho de la tarjeta. */
const STEP_X = 46;
/** Profundidad y giro por paso. */
const STEP_Z = 190;
const STEP_RY = 34;
/** Milisegundos mínimos entre pasos para que el scroll no se acelere de más. */
const WHEEL_COOLDOWN = 140;
/** Delta acumulado que dispara un paso. */
const WHEEL_THRESHOLD = 22;

/**
 * Carrusel tipo coverflow (galería vieja de iTunes): la tarjeta activa va al
 * frente y las vecinas se hunden y giran sobre su eje Y. La rueda del ratón
 * pasa tarjetas mientras el cursor está encima; al llegar a un extremo deja de
 * interceptar para que la página pueda seguir scrolleando.
 *
 * El contenido de cada tarjeta lo pone la pantalla que lo usa, vía
 * `<ng-template #card let-item let-active="active">`.
 */
@Component({
  selector: 'app-coverflow',
  imports: [NgTemplateOutlet, TranslatePipe],
  templateUrl: './coverflow.component.html',
  styleUrl: './coverflow.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'cf-host' },
})
export class CoverflowComponent<T> {
  readonly items = input.required<readonly T[]>();
  /** Identidad estable del item (para el `track`). */
  readonly itemId = input.required<(item: T) => string>();
  /** Índice activo, two-way. Se recorta al rango válido. */
  readonly active = model(0);
  /** Nombre accesible del carrusel. */
  readonly label = input('');
  /** Texto del contador vivo, ej. «3 de 48». */
  readonly positionLabel = input<((index: number, total: number) => string) | null>(null);

  readonly card = contentChild.required<TemplateRef<{ $implicit: T; active: boolean }>>('card');

  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private wheelAccum = 0;
  private lastStepAt = 0;
  protected readonly announce = signal('');

  /** Con suficientes tarjetas el carrusel cierra el círculo (efecto ring). */
  protected readonly isRing = computed(() => this.items().length > WINDOW * 2 + 2);

  protected readonly visible = computed<readonly CoverflowSlot<T>[]>(() => {
    const list = this.items();
    const total = list.length;
    if (total === 0) {
      return [];
    }
    const current = this.clamp(this.active(), total);
    const ring = total > WINDOW * 2 + 2;
    const slots: CoverflowSlot<T>[] = [];

    for (let index = 0; index < total; index += 1) {
      let offset = index - current;
      if (ring) {
        // El ring reparte los vecinos a ambos lados: por encima de la mitad del
        // listado, la tarjeta "se va por la izquierda" en vez de acumularse al final.
        if (offset > total / 2) {
          offset -= total;
        } else if (offset < -total / 2) {
          offset += total;
        }
      }
      if (Math.abs(offset) > WINDOW) {
        continue;
      }
      const distance = Math.abs(offset);
      const dir = Math.sign(offset);
      const transform =
        offset === 0
          ? 'translate(-50%, -50%) translateZ(60px)'
          : `translate(-50%, -50%) translateX(${offset * STEP_X}%) translateZ(${-distance * STEP_Z}px) rotateY(${-dir * STEP_RY}deg) scale(${(1 - distance * 0.045).toFixed(3)})`;
      slots.push({
        item: list[index],
        index,
        offset,
        transform,
        opacity: distance > WINDOW - 1 ? 0.25 : Math.max(0.35, 1 - distance * 0.16),
        zIndex: 100 - distance,
      });
    }

    // Las más lejanas primero: así la activa queda la última en el DOM y se
    // pinta encima sin depender solo del z-index.
    return slots.sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
  });

  protected readonly current = computed(() => this.clamp(this.active(), this.items().length));
  protected readonly canPrev = computed(() => this.isRing() || this.current() > 0);
  protected readonly canNext = computed(() => this.isRing() || this.current() < this.items().length - 1);

  protected select(index: number): void {
    const next = this.clamp(index, this.items().length);
    if (next === this.current()) {
      return;
    }
    this.active.set(next);
    this.announceIndex(next);
  }

  protected step(delta: number): void {
    const total = this.items().length;
    if (this.isRing() && total > 0) {
      this.select((this.current() + delta + total) % total);
      return;
    }
    this.select(this.current() + delta);
  }

  protected onWheel(event: WheelEvent): void {
    const list = this.items();
    if (list.length < 2) {
      return;
    }
    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (delta === 0) {
      return;
    }
    const dir = delta > 0 ? 1 : -1;
    const canMove = dir > 0 ? this.canNext() : this.canPrev();
    if (!canMove) {
      // En el extremo no se secuestra la rueda: la página sigue scrolleando.
      return;
    }
    event.preventDefault();
    const now = Date.now();
    this.wheelAccum += delta;
    if (now - this.lastStepAt < WHEEL_COOLDOWN || Math.abs(this.wheelAccum) < WHEEL_THRESHOLD) {
      return;
    }
    this.wheelAccum = 0;
    this.lastStepAt = now;
    this.step(dir);
  }

  protected onKey(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        this.step(-1);
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        this.step(1);
        break;
      case 'Home':
        event.preventDefault();
        this.select(0);
        break;
      case 'End':
        event.preventDefault();
        this.select(this.items().length - 1);
        break;
      default:
        break;
    }
  }

  private announceIndex(index: number): void {
    const total = this.items().length;
    const format = this.positionLabel();
    this.announce.set(format ? format(index + 1, total) : `${index + 1} / ${total}`);
  }

  private clamp(value: number, length: number): number {
    if (length === 0) {
      return 0;
    }
    return Math.min(Math.max(value, 0), length - 1);
  }

  /** Enfoca la pista (lo usa la pantalla al cambiar de filtro). */
  focus(): void {
    if (this.browser) {
      this.stage()?.nativeElement.focus({ preventScroll: true });
    }
  }
}

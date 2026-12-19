import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  PLATFORM_ID,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

const MOBILE_BREAKPOINT = 1100;
const STORAGE_PREFIX = 'synappta:split:';
const DEFAULT_GAP = 16;

/**
 * Hace redimensionable un layout de dos columnas (el shell de Herramientas).
 * Inserta un gutter entre los dos primeros hijos, ajusta el ancho de la
 * primera columna y persiste el tamaño por ruta en localStorage.
 *
 * Uso: `<div class="studio-shell" appSplitResizable>…</div>`.
 * En pantallas angostas (≤1100px) el gutter se oculta y el layout vuelve a su
 * media query original.
 */
@Directive({
  selector: '[appSplitResizable]',
  host: { class: 'app-split-shell' },
})
export class SplitResizableDirective implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  /** Ancho mínimo de la columna izquierda, en px. */
  readonly minLeft = input(260);
  /** Ancho mínimo de la columna derecha, en px. */
  readonly minRight = input(320);
  /** Clave de persistencia; por defecto usa la ruta actual. */
  readonly persistKey = input<string | null>(null);

  private gutter: HTMLElement | null = null;
  private leftWidth = 340;
  private initialWidth = 340;
  private cleanupFns: (() => void)[] = [];

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const shell = this.host.nativeElement;
    const children = Array.from(shell.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement,
    );
    if (children.length < 2) {
      return;
    }
    this.initialWidth = this.measureLeft(shell);
    this.leftWidth = this.readWidth() ?? this.initialWidth;
    this.gutter = this.createGutter();
    shell.appendChild(this.gutter);
    this.applyWidth();
    this.bindEvents();
    this.destroyRef.onDestroy(() => this.cleanup());
  }

  private createGutter(): HTMLElement {
    const gutter = document.createElement('div');
    gutter.className = 'app-split-gutter';
    gutter.tabIndex = 0;
    gutter.setAttribute('role', 'separator');
    gutter.setAttribute('aria-orientation', 'vertical');
    gutter.setAttribute('aria-label', this.translate.instant('APP.RESIZE_PANEL'));
    gutter.addEventListener('pointerdown', (event) => this.onPointerDown(event, gutter));
    gutter.addEventListener('keydown', (event) => this.onKeyDown(event));
    gutter.addEventListener('dblclick', () => this.resetWidth());
    return gutter;
  }

  private bindEvents(): void {
    const onResize = (): void => this.applyWidth();
    window.addEventListener('resize', onResize, { passive: true });
    this.cleanupFns.push(() => window.removeEventListener('resize', onResize));
  }

  private onPointerDown(event: PointerEvent, gutter: HTMLElement): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = this.leftWidth;
    try {
      gutter.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / navegadores sin captura: se sigue con listeners.
    }
    const onMove = (move: PointerEvent): void => {
      this.setWidth(startWidth + (move.clientX - startX));
    };
    const onUp = (): void => {
      gutter.removeEventListener('pointermove', onMove);
      gutter.removeEventListener('pointerup', onUp);
      gutter.removeEventListener('pointercancel', onUp);
      this.persistWidth();
    };
    gutter.addEventListener('pointermove', onMove);
    gutter.addEventListener('pointerup', onUp);
    gutter.addEventListener('pointercancel', onUp);
  }

  private onKeyDown(event: KeyboardEvent): void {
    const step = event.shiftKey ? 48 : 12;
    if (event.key === 'ArrowLeft') {
      this.setWidth(this.leftWidth - step);
    } else if (event.key === 'ArrowRight') {
      this.setWidth(this.leftWidth + step);
    } else if (event.key === 'Home') {
      this.resetWidth();
    } else {
      return;
    }
    event.preventDefault();
    this.persistWidth();
  }

  private resetWidth(): void {
    this.setWidth(this.initialWidth);
    this.persistWidth();
  }

  private setWidth(width: number): void {
    this.leftWidth = this.clamp(width);
    this.applyWidth();
  }

  private applyWidth(): void {
    const shell = this.host.nativeElement;
    const gutter = this.gutter;
    if (!gutter) {
      return;
    }
    if (window.innerWidth <= MOBILE_BREAKPOINT) {
      shell.style.removeProperty('grid-template-columns');
      gutter.hidden = true;
      return;
    }
    gutter.hidden = false;
    this.leftWidth = this.clamp(this.leftWidth);
    shell.style.gridTemplateColumns = `${this.leftWidth}px minmax(0, 1fr)`;
    gutter.style.left = `${this.leftWidth + this.gap(shell) / 2}px`;
    gutter.setAttribute('aria-valuemin', String(this.minLeft()));
    gutter.setAttribute('aria-valuemax', String(this.maxLeft(shell)));
    gutter.setAttribute('aria-valuenow', String(this.leftWidth));
  }

  private clamp(width: number): number {
    const shell = this.host.nativeElement;
    const max = this.maxLeft(shell);
    return Math.round(Math.min(Math.max(width, this.minLeft()), Math.max(this.minLeft(), max)));
  }

  private maxLeft(shell: HTMLElement): number {
    const available = shell.clientWidth - this.gap(shell) - this.minRight();
    return Math.max(this.minLeft(), Math.min(900, available));
  }

  private gap(shell: HTMLElement): number {
    const value = parseFloat(getComputedStyle(shell).columnGap);
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_GAP;
  }

  private measureLeft(shell: HTMLElement): number {
    const first = shell.firstElementChild as HTMLElement | null;
    const measured = first?.getBoundingClientRect().width ?? 0;
    if (measured > 0) {
      return Math.round(Math.min(measured, 560));
    }
    const computed = getComputedStyle(shell).gridTemplateColumns;
    const parsed = parseFloat(computed.split(' ')[0] ?? '');
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(Math.min(parsed, 560)) : 340;
  }

  private storageKey(): string {
    return STORAGE_PREFIX + (this.persistKey() ?? this.router.url.split('?')[0]);
  }

  private readWidth(): number | null {
    try {
      const raw = localStorage.getItem(this.storageKey());
      if (!raw) {
        return null;
      }
      const value = Number(raw);
      return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
    } catch {
      return null;
    }
  }

  private persistWidth(): void {
    try {
      localStorage.setItem(this.storageKey(), String(this.leftWidth));
    } catch {
      // Almacenamiento no disponible: el ancho vive solo en la sesión.
    }
  }

  private cleanup(): void {
    for (const fn of this.cleanupFns) {
      fn();
    }
    this.cleanupFns = [];
    this.gutter?.remove();
    this.gutter = null;
    this.host.nativeElement.style.removeProperty('grid-template-columns');
  }
}

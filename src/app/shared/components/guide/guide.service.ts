import { computed, Injectable, isDevMode, signal } from '@angular/core';

import { GuideStep } from './guide.types';

/**
 * Estado de la guía contextual de un módulo.
 *
 * Progreso: por ahora en `localStorage` con clave versionada
 * (`synappta.guide.<scope>`, el `scope` incluye la versión: `studio.v1`).
 * Para moverlo al backend basta con reemplazar `readProgress`/`writeProgress`:
 * el resto del servicio no sabe dónde se guarda. `localStorage` no sirve para
 * medir entre equipos, solo para no repetirle el tutorial a la misma persona.
 */
@Injectable({ providedIn: 'root' })
export class GuideService {
  private readonly _steps = signal<GuideStep[]>([]);
  private readonly _index = signal(-1);
  private readonly _scope = signal<string | null>(null);
  private readonly _seen = signal<ReadonlySet<string>>(new Set<string>());
  private readonly seenCache = new Map<string, ReadonlySet<string>>();

  readonly steps = this._steps.asReadonly();
  readonly index = this._index.asReadonly();
  readonly total = computed(() => this._steps().length);
  readonly current = computed<GuideStep | null>(() => this._steps()[this._index()] ?? null);
  readonly active = computed(
    () => this._index() >= 0 && this._index() < this._steps().length,
  );
  /** 1-based para mostrar "2 de 6". */
  readonly humanIndex = computed(() => this._index() + 1);
  readonly seen = this._seen.asReadonly();

  /** Arranca la guía desde el principio (o la reanuda si quedó a medias). */
  start(scope: string, steps: readonly GuideStep[]): void {
    if (!steps.length) return;
    this._scope.set(scope);
    this._steps.set([...steps]);
    this._seen.set(this.readSeen(scope));
    this._index.set(this.firstPendingIndex([...steps], this.readSeen(scope)));
    this.markSeen();
  }

  /** Reabre la guía desde un paso concreto (clic en el checklist). */
  startAt(scope: string, steps: readonly GuideStep[], index: number): void {
    if (!steps.length) return;
    this._scope.set(scope);
    this._steps.set([...steps]);
    this._seen.set(this.readSeen(scope));
    this._index.set(Math.min(Math.max(index, 0), steps.length - 1));
    this.markSeen();
  }

  next(): void {
    const i = this._index();
    if (i < 0) return;
    this.markSeen();
    if (i + 1 >= this._steps().length) {
      this.finish();
      return;
    }
    this._index.set(i + 1);
    this.markSeen();
  }

  /** Cierra la guía sin marcarla como completada. */
  skip(): void {
    this._index.set(-1);
  }

  /** El usuario completó todos los pasos: no vuelve a aparecer sola. */
  private finish(): void {
    const scope = this._scope();
    this._index.set(-1);
    if (scope) this.writeProgress(scope, true);
  }

  /** ¿Este módulo ya vio la guía completa? */
  completed(scope: string): boolean {
    return this.readProgress(scope);
  }

  /** Borra el progreso para volver a verla desde cero. */
  reset(scope: string): void {
    this._seen.set(new Set());
    if (typeof localStorage !== 'undefined') localStorage.removeItem(this.key(scope));
    this._index.set(-1);
  }

  isSeen(id: string): boolean {
    return this._seen().has(id);
  }

  /**
   * ¿El paso ya está cumplido? (para el checklist)
   *
   * Con `scope`, un paso sin predicado (modo, formato, generar) se considera
   * cumplido si quedó registrado en el progreso guardado: así el checklist
   * sigue teniendo sentido después de recargar, cuando las señales de la app
   * volvieron a cero.
   */
  isDone(step: GuideStep, scope?: string): boolean {
    try {
      if (step.done && step.done()) return true;
      if (scope) return this.seenOf(scope).has(step.id);
      return this.isSeen(step.id);
    } catch {
      return false;
    }
  }

  /** Pasos vistos según lo persistido (memoizado por scope). */
  private seenOf(scope: string): ReadonlySet<string> {
    const cached = this.seenCache.get(scope);
    if (cached) return cached;
    const seen = this.readSeen(scope);
    this.seenCache.set(scope, seen);
    return seen;
  }

  private firstPendingIndex(steps: GuideStep[], seen: ReadonlySet<string>): number {
    const i = steps.findIndex((s) => !seen.has(s.id));
    return i === -1 ? 0 : i;
  }

  private markSeen(): void {
    const step = this.current();
    if (!step) return;
    const scope = this._scope();
    if (!scope) return;
    const next = new Set(this._seen());
    if (next.has(step.id)) return;
    next.add(step.id);
    this._seen.set(next);
    this.writeSeen(scope, next);
  }

  // ─── Persistencia (localStorage, versionada por scope) ──────────────
  private key(scope: string): string {
    return `synappta.guide.${scope}`;
  }

  private readProgress(scope: string): boolean {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(this.key(scope)) : null;
      if (!raw) return false;
      return (JSON.parse(raw) as { completed?: boolean }).completed === true;
    } catch (error) {
      if (isDevMode()) console.warn('[guide] no se pudo leer el progreso', error);
      return false;
    }
  }

  private writeProgress(scope: string, completed: boolean): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const prev = this.readSeen(scope);
      localStorage.setItem(
        this.key(scope),
        JSON.stringify({ completed, seen: [...prev] }),
      );
    } catch (error) {
      if (isDevMode()) console.warn('[guide] no se pudo guardar el progreso', error);
    }
  }

  private readSeen(scope: string): ReadonlySet<string> {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(this.key(scope)) : null;
      if (!raw) return new Set<string>();
      const parsed = JSON.parse(raw) as { seen?: string[] };
      return new Set<string>(parsed.seen ?? []);
    } catch {
      return new Set<string>();
    }
  }

  private writeSeen(scope: string, seen: ReadonlySet<string>): void {
    try {
      this.seenCache.set(scope, seen);
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        this.key(scope),
        JSON.stringify({ completed: this.readProgress(scope), seen: [...seen] }),
      );
    } catch {
      /* cuota llena o modo privado: la guía funciona igual, solo se repite */
    }
  }
}

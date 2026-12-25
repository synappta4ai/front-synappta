import { inject, Injectable } from '@angular/core';
import { Observable, of, shareReplay } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { GpuService } from './gpu.service';

/** Cuánto vale la medición de VRAM antes de volver a consultar el back. */
const TTL_MS = 60_000;

/**
 * Capacidad de GPU del tenant para recomendar modelos en los selectores.
 *
 * Expone la VRAM total (MB) de las GPUs emparejadas que están online y no
 * pausadas — la mayor de todas, porque un job puede caer en cualquiera de
 * ellas. Si el tenant no tiene GPUs o el back falla, devuelve `null` y los
 * consumidores degradan a "sin recomendación" (nunca bloquean la UI).
 */
@Injectable({ providedIn: 'root' })
export class GpuCapabilityService {
  private readonly gpuService = inject(GpuService);

  private cached$: Observable<number | null> | null = null;
  private cachedAt = 0;

  /** VRAM total (MB) de la GPU utilizable más capaz; `null` si no hay ninguna. */
  vramMb(): Observable<number | null> {
    const now = Date.now();
    if (!this.cached$ || now - this.cachedAt > TTL_MS) {
      this.cachedAt = now;
      this.cached$ = this.gpuService.listWorkers().pipe(
        catchError(() => of([])),
        switchMap((workers) => {
          const usable = workers.filter((w) => w.online && !w.paused);
          const max = usable.length > 0 ? Math.max(...usable.map((w) => w.vram_total_mb ?? 0)) : 0;
          if (max > 0) return of(max);
          // Sin GPUs emparejadas: el worker central (gRPC) también reporta su
          // VRAM en /worker/status, así el semáforo funciona igual.
          return this.gpuService.workerVramMb().pipe(map((mb) => (mb > 0 ? mb : null)));
        }),
        catchError(() => of(null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.cached$;
  }

  /** Fuerza una re-consulta (p. ej. tras emparejar o pausar una GPU). */
  refresh(): void {
    this.cached$ = null;
    this.cachedAt = 0;
  }
}
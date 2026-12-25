import { inject, Injectable } from '@angular/core';
import { firstValueFrom, map, Observable } from 'rxjs';

import { unwrap } from '@utils/unwrap-api-response';

import {
  BulkDeleteResult,
  DiscardedWorkerModels,
  GpuWorker,
  ManagedWorkerModel,
  PairingCode,
  WorkerModelOperation,
  WorkerStatusInfo,
  WorkerUpdatePayloadResponse,
  WorkerUpdateResponse,
} from '../interfaces/gpu.interface';
import { GpuApiRepository } from '../repositories/gpu-api.repository';

/** Fachada del panel "Tu GPU": lista, emparejamiento y revocación. */
@Injectable({ providedIn: 'root' })
export class GpuService {
  private readonly repository = inject(GpuApiRepository);

  listWorkers(): Observable<GpuWorker[]> {
    return unwrap(this.repository.listWorkers());
  }

  /** Estado del worker central: GPU, VRAM y si está conectado. */
  workerStatus(): Observable<WorkerStatusInfo> {
    return unwrap(this.repository.workerStatus());
  }

  /** VRAM total (MB) que reporta el worker central; 0 si no hay dato. */
  workerVramMb(): Observable<number> {
    return this.workerStatus().pipe(
      map((status) => (status.connected ? status.vram_total_mb ?? 0 : 0)),
    );
  }

  createPairingCode(): Observable<PairingCode> {
    return unwrap(this.repository.createPairingCode());
  }

  revokeWorker(id: string): Observable<null> {
    return unwrap(this.repository.revokeWorker(id));
  }

  /** Modelos + origen: bridge = snapshot solo lectura, sin gestión de pesos. */
  listWorkerModels(): Observable<{ models: ManagedWorkerModel[]; bridge: boolean }> {
    return this.repository.listWorkerModelsResponse().pipe(
      map((resp) => {
        const body = resp.body;
        if (!body || body.success === false) {
          throw new Error(body?.message || 'Request failed');
        }
        return {
          models: body.data ?? [],
          bridge: resp.headers.get('X-Worker-Source') === 'bridge',
        };
      }),
    );
  }

  downloadWorkerModel(key: string): Observable<WorkerModelOperation> {
    return unwrap(this.repository.downloadWorkerModel(key));
  }

  cancelWorkerModelDownload(key: string): Observable<WorkerModelOperation> {
    return unwrap(this.repository.cancelWorkerModelDownload(key));
  }

  deleteWorkerModel(key: string): Observable<WorkerModelOperation> {
    return unwrap(this.repository.deleteWorkerModel(key));
  }

  deleteAllWorkerModels(): Observable<BulkDeleteResult> {
    return unwrap(this.repository.deleteAllWorkerModels());
  }

  /** Modelos descartados del worker (para el botón «Descartados»). */
  listDiscardedWorkerModels(): Observable<DiscardedWorkerModels> {
    return unwrap(this.repository.listDiscardedWorkerModels());
  }

  /** Descarta un modelo: deja de listarse en GPU y en los selectores. */
  discardWorkerModel(key: string): Observable<{ model_name: string; discarded: boolean }> {
    return unwrap(this.repository.discardWorkerModel(key));
  }

  /** Reactiva un modelo descartado. */
  restoreWorkerModel(key: string): Observable<{ model_name: string; discarded: boolean }> {
    return unwrap(this.repository.restoreWorkerModel(key));
  }

  /** Sube el .zip nuevo del worker al back. Devuelve la URL pública del payload. */
  async uploadWorkerUpdatePayload(file: File): Promise<string> {
    const resp = await firstValueFrom(
      this.repository.uploadWorkerUpdatePayload(file),
    );
    if (!resp.success || !resp.data) {
      throw new Error(resp.message || 'No se pudo subir el payload');
    }
    return resp.data.url;
  }

  /** Ordena al worker que se auto-actualice descargando el payload de `url`. */
  async updateWorker(url: string, sha256?: string): Promise<WorkerUpdateResponse> {
    return firstValueFrom(this.repository.updateWorker(url, sha256));
  }

  /** Encola la descarga de un modelo en una GPU emparejada (modo bridge). */
  requestBridgeDownload(workerId: string, key: string): Observable<{ worker_id: string; model_key: string }> {
    return unwrap(this.repository.requestBridgeDownload(workerId, key));
  }

  /** Pide cancelar la descarga en una GPU emparejada (modo bridge). */
  requestBridgeDownloadCancel(
    workerId: string,
    key: string,
  ): Observable<{ worker_id: string; model_key: string }> {
    return unwrap(this.repository.requestBridgeDownloadCancel(workerId, key));
  }

  /** Encola la actualización del worker de una GPU emparejada (modo bridge). */
  requestBridgeUpdate(
    workerId: string,
    url?: string,
    sha256?: string,
  ): Observable<{ worker_id: string; status: string }> {
    return unwrap(this.repository.requestWorkerUpdate(workerId, url, sha256));
  }

  /**
   * SHA-256 del .zip del worker que sirve este front. Sin este hash no se encola
   * una actualización: el agente verifica lo que baja contra él antes de
   * detenerse, que es justamente lo que evita quedarse sin worker.
   */
  async payloadSha256(): Promise<string> {
    const raw = await firstValueFrom(this.repository.workerPayloadSha256());
    const sha = (raw ?? '').trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(sha)) {
      throw new Error('payload sha256 unavailable');
    }
    return sha;
  }

  /** Edita nombre/etiqueta o pausa (drenaje) una GPU emparejada. */
  updateBridgeWorker(
    workerId: string,
    patch: { name?: string; label?: string; paused?: boolean },
  ): Observable<{ worker_id: string }> {
    return unwrap(this.repository.updateBridgeWorker(workerId, patch));
  }

  /** Encola el borrado de pesos en una GPU emparejada (modo bridge). */
  requestBridgeDeletion(workerId: string, key: string): Observable<{ worker_id: string; model_key: string }> {
    return unwrap(this.repository.requestBridgeDeletion(workerId, key));
  }
}

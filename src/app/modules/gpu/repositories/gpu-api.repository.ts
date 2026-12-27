import { HttpClient, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiResponse } from '@interfaces/api.interface';
import { environment } from '@env/environment';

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

/**
 * API del panel "Tu GPU" (back: internal/modules/workerbridge).
 * Los endpoints son del tenant del token JWT; el back aplica RequireRole(1).
 */
@Injectable({ providedIn: 'root' })
export class GpuApiRepository {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.API_URL;

  listWorkers(): Observable<ApiResponse<GpuWorker[]>> {
    return this.http.get<ApiResponse<GpuWorker[]>>(`${this.apiUrl}/gpu/workers`);
  }

  /**
   * Estado en vivo del worker de inferencia (`GET /worker/status`): nombre de
   * la GPU y VRAM total/libre. Es la única fuente de hardware cuando el worker
   * atiende por gRPC y no quedó una fila en `/gpu/workers`.
   */
  workerStatus(): Observable<ApiResponse<WorkerStatusInfo>> {
    return this.http.get<ApiResponse<WorkerStatusInfo>>(`${this.apiUrl}/worker/status`);
  }

  createPairingCode(): Observable<ApiResponse<PairingCode>> {
    return this.http.post<ApiResponse<PairingCode>>(`${this.apiUrl}/gpu/pairing-code`, {});
  }

  revokeWorker(id: string): Observable<ApiResponse<null>> {
    return this.http.delete<ApiResponse<null>>(`${this.apiUrl}/gpu/workers/${id}`);
  }

  /** Respuesta completa: el header X-Worker-Source dice si es central o bridge. */
  listWorkerModelsResponse(): Observable<HttpResponse<ApiResponse<ManagedWorkerModel[]>>> {
    return this.http.get<ApiResponse<ManagedWorkerModel[]>>(`${this.apiUrl}/worker/models`, {
      observe: 'response',
    });
  }

  /** Sube el .zip nuevo del worker al back (se sirve luego vía /outputs). */
  uploadWorkerUpdatePayload(file: File): Observable<ApiResponse<WorkerUpdatePayloadResponse>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<WorkerUpdatePayloadResponse>>(
      `${this.apiUrl}/worker/update-payload`,
      formData,
    );
  }

  /** Ordena al worker que se auto-actualice descargando el payload de `url`. */
  updateWorker(url: string, sha256?: string): Observable<WorkerUpdateResponse> {
    return this.http.post<WorkerUpdateResponse>(`${this.apiUrl}/worker/update`, {
      url,
      sha256,
    });
  }

  downloadWorkerModel(key: string): Observable<ApiResponse<WorkerModelOperation>> {
    const encoded = encodeURIComponent(key);
    return this.http.post<ApiResponse<WorkerModelOperation>>(
      `${this.apiUrl}/worker/models/${encoded}/download`,
      {},
    );
  }

  cancelWorkerModelDownload(key: string): Observable<ApiResponse<WorkerModelOperation>> {
    const encoded = encodeURIComponent(key);
    return this.http.post<ApiResponse<WorkerModelOperation>>(
      `${this.apiUrl}/worker/models/${encoded}/cancel`,
      {},
    );
  }

  deleteWorkerModel(key: string): Observable<ApiResponse<WorkerModelOperation>> {
    const encoded = encodeURIComponent(key);
    return this.http.delete<ApiResponse<WorkerModelOperation>>(
      `${this.apiUrl}/worker/models/${encoded}`,
    );
  }

  deleteAllWorkerModels(): Observable<ApiResponse<BulkDeleteResult>> {
    return this.http.delete<ApiResponse<BulkDeleteResult>>(`${this.apiUrl}/worker/models`);
  }

  /** Modelos descartados: no se listan en /admin/gpu ni en los selectores. */
  listDiscardedWorkerModels(): Observable<ApiResponse<DiscardedWorkerModels>> {
    return this.http.get<ApiResponse<DiscardedWorkerModels>>(`${this.apiUrl}/worker/discarded`);
  }

  /** Descarta un modelo del worker (deja de listarse; los pesos no se tocan). */
  discardWorkerModel(key: string): Observable<ApiResponse<{ model_name: string; discarded: boolean }>> {
    const encoded = encodeURIComponent(key);
    return this.http.put<ApiResponse<{ model_name: string; discarded: boolean }>>(
      `${this.apiUrl}/worker/discarded/${encoded}`,
      {},
    );
  }

  /** Vuelve a activar un modelo descartado. */
  restoreWorkerModel(key: string): Observable<ApiResponse<{ model_name: string; discarded: boolean }>> {
    const encoded = encodeURIComponent(key);
    return this.http.delete<ApiResponse<{ model_name: string; discarded: boolean }>>(
      `${this.apiUrl}/worker/discarded/${encoded}`,
    );
  }

  /**
   * Descarga en una GPU emparejada (modo bridge): el admin la encola y el
   * agente la recoge en el próximo heartbeat (back: workerbridge).
   */
  requestBridgeDownload(workerId: string, key: string): Observable<ApiResponse<{ worker_id: string; model_key: string }>> {
    const encoded = encodeURIComponent(key);
    return this.http.post<ApiResponse<{ worker_id: string; model_key: string }>>(
      `${this.apiUrl}/gpu/workers/${workerId}/models/${encoded}/download`,
      {},
    );
  }

  /**
   * Cancela la descarga en una GPU emparejada (modo bridge): el back saca el
   * pedido de la cola si todavía no arrancó y encola la cancelación; el agente
   * aborta la transferencia en el próximo heartbeat (back: workerbridge).
   */
  requestBridgeDownloadCancel(
    workerId: string,
    key: string,
  ): Observable<ApiResponse<{ worker_id: string; model_key: string }>> {
    const encoded = encodeURIComponent(key);
    return this.http.delete<ApiResponse<{ worker_id: string; model_key: string }>>(
      `${this.apiUrl}/gpu/workers/${workerId}/models/${encoded}/download`,
    );
  }

  /**
   * Actualización de una GPU emparejada: el back encola el pedido con el .zip
   * y el agente lo baja, se reinicia y vuelve con la versión nueva (back:
   * workerbridge).
   */
  requestWorkerUpdate(
    workerId: string,
    url?: string,
    sha256?: string,
  ): Observable<ApiResponse<{ worker_id: string; status: string }>> {
    return this.http.post<ApiResponse<{ worker_id: string; status: string }>>(
      `${this.apiUrl}/gpu/workers/${workerId}/update`,
      { url: url ?? '', sha256: sha256 ?? '' },
    );
  }

  /**
   * SHA-256 del payload del worker que sirve este front. Lo escribe
   * `inference-worker/scripts/build_installer.py` junto al .zip, así el hash y
   * el archivo siempre salen del mismo build.
   */
  workerPayloadSha256(): Observable<string> {
    return this.http.get('assets/worker/synapta-worker.sha256', { responseType: 'text' });
  }

  /**
   * Administra una GPU emparejada sin desemparejarla: nombre y etiqueta
   * editables y pausa (drenaje). El back aplica sólo los campos presentes
   * (back: workerbridge).
   */
  updateBridgeWorker(
    workerId: string,
    patch: { name?: string; label?: string; paused?: boolean },
  ): Observable<ApiResponse<{ worker_id: string }>> {
    return this.http.patch<ApiResponse<{ worker_id: string }>>(
      `${this.apiUrl}/gpu/workers/${workerId}`,
      patch,
    );
  }

  /**
   * Borrado en una GPU emparejada (modo bridge): el back lo encola y el agente
   * borra los pesos en el próximo heartbeat (back: workerbridge).
   */
  requestBridgeDeletion(workerId: string, key: string): Observable<ApiResponse<{ worker_id: string; model_key: string }>> {
    const encoded = encodeURIComponent(key);
    return this.http.delete<ApiResponse<{ worker_id: string; model_key: string }>>(
      `${this.apiUrl}/gpu/workers/${workerId}/models/${encoded}`,
    );
  }
}

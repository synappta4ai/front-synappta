import { inject, Injectable } from '@angular/core';
import { HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';

import { unwrap } from '@utils/unwrap-api-response';

import { MasterModelPref, MasterPrefsView } from '@modules/agency/interfaces';
import {
  Budget,
  BudgetAlertRule,
  BudgetCharge,
  BudgetMovementsResponse,
  CostRecoveryTrace,
  NotificationChannel,
  CreateBudgetRequest,
  CreateTenantMemberRequest,
  CreateTenantRequest,
  GeneratedImagesPage,
  GeneratedVideosPage,
  PermissionDef,
  PlatformUser,
  ServerCommunicationLog,
  ServerCommsFilters,
  ServerCommsPage,
  Tenant,
  TenantCredential,
  TenantMember,
  TenantModel,
  TenantStorageConfig,
  TenantStorageConfigRequest,
  TenantUser,
  UpdateBudgetRequest,
  UpdateTenantPermissionsRequest,
  UpsertTenantCredentialRequest,
  WorkerArtifact,
  WorkerModel,
  WorkerModelState,
  WorkerStatus,
} from '../interfaces';
import { AdminApiRepository } from '../repositories';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly adminApiRepository = inject(AdminApiRepository);

  listTenants(): Observable<Tenant[]> {
    return unwrap(this.adminApiRepository.listTenants());
  }

  // ─── Presupuestos ─────────────────────────────────────────────

  listBudgets(): Observable<Budget[]> {
    return unwrap(this.adminApiRepository.listBudgets());
  }

  listAvailableBudgets(): Observable<Budget[]> {
    return unwrap(this.adminApiRepository.listAvailableBudgets());
  }

  listMyBudgets(): Observable<Budget[]> {
    return unwrap(this.adminApiRepository.listMyBudgets());
  }

  createBudget(payload: CreateBudgetRequest): Observable<Budget> {
    return unwrap(this.adminApiRepository.createBudget(payload));
  }

  updateBudget(id: string, payload: UpdateBudgetRequest): Observable<Budget> {
    return unwrap(this.adminApiRepository.updateBudget(id, payload));
  }

  allocateBudget(id: string, amountUsd: number, reason: string): Observable<Budget> {
    return unwrap(this.adminApiRepository.allocateBudget(id, amountUsd, reason));
  }

  transferBudget(id: string, toBudgetId: string, amountUsd: number, reason: string): Observable<null> {
    return unwrap(this.adminApiRepository.transferBudget(id, toBudgetId, amountUsd, reason));
  }

  adjustBudget(id: string, amountUsd: number, reason: string): Observable<Budget> {
    return unwrap(this.adminApiRepository.adjustBudget(id, amountUsd, reason));
  }

  getBudgetMovements(id: string): Observable<BudgetMovementsResponse> {
    return unwrap(this.adminApiRepository.getBudgetMovements(id));
  }

  getBudgetCharges(id: string): Observable<BudgetCharge[]> {
    return unwrap(this.adminApiRepository.getBudgetCharges(id));
  }

  getBudgetChargesByTasks(taskIds: string[]): Observable<BudgetCharge[]> {
    return unwrap(this.adminApiRepository.getBudgetChargesByTasks(taskIds));
  }

  listBudgetAlertRules(id: string): Observable<BudgetAlertRule[]> {
    return unwrap(this.adminApiRepository.listBudgetAlertRules(id));
  }

  createBudgetAlertRule(id: string, thresholdPct: number, channel = ''): Observable<BudgetAlertRule> {
    return unwrap(this.adminApiRepository.createBudgetAlertRule(id, thresholdPct, channel));
  }

  listNotificationChannels(): Observable<NotificationChannel[]> {
    return unwrap(this.adminApiRepository.listNotificationChannels());
  }

  deleteBudgetAlertRule(id: string, ruleId: string): Observable<null> {
    return unwrap(this.adminApiRepository.deleteBudgetAlertRule(id, ruleId));
  }

  createTenant(payload: CreateTenantRequest): Observable<Tenant> {
    return unwrap(this.adminApiRepository.createTenant(payload));
  }

  deactivateTenant(id: number): Observable<null> {
    return unwrap(this.adminApiRepository.deactivateTenant(id));
  }

  updateTenantPermissions(
    id: number,
    permissions: string[],
  ): Observable<{ permissions: string[] }> {
    return unwrap(this.adminApiRepository.updateTenantPermissions(id, { permissions }));
  }

  // ─── Per-tenant models & credentials (platform superadmin) ───

  listTenantModels(id: number): Observable<TenantModel[]> {
    return unwrap(this.adminApiRepository.listTenantModels(id));
  }

  listTenantCredentials(id: number): Observable<TenantCredential[]> {
    return unwrap(this.adminApiRepository.listTenantCredentials(id));
  }

  upsertTenantCredential(
    id: number,
    payload: UpsertTenantCredentialRequest,
  ): Observable<TenantCredential> {
    return unwrap(this.adminApiRepository.upsertTenantCredential(id, payload));
  }

  deleteTenantCredential(id: number, provider: string): Observable<null> {
    return unwrap(this.adminApiRepository.deleteTenantCredential(id, provider));
  }

  // ─── Maestro del catálogo (platform superadmin, vale para todos) ───

  getMasterModelPrefs(): Observable<MasterPrefsView> {
    return unwrap(this.adminApiRepository.getMasterModelPrefs());
  }

  upsertMasterModelPrefs(prefs: MasterModelPref[]): Observable<MasterPrefsView> {
    return unwrap(this.adminApiRepository.upsertMasterModelPrefs(prefs));
  }

  /** Descarga el archivo de exportación de credenciales (secretos en claro). */
  exportTenantCredentials(id: number): Observable<HttpResponse<Blob>> {
    return this.adminApiRepository.exportTenantCredentials(id);
  }

  /** Importa credenciales desde el archivo de exportación. */
  importTenantCredentials(id: number, file: File): Observable<{ imported: number }> {
    return unwrap(this.adminApiRepository.importTenantCredentials(id, file));
  }

  // ─── Per-tenant object storage (platform superadmin) ───

  getTenantStorage(id: number): Observable<TenantStorageConfig> {
    return unwrap(this.adminApiRepository.getTenantStorage(id));
  }

  saveTenantStorage(
    id: number,
    payload: TenantStorageConfigRequest,
  ): Observable<TenantStorageConfig> {
    return unwrap(this.adminApiRepository.saveTenantStorage(id, payload));
  }

  deleteTenantStorage(id: number): Observable<null> {
    return unwrap(this.adminApiRepository.deleteTenantStorage(id));
  }

  listTenantUsers(id: number): Observable<TenantUser[]> {
    return unwrap(this.adminApiRepository.listTenantUsers(id));
  }

  // ─── Per-tenant user management (platform superadmin) ───

  listTenantMembers(id: number): Observable<TenantMember[]> {
    return unwrap(this.adminApiRepository.listTenantMembers(id));
  }

  createTenantMember(id: number, payload: CreateTenantMemberRequest): Observable<TenantMember> {
    return unwrap(this.adminApiRepository.createTenantMember(id, payload));
  }

  updateTenantMemberRole(
    tenantId: number,
    userId: number,
    roleLevel: number,
  ): Observable<{ role_level: number; role_name: string }> {
    return unwrap(this.adminApiRepository.updateTenantMemberRole(tenantId, userId, roleLevel));
  }

  updateTenantMemberPermissions(
    tenantId: number,
    userId: number,
    permissions: string[],
  ): Observable<{ permissions: string[] }> {
    return unwrap(
      this.adminApiRepository.updateTenantMemberPermissions(tenantId, userId, permissions),
    );
  }

  removeTenantMember(tenantId: number, userId: number): Observable<null> {
    return unwrap(this.adminApiRepository.removeTenantMember(tenantId, userId));
  }

  listPlatformUsers(q?: string): Observable<PlatformUser[]> {
    return unwrap(this.adminApiRepository.listPlatformUsers(q));
  }

  listPermissionCatalog(): Observable<PermissionDef[]> {
    return unwrap(this.adminApiRepository.listPermissionCatalog());
  }

  listServerComms(
    page = 1,
    limit = 20,
    filters: ServerCommsFilters = {},
    tenantSlug?: string,
  ): Observable<ServerCommsPage> {
    return unwrap(this.adminApiRepository.listServerComms(page, limit, filters, tenantSlug));
  }

  getServerComm(id: string, tenantSlug?: string): Observable<ServerCommunicationLog> {
    return unwrap(this.adminApiRepository.getServerComm(id, tenantSlug));
  }

  /** Recupera el costo de una petición y devuelve la traza de diagnóstico. */
  recoverServerCommCost(
    id: string,
    preference: 'provider' | 'calculator' = 'provider',
    tenantSlug?: string,
  ): Observable<CostRecoveryTrace> {
    return unwrap(this.adminApiRepository.recoverServerCommCost(id, preference, tenantSlug));
  }

  listGeneratedVideos(
    page = 1,
    limit = 20,
    eventId?: string,
    tenantSlug?: string,
  ): Observable<GeneratedVideosPage> {
    return unwrap(this.adminApiRepository.listGeneratedVideos(page, limit, eventId, tenantSlug));
  }

  /** Papelera: generaciones borradas hace menos de 30 días. */
  listTrashLogs(
    page = 1,
    limit = 20,
    resourceType?: string,
    tenantSlug?: string,
  ): Observable<GeneratedVideosPage> {
    return unwrap(
      this.adminApiRepository.listTrashLogs(page, limit, resourceType, tenantSlug),
    );
  }

  trashGenerationLog(id: string, tenantSlug?: string): Observable<{ message: string }> {
    return unwrap(this.adminApiRepository.trashGenerationLog(id, tenantSlug));
  }

  restoreGenerationLog(id: string, tenantSlug?: string): Observable<{ message: string }> {
    return unwrap(this.adminApiRepository.restoreGenerationLog(id, tenantSlug));
  }

  deleteGenerationLogPermanent(id: string, tenantSlug?: string): Observable<{ message: string }> {
    return unwrap(this.adminApiRepository.deleteGenerationLogPermanent(id, tenantSlug));
  }

  listGeneratedImages(
    page = 1,
    limit = 20,
    eventId?: string,
    tenantSlug?: string,
  ): Observable<GeneratedImagesPage> {
    return unwrap(this.adminApiRepository.listGeneratedImages(page, limit, eventId, tenantSlug));
  }

  // ─── Inference worker: model weight management ────────────────────────

  workerStatus(): Observable<WorkerStatus> {
    return unwrap(this.adminApiRepository.workerStatus());
  }

  listWorkerModels(): Observable<WorkerModel[]> {
    return unwrap(this.adminApiRepository.listWorkerModels());
  }

  downloadWorkerModel(key: string, cancel = false): Observable<WorkerModelState> {
    return unwrap(this.adminApiRepository.downloadWorkerModel(key, cancel));
  }

  cancelWorkerModelDownload(key: string): Observable<WorkerModelState> {
    return unwrap(this.adminApiRepository.cancelWorkerModelDownload(key));
  }

  deleteWorkerModel(key: string): Observable<WorkerModelState> {
    return unwrap(this.adminApiRepository.deleteWorkerModel(key));
  }

  // ─── Inference worker: artifacts ──────────────────────────────────────

  listWorkerArtifacts(): Observable<WorkerArtifact[]> {
    return unwrap(this.adminApiRepository.listWorkerArtifacts());
  }

  deleteWorkerArtifact(name: string): Observable<{ deleted: string; ok: boolean }> {
    return unwrap(this.adminApiRepository.deleteWorkerArtifact(name));
  }
}

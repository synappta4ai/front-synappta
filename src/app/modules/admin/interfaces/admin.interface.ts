export interface Tenant {
  id: number;
  slug: string;
  name: string;
  active: boolean;
  /** Permisos base de la empresa: aplican a todos sus usuarios. */
  permissions: string[];
  created_at: string;
  updated_at: string;
}

export interface CreateTenantRequest {
  name: string;
  slug: string;
}

export type CredentialProviderType =
  | 'byteplus'
  | 'gemini'
  | 'anthropic'
  | 'higgsfield'
  | 'openrouter'
  /** MuAPI: API agregadora de video (Veo, Kling, Wan, Sora…). El tenant trae
   *  su propia key y los modelos se llaman muapi/<model-id>. */
  | 'muapi'
  /** Servidores OpenAI-compatibles del propio tenant (Ollama, LM Studio):
   *  no llevan API key, solo base URL, y sus modelos se descubren en vivo. */
  | 'ollama'
  | 'lmstudio'
  /** Nubes de inferencia hospedadas: el tenant trae su API key y el catálogo
   *  lista en vivo los modelos que esa key alcanza. RunPod suma el id de su
   *  serverless endpoint (un endpoint = un modelo: runpod/<endpoint-id>). */
  | 'runpod'
  | 'together'
  | 'deepinfra'
  | 'gmi'
  | 'baseten'
  | 'vultr'
  | 'digitalocean'
  | 'coreweave';

/** Modelo del catálogo anotado con el estado de credenciales del tenant. */
export interface TenantModel {
  name: string;
  display_name: string | null;
  modality: 'video' | 'image' | 'text';
  generator: string;
  credential_provider: CredentialProviderType;
  base_url: string;
  endpoint: string;
  gallery_sync: boolean;
  defaults: {
    ratios?: string[];
    resolutions?: string[];
    durations?: number[];
  };
  credential_configured: boolean;
}

/** Canal de notificación del tenant (la URL secreta viaja enmascarada). */
export interface NotificationChannel {
  id: string;
  name: string;
  service: string;
  url_mask: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

/** Dispositivo con push suscripto (vista admin: sin secretos push). */
export interface PushDevice {
  id: string;
  user_id: number;
  user_display_name: string;
  user_agent: string;
  endpoint_host: string;
  created_at: string;
}

/** Alta/edición de canal: url vacía conserva el secreto guardado. */
export interface NotificationChannelRequest {
  name?: string;
  service?: string;
  url?: string;
  enabled?: boolean;
}

/** Credencial enmascarada (nunca devuelve secretos). */
export interface TenantCredential {
  id: string;
  provider: CredentialProviderType;
  display_name?: string;
  access_key_id: string;
  api_key_mask: string;
  endpoint: string;
  base_url: string;
  extra?: string;
  created_at: string;
  updated_at: string;
}

export interface UpsertTenantCredentialRequest {
  provider: CredentialProviderType;
  display_name?: string;
  access_key_id?: string;
  secret_access_key?: string;
  api_key?: string;
  endpoint?: string;
  base_url?: string;
  extra?: string;
}

/** Una credencial dentro del archivo de exportación (secretos en claro). */
export interface ExportedCredential {
  provider: CredentialProviderType;
  display_name?: string;
  access_key_id?: string;
  secret_access_key?: string;
  api_key?: string;
  endpoint?: string;
  base_url?: string;
  extra?: string;
}

/** Formato de archivo para exportar/importar credenciales de un tenant. */
export interface CredentialsExport {
  version: number;
  exported_at: string;
  credentials: ExportedCredential[];
}

/** Usuario miembro de un tenant. */
export interface TenantUser {
  id: number;
  username: string;
  name: string;
  surname: string;
  user_name: string;
  email: string;
  role_level: number;
  role_name: string;
  active: boolean;
}

/** Miembro de un tenant con su rol de membresía y permisos. */
export interface TenantMember {
  id: number;
  username: string;
  name: string;
  surname: string;
  user_name: string;
  email: string;
  active: boolean;
  role_level: number;
  role_name: string;
  permissions: string[];
}

/** Reemplazo de los permisos base de una empresa (heredados por sus usuarios). */
export interface UpdateTenantPermissionsRequest {
  permissions: string[];
}

/** Entrada del catálogo de permisos del back. */
export interface PermissionDef {
  key: string;
  label: string;
}

/** Usuario global (para adjuntar uno existente a un tenant). */
export interface PlatformUser {
  id: number;
  username: string;
  name: string;
  surname: string;
  email: string;
  active: boolean;
}

export interface CreateTenantMemberRequest {
  /** Adjuntar un usuario existente (si se define, ignora username/password). */
  user_id?: number;
  username?: string;
  password?: string;
  name?: string;
  surname?: string;
  user_name?: string;
  email?: string;
  role_level?: number;
  permissions?: string[];
}

/** Traza de una comunicación con una API externa (auditada). */
export interface ServerCommunicationLog {
  id: string;
  task_id: string;
  model_name: string;
  endpoint: string;
  method: string;
  /** "generate" = envío de la generación, "estimate" = gasto estimado por el proveedor, "poll" = última respuesta del polling. */
  phase?: string;
  /** Cuántas llamadas de polling se acumularon para esta tarea. */
  poll_count: number;
  /** Momento del envío (común a ambas fases de la tarea). */
  started_at?: string;
  /** Momento del último poll terminal (solo fase polling). */
  finished_at?: string;
  /** Milisegundos entre el envío y la respuesta final (fase polling). */
  total_duration_ms: number;
  request_body?: string;
  response_body?: string;
  /** La lista trae preview (4k): true = pedir el texto completo por id. */
  request_truncated?: boolean;
  response_truncated?: boolean;
  status_code: number;
  duration_ms: number;
  error_message?: string;
  // Audit
  user_id: number;
  username: string;
  tenant_slug: string;
  credential_provider: string;
  api_key_mask: string;
  access_key_mask: string;
  secret_key_mask: string;
  auth_type: string;
  created_at: string;
}

export interface ServerCommsPage {
  logs: ServerCommunicationLog[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

/** Filtros de la lista de comunicaciones (los vacíos no viajan al back). */
export interface ServerCommsFilters {
  task_id?: string;
  provider?: string;
  /** "ok" = 2xx, "error" = sin respuesta (0) o >= 400. */
  status?: string;
  username?: string;
  /** Día ISO (YYYY-MM-DD), inclusivo. */
  date_from?: string;
  date_to?: string;
}

/** Gasto guardado de una generación (antes y después del recupero). */
export interface CostRecoveryRow {
  estimated_cost: number;
  cost_credits: number;
  cost_source: string;
}

/** Un paso de la recuperación con el endpoint, payload y respuesta usados. */
export interface CostRecoveryStep {
  key: string;
  method?: string;
  endpoint?: string;
  request_body?: string;
  status_code?: number;
  response_body?: string;
  credits?: number;
  usd?: number;
  found: boolean;
  note?: string;
  duration_ms?: number;
}

/** Traza completa del recupero de costo de una petición. */
export interface CostRecoveryTrace {
  task_id: string;
  model_name: string;
  provider: string;
  generator: string;
  before: CostRecoveryRow;
  after: CostRecoveryRow;
  applied: boolean;
  /** provider_estimate | calculator | api_response | none. */
  decision: string;
  reason: string;
  steps: CostRecoveryStep[];
}

// ─── Worker model management (inference worker) ────────────────────────

/** Estado de descarga de un modelo en el worker. */
export interface WorkerModelState {
  key: string;
  state: 'idle' | 'downloading' | 'ready' | 'failed' | 'cancelled' | 'deleted';
  progress: number;
  bytes_downloaded: number;
  total_bytes: number;
  error: string;
}

/** Modelo del worker con su estado de descarga y ubicación en disco. */
export interface WorkerModel {
  key: string;
  label: string;
  mode: 'image' | 'video' | 'tts' | 'audio';
  engine: 'diffusers' | 'v1_bridge' | 'mock';
  pipeline: string;
  repo: string | null;
  steps: number;
  vram_gb: number;
  family: string;
  available: boolean;
  downloaded: boolean;
  downloading: boolean;
  download_percent: number;
  size_bytes: number;
  download_error: string | null;
  download_path: string | null;
  notes: string | null;
}

/** Estado en vivo del worker de inferencia (`GET /worker/status`). */
export interface WorkerStatus {
  configured: boolean;
  connected: boolean;
  device_name?: string;
  cuda_available: boolean;
  model_count: number;
}

/** Artefacto generado expuesto por el artifact server del worker. */
export interface WorkerArtifact {
  name: string;
  size_bytes: number;
}

// ─── Generated videos gallery ────────────────────────────────

/** Output file of a generation (server-relative or absolute URL). */
export interface GenerationOutput {
  url: string;
  localUrl?: string;
  type: string;
}

/** One completed generation with its project/piece/user context. */
export interface GeneratedMedia {
  id: string;
  task_id: string;
  model_name: string;
  user_id: number | null;
  event_id: string | null;
  piece_id: string | null;
  piece_code: string | null;
  generation_number: number | null;
  outputs: GenerationOutput[] | null;
  status: string;
  resource_type: string | null;
  usage_tokens: number;
  usage_completion_tokens: number;
  video_duration: number;
  video_resolution: string;
  video_ratio: string;
  video_seed: number;
  video_fps: number;
  progress: number;
  created_at: string;
  /** Solo presente en la papelera: cuándo se mandó a trash. */
  deleted_at?: string;
  // Enriched (LEFT JOIN in the backend)
  event_name: string;
  user_display_name: string;
  piece_name: string;
}

export interface GeneratedVideosPage {
  logs: GeneratedVideo[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  /** Tenant dueño de los datos (visible para superadmin). */
  tenant_slug?: string;
}

export type GeneratedImagesPage = GeneratedVideosPage;
export type GeneratedImage = GeneratedMedia;
export type GeneratedVideo = GeneratedMedia;

/**
 * Bucket (S3/MinIO) del tenant, tal como lo devuelve la API. `configured`
 * false significa que el tenant guarda sus archivos en el disco local.
 * Los secretos nunca llegan en claro: solo la máscara y `has_secret`.
 */
export interface TenantStorageConfig {
  configured: boolean;
  endpoint?: string;
  bucket?: string;
  region?: string;
  public_base?: string;
  enabled: boolean;
  access_key_id?: string;
  has_secret: boolean;
  updated_at?: string;
}

/** Payload para guardar el bucket de un tenant (credenciales cifradas). */
export interface TenantStorageConfigRequest {
  endpoint: string;
  bucket: string;
  region?: string;
  /** Se puede omitir al actualizar: el back conserva la guardada. */
  access_key_id?: string;
  secret_access_key?: string;
  public_base?: string;
  enabled?: boolean;
}

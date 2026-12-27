import type { LookIntensity } from '@shared/components/lighting/lighting-templates';

/** Formato de salida que produce el Prohancer. */
export type ProhancerFormat = 'video' | 'image';

/** Tipo de archivo de un insumo etiquetado. */
export type ProhancerAssetKind = 'image' | 'video' | 'audio';

/** Rol del insumo dentro del prompt (lo que representa para el modelo). */
export type ProhancerAssetRole =
  'person' | 'product' | 'environment' | 'prop' | 'voiceover' | 'music' | 'dialogue' | 'reference';

export interface ProhancerAsset {
  /** Id del archivo subido a la biblioteca. */
  id: string;
  name: string;
  kind: ProhancerAssetKind;
  role: ProhancerAssetRole;
  /** Miniatura o URL para la vista previa (vacía para audio). */
  url: string;
}

export interface ProhancerAssetPayload {
  file_id: string;
  name: string;
  tag: string;
  kind: ProhancerAssetKind;
  role: ProhancerAssetRole;
}

export interface ProhancerPromptOverride {
  index: number;
  look?: string;
  look_id?: string;
  look_intensity?: LookIntensity;
  lighting?: string;
  camera_movements?: string;
}

export interface ProhancerRefineRequest {
  prompt: string;
  format: ProhancerFormat;
  model?: string;
  shot_count?: number;
  cuts_per_shot?: number;
  total_duration_s?: number;
  aspect_ratio?: string;
  target_model?: string;
  assets: ProhancerAssetPayload[];
  look?: string;
  look_id?: string;
  look_intensity?: LookIntensity;
  lighting?: string;
  camera_movements?: string;
  prompt_overrides?: ProhancerPromptOverride[];
  notes?: string;
  /** Instrucción libre del usuario: la mejora que quiere aplicar al prompt. */
  user_instruction?: string;
}

export interface ProhancerPrompt {
  index: number;
  title?: string;
  timecode?: string;
  prompt: string;
}

/** Decisión de dirección de fotografía (look + cámara) que tomó el cerebro DoP por corte. */
export interface ProhancerPick {
  index: number;
  look_id?: string;
  look_intensity?: LookIntensity;
  camera_id?: string;
}

export interface ProhancerTranslateRequest {
  text: string;
  target_language: 'es' | 'en';
  model?: string;
}

export interface ProhancerTranslateResponse {
  text: string;
  model: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    cost_usd?: number;
  };
}

export interface ProhancerRefineResponse {
  text: string;
  format: ProhancerFormat;
  prompts: ProhancerPrompt[];
  /** Look y cámara decididos por el cerebro DoP en cada corte (si los reportó). */
  picks?: ProhancerPick[];
  model: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    cost_usd?: number;
  };
  warnings?: string[];
}

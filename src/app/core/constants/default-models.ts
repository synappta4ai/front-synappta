/**
 * Modelos por defecto de la app (una sola fuente de verdad).
 *
 * Cada constante es una CADENA de preferencia, no un id único: gana el primero
 * que exista en el catálogo del tenant y, si no aparece ninguno, el consumidor
 * cae al primer modelo disponible de su modalidad. Los ids se listan con y sin
 * prefijo de proveedor porque el catálogo expone ambas formas (`gemini-3-pro-
 * image-preview` del proveedor directo y `openrouter/google/...` cuando va por
 * OpenRouter), y el tenant puede tener una o la otra.
 */

/**
 * Imagen: Google primero. Nano Banana Pro (Gemini 3 Pro Image) es el que mejor
 * respeta las referencias — llega a 14 imágenes de entrada, contra 3 del Nano
 * Banana base — y es la base de las hojas de personaje, locaciones y props de
 * los Cerebros. Revisar al añadir un modelo de imagen nuevo de Google.
 */
export const DEFAULT_IMAGE_MODEL_PREFERENCE: readonly string[] = [
  'openrouter/google/gemini-3-pro-image-preview',
  'gemini-3-pro-image-preview',
  'openrouter/google/gemini-3.1-flash-image-preview',
  'gemini-3.1-flash-image-preview',
  'gemini-nano-banana',
];

/** Primer nombre de la cadena: el que se usa cuando se necesita un id suelto. */
export const DEFAULT_IMAGE_MODEL = DEFAULT_IMAGE_MODEL_PREFERENCE[0]!;
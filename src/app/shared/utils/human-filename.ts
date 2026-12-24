/**
 * Nombres de archivo legibles.
 *
 * Los recursos generados se guardan con el nombre que devuelve el proveedor
 * (`hf_20261126_051731_8fe75d0b-1a48-4b43-a6d8-db1c7d9e7fef.png`,
 * `openrouter/google/gemini-3-pro-image-preview`) y ese texto no le dice nada a
 * una persona: no describe el contenido y no se puede recordar.
 *
 * Aquí se decide si un nombre sirve para mostrarlo o si hay que reemplazarlo
 * por una etiqueta humana. El nombre técnico se conserva siempre aparte, en el
 * `title` del elemento, para quien lo necesite.
 */

/** Prefijos y formas típicas de un nombre generado por máquina. */
const MACHINE_NAME = [
  /^hf_\d/i, // higgsfield: hf_20261126_051731_<uuid>
  /^[0-9a-f]{8}-[0-9a-f]{4}-/i, // uuid con guiones
  /^[0-9a-f]{20,}$/i, // hash hexadecimal o base36 largo
  /^\d{8,}_/, // 20261126_...
  /^[a-z0-9]+(\/[a-z0-9.-]+){2,}$/i, // rutas de proveedor: openrouter/google/x
];

/** Separadores que no aportan nada al ojo humano. */
const NOISE = /[_-]+/g;

/**
 * Devuelve un nombre legible, o cadena vacía si el original no dice nada
 * (en ese caso el llamador decide qué etiqueta usar en su lugar).
 */
export function humanFileName(rawName: string | null | undefined): string {
  if (!rawName) {
    return '';
  }

  const withoutExtension = rawName.replace(/\.[a-z0-9]{2,5}$/i, '');

  if (MACHINE_NAME.some((pattern) => pattern.test(withoutExtension))) {
    return '';
  }

  const cleaned = withoutExtension.replace(NOISE, ' ').replace(/\s+/g, ' ').trim();

  // Un nombre de puro número o de una sola letra tampoco aporta.
  if (cleaned.length < 3 || /^\d+$/.test(cleaned)) {
    return '';
  }

  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

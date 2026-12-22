/**
 * Tipos de la guía contextual (onboarding).
 *
 * Un `GuideStep` no es un pop-up suelto: está anclado a un elemento real del DOM
 * (`target`), y se da por cumplido cuando una señal de la app lo dice (`done`).
 * Ese es el punto: si el usuario hace los pasos en otro orden, la guía salta al
 * paso que corresponde en vez de quedar señalando un campo ya lleno.
 */
export type GuidePlacement = 'top' | 'bottom' | 'left' | 'right';

export interface GuideStep {
  /** Identificador estable: se usa para recordar qué pasos ya vio el usuario. */
  id: string;
  /** Selector CSS del elemento ancla (ej. `[data-guide="prompt"]`). */
  target: string;
  /** Clave i18n del título (≤ 40 caracteres en pantalla). */
  titleKey: string;
  /** Clave i18n del cuerpo (una sola idea, ≤ 90 caracteres). */
  bodyKey: string;
  /** Preferencia de posición de la burbuja respecto al ancla. */
  placement?: GuidePlacement;
  /**
   * Predicado de cumplimiento. Se evalúa dentro de un `effect()`, así que
   * cualquier señal que lea queda trackeada y el paso avanza solo.
   * Sin `done`, el paso avanza con el botón.
   */
  done?: () => boolean;
  /** Se ejecuta al entrar al paso (ej. abrir un panel colapsado). */
  onEnter?: () => void;
}

export interface GuideRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

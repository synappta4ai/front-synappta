import type { GuidePlacement, GuideStep } from './guide.types';

/**
 * Fábrica de pasos para las pantallas que no necesitan predicados propios.
 *
 * El Studio arma sus pasos a mano porque cada uno lee señales del componente
 * (`done()`); el resto de los módulos solo necesita anclas y copy, así que las
 * claves i18n se derivan del scope y del id en vez de escribirlas dos veces:
 *
 *   tourSteps('projects.v1', [{ id: 'new', target: '[data-guide="proj-new"]' }])
 *     → titleKey: 'GUIDE_TOUR.PROJECTS_V1.NEW_TITLE'
 *     → bodyKey:  'GUIDE_TOUR.PROJECTS_V1.NEW_BODY'
 *
 * Así una pantalla nueva es una entrada de array + sus dos claves por idioma.
 */
export interface TourStepDef {
  id: string;
  target: string;
  placement?: GuidePlacement;
  done?: () => boolean;
  onEnter?: () => void;
}

export function tourKeyBase(scope: string): string {
  return `GUIDE_TOUR.${scope.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()}`;
}

export function tourSteps(scope: string, defs: readonly TourStepDef[]): GuideStep[] {
  const base = tourKeyBase(scope);
  return defs.map((def) => ({
    id: def.id,
    target: def.target,
    placement: def.placement,
    done: def.done,
    onEnter: def.onEnter,
    titleKey: `${base}.${def.id.toUpperCase()}_TITLE`,
    bodyKey: `${base}.${def.id.toUpperCase()}_BODY`,
  }));
}

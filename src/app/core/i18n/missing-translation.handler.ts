import { Injectable } from '@angular/core';
import {
  MissingTranslationHandler,
  MissingTranslationHandlerParams,
} from '@ngx-translate/core';

/**
 * Red de seguridad de último recurso: si una clave no existe en ninguno de los
 * diccionarios, el usuario **nunca** debe ver la clave técnica cruda
 * (`STUDIO.ERR_LOAD_PROJECTS`) en pantalla.
 *
 * Se distingue una clave de un texto suelto por su forma: las claves de este
 * proyecto son MAYÚSCULAS, dígitos, puntos y guiones bajos, sin espacios ni
 * minúsculas.
 */
const LOOKS_LIKE_KEY = /^[A-Z0-9][A-Z0-9_.]*$/;

@Injectable()
export class AppMissingTranslationHandler implements MissingTranslationHandler {
  handle(params: MissingTranslationHandlerParams): string {
    if (!LOOKS_LIKE_KEY.test(params.key)) {
      return params.key;
    }

    const isEnglish = params.translateService?.getCurrentLang?.() === 'en';
    return isEnglish
      ? 'Something went wrong. Please try again.'
      : 'Algo salió mal. Intenta de nuevo.';
  }
}

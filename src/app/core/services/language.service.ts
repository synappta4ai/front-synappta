import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { catchError, firstValueFrom, of } from 'rxjs';

export type AppLang = 'es' | 'en';

/** Clave de localStorage donde se persiste el idioma elegido. */
const LANG_STORAGE_KEY = 'app-lang';

/** Idioma por defecto cuando no hay preferencia guardada. */
const DEFAULT_LANG: AppLang = 'es';

/**
 * Idioma de la aplicación: estado + persistencia. Única fuente de verdad
 * para el toggle de idioma (theme-panel y layout público).
 */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly platformId = inject(PLATFORM_ID);

  /** Idioma activo (señal reactiva de ngx-translate). */
  readonly currentLang = this.translate.currentLang;

  /**
   * Restaura el idioma persistido y **espera a que el diccionario esté
   * cargado** antes de dejar arrancar la app.
   *
   * Por qué espera: el diccionario se pide por HTTP. Cualquier componente que
   * llame `translate.instant()` antes de que llegue recibe la clave cruda y la
   * pinta tal cual (`STUDIO.ERR_LOAD_PROJECTS` en pantalla). Bloquear el primer
   * render hasta tener el idioma resuelto arregla las ~470 llamadas de una vez.
   */
  init(): Promise<void> {
    const stored = isPlatformBrowser(this.platformId)
      ? localStorage.getItem(LANG_STORAGE_KEY)
      : null;
    const lang: AppLang = stored === 'en' || stored === 'es' ? stored : DEFAULT_LANG;

    // `catchError` evita que un fallo de red o de SSR (donde `./assets/...` no
    // resuelve igual) deje la app en blanco: arranca y el handler de claves
    // faltantes da un texto legible en vez de la clave cruda.
    return firstValueFrom(this.translate.use(lang).pipe(catchError(() => of({})))).then(
      () => undefined,
    );
  }

  /** Cambia el idioma activo y lo persiste para próximas visitas. */
  setLang(lang: AppLang): void {
    this.translate.use(lang).subscribe();
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    }
  }
}

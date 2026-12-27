import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { registerLocaleData } from '@angular/common';
import localeEn from '@angular/common/locales/en';
import localeEs from '@angular/common/locales/es';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TitleStrategy, provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { LanguageService } from '@services/language.service';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';

import { AppTitleStrategy } from '@services/app-title.strategy';
import { authInterceptor } from '@interceptors/auth.interceptor';

import Aura from '@primeuix/themes/aura';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { AppStore, UserSessionStore } from './core/store';
import { GenerationEventsStore } from './core/store/generation.events';
import { AgencyService } from '@modules/agency/services';

import { provideTranslateService, MissingTranslationHandler } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { AppMissingTranslationHandler } from './core/i18n/missing-translation.handler';

// Angular solo trae 'en-US'. Sin registrar 'es', `formatDate(..., 'es')` lanza
// «Missing locale data» y cualquier fecha en español sale en blanco.
registerLocaleData(localeEs, 'es');
registerLocaleData(localeEn, 'en');

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    provideClientHydration(withEventReplay()),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    provideAnimationsAsync(),
    MessageService,
    providePrimeNG({
      theme: {
        preset: Aura,
        options: {
          darkModeSelector: '.dark',
          cssLayer: {
            name: 'primeng',
            order: 'tailwind-base, primeng, tailwind-utilities',
          },
        },
      },
    }),
    provideTranslateService({
      lang: 'es',
      fallbackLang: 'es',
      missingTranslationHandler: {
        provide: MissingTranslationHandler,
        useClass: AppMissingTranslationHandler,
      },
    }),
    provideTranslateHttpLoader({
      prefix: './assets/i18n/',
      suffix: '.json',
    }),
    provideAppInitializer(() => {
      // Idiomas: restaura el idioma persistido en cualquier ruta (incluidas las
      // páginas públicas, que no montan el theme-panel) y ESPERA a que el
      // diccionario esté cargado antes del primer render.
      return inject(LanguageService).init();
    }),
    provideAppInitializer(async () => {
      // All inject() calls stay synchronous: after the first await the
      // injection context is gone (NG0203) and the call would throw.
      const sessionStore = inject(UserSessionStore);
      const appStore = inject(AppStore);
      const eventsStore = inject(GenerationEventsStore);
      await sessionStore.init();
      await appStore.init();

      // Take-reel hydration: restore recent generations after a reload so the
      // studio queue/reel survive F5. Skipped for anonymous sessions — no
      // useless API calls (or bootstrap delay) on the public pages.
      if (sessionStore.isLoggedIn()) {
        try {
          console.log('init eventsStore', { sessionStore: sessionStore.isLoggedIn() });

          await eventsStore.hydrate();
        } catch (error) {
          console.error('Error hydrating generation events:', error);
        }
        return;
      }
    }),
  ],
};

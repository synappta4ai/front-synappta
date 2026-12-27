import { bootstrapApplication } from '@angular/platform-browser';
import { ErrorHandler } from '@angular/core';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { environment } from './environments/environment';

// Sentry pesa ~130 kB y no hace falta antes del primer render: se carga
// después del bootstrap. Los errores que ocurran mientras tanto se acumulan y
// se envían en cuanto el SDK está listo (no se pierde ninguno).
const sentryModule = import('@sentry/angular');
const pendingErrors: unknown[] = [];

class DeferredSentryErrorHandler implements ErrorHandler {
  handleError(error: unknown): void {
    if (pendingErrors.length < 25) {
      pendingErrors.push(error);
    }
    void sentryModule.then((Senty) => Senty.captureException(error));
    console.error(error);
  }
}

void sentryModule.then((Sentry) => {
  Sentry.init({
  dsn: 'https://b14dff5afbdb4b0b9bf605ee9bb5f414@glitchtip.synappta.cloud/1',
  tracesSampleRate: 0.01,
  tunnel: '/ingest',
  environment: environment.ATMOSPHERE,
});
  for (const error of pendingErrors) {
    Sentry.captureException(error);
  }
  pendingErrors.length = 0;
});

bootstrapApplication(App, {
  ...appConfig,
  providers: [
    ...appConfig.providers,
    { provide: ErrorHandler, useValue: new DeferredSentryErrorHandler() },
  ],
}).catch((err) => console.error(err));

import { Injectable, PLATFORM_ID, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';

import { of, catchError, tap } from 'rxjs';

import { ApiResponse } from '../interfaces/api.interface';
import { environment } from '@env/environment';
import { UserSessionStore } from '@core/store';

/** Preferencia del usuario para ocultar la guía rápida. */
export interface GuidePreferences {
  /** true = la guía rápida queda oculta en toda la app. */
  hidden: boolean;
}

/**
 * La guía no se renderiza hasta que esta preferencia termina de cargar
 * (`loaded`). Si falla la lectura, se muestra por defecto (`hidden = false`).
 */
@Injectable({ providedIn: 'root' })
export class GuidePreferencesService {
  private readonly http = inject(HttpClient);
  private readonly sessionStore = inject(UserSessionStore);
  private readonly platformId = inject(PLATFORM_ID);

  readonly hidden = signal(false);
  readonly loaded = signal(false);

  private loadedForUser = 0;

  private get apiUrl(): string {
    return `${environment.API_URL}/user/preferences/guide`;
  }

  constructor() {
    effect(() => {
      const loggedIn = this.sessionStore.isLoggedIn();
      const userId = this.sessionStore.currentUser()?.id ?? 0;
      if (!isPlatformBrowser(this.platformId) || !loggedIn || !userId) {
        return;
      }
      if (this.loadedForUser === userId) {
        return;
      }
      untracked(() => {
        this.loadedForUser = userId;
        this.load();
      });
    });
  }

  private load(): void {
    this.loaded.set(false);
    this.http
      .get<ApiResponse<GuidePreferences>>(this.apiUrl)
      .pipe(
        tap((res) => {
          this.hidden.set(!!res.data?.hidden);
          this.loaded.set(true);
        }),
        catchError(() => {
          // Sin configuración disponible se mantiene el comportamiento por defecto: visible.
          this.hidden.set(false);
          this.loaded.set(true);
          return of(null);
        }),
      )
      .subscribe();
  }

  setHidden(hidden: boolean): void {
    const prev = this.hidden();
    this.hidden.set(hidden);
    this.http.put<ApiResponse<GuidePreferences>>(this.apiUrl, { hidden }).subscribe({
      error: () => {
        this.hidden.set(prev);
      },
    });
  }
}

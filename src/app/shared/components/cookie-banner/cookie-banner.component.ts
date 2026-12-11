import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  PLATFORM_ID,
  afterRenderEffect,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';

const COOKIE_CONSENT_KEY = 'cookie-consent';

interface CookieConsent {
  readonly necessary: true;
  readonly analytics: boolean;
  readonly marketing: boolean;
}

/**
 * Banner de cookies: informa el uso real (hoy cero cookies, solo
 * almacenamiento funcional) y guarda preferencias granulares para las
 * categorías no esenciales que puedan sumarse a futuro.
 */
@Component({
  selector: 'cookie-banner',
  imports: [FormsModule, RouterLink, Button, Checkbox, TranslatePipe],
  templateUrl: './cookie-banner.component.html',
  styleUrl: './cookie-banner.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CookieBannerComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly visible = signal(false);
  protected readonly expanded = signal(false);
  protected readonly analytics = signal(false);
  protected readonly marketing = signal(false);

  constructor() {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    try {
      if (!localStorage.getItem(COOKIE_CONSENT_KEY)) {
        this.visible.set(true);
      }
    } catch {
      // Sin almacenamiento: no se insiste.
    }

    // Publica el alto del banner en `--consent-h`: los layouts con contenido
    // centrado (login) y el footer reservan ese espacio para que el banner no
    // los tape. El valor se recalcula al expandir/contraer.
    afterRenderEffect(() => {
      const open = this.visible();
      this.expanded(); // dependencia: el alto cambia al expandir
      const root = this.doc.documentElement;
      if (!open) {
        root.style.removeProperty('--consent-h');
        return;
      }
      const el = this.host.nativeElement.querySelector<HTMLElement>('.cookie-banner');
      const height = el ? Math.ceil(el.getBoundingClientRect().height) : 0;
      if (height > 0) {
        root.style.setProperty('--consent-h', `${height + 16}px`);
      }
    });
  }

  protected acceptAll(): void {
    this.analytics.set(true);
    this.marketing.set(true);
    this.save();
  }

  protected acceptNecessary(): void {
    this.analytics.set(false);
    this.marketing.set(false);
    this.save();
  }

  protected saveCustom(): void {
    this.save();
  }

  private save(): void {
    const consent: CookieConsent = {
      necessary: true,
      analytics: this.analytics(),
      marketing: this.marketing(),
    };
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(consent));
    } catch {
      // Sin almacenamiento: igual se oculta en esta sesión.
    }
    this.visible.set(false);
  }
}

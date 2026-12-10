import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgOptimizedImage } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { MenuItem, MenuItemCommandEvent } from 'primeng/api';
import { Menubar } from 'primeng/menubar';
import { Popover } from 'primeng/popover';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { UserSessionStore } from '@core/store/user.session';
import { ServerUrlPipe } from '@core/pipes/server-url.pipe';
import { GenerationBellComponent } from '../generation-bell/generation-bell.component';
import { ThemePanelComponent } from '../theme-panel/theme-panel.component';
import { ProviderBalancesComponent } from '../provider-balances/provider-balances.component';
import { SlidePillDirective } from '../slide-pill/slide-pill.directive';

@Component({
  selector: 'app-nav-bar',
  imports: [
    RouterLink,
    RouterLinkActive,
    NgOptimizedImage,
    ServerUrlPipe,
    GenerationBellComponent,
    ThemePanelComponent,
    ProviderBalancesComponent,
    Menubar,
    Popover,
    SlidePillDirective,
    TranslatePipe,
  ],
  templateUrl: './nav-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavBarComponent {
  private readonly sessionStore = inject(UserSessionStore);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly toolsPopover = viewChild<Popover>('toolsPopover');

  /** Herramientas se resalta como activa en cualquier subruta /tools/*. */
  private readonly toolsRouteActive = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.startsWith('/tools')),
      startWith(this.router.url.startsWith('/tools')),
    ),
    { initialValue: false },
  );

  /** Herramientas del cliente (popover HERRAMIENTAS; se amplía sin tocar el back). */
  protected readonly toolItems = computed(() => {
    this.translate.currentLang();
    const t = (key: string): string => this.translate.instant(key);
    return [
      {
        label: t('TOOLS.POSE_SHEET'),
        description: t('TOOLS.POSE_SHEET_DESC'),
        icon: 'md md-person',
        routerLink: '/tools/pose-sheet',
      },
      {
        label: t('TOOLS.LOCATION'),
        description: t('TOOLS.LOCATION_DESC'),
        icon: 'md md-place',
        routerLink: '/tools/location',
      },
      {
        label: t('TOOLS.STORYBOARD'),
        description: t('TOOLS.STORYBOARD_DESC'),
        icon: 'md md-movie',
        routerLink: '/tools/storyboard',
      },
      {
        label: t('TOOLS.IMAGE_LAB'),
        description: t('TOOLS.IMAGE_LAB_DESC'),
        icon: 'md md-image',
        routerLink: '/tools/image-lab',
      },
      {
        label: t('TOOLS.PROHANCER'),
        description: t('TOOLS.PROHANCER_DESC'),
        icon: 'md md-auto_fix_high',
        routerLink: '/tools/prohancer',
      },
      {
        label: t('TOOLS.EDITOR'),
        description: t('TOOLS.EDITOR_DESC'),
        icon: 'md md-content_cut',
        routerLink: '/tools/editor',
      },
    ];
  });

  /** Foto del usuario para el logo cuadrado del start; null → logo por defecto. */
  protected readonly navAvatarUrl = computed(() => {
    const url = this.sessionStore.currentUser()?.avatar_url;
    return url ? url : null;
  });

  protected readonly menuItems = computed<MenuItem[]>(() => {
    this.translate.currentLang();
    const t = (key: string): string => this.translate.instant(key);
    const roleLevel = this.sessionStore.currentUser()?.role_level;
    const isSuperadmin = roleLevel === 0;
    const isTenantAdmin = roleLevel !== undefined && roleLevel !== null && roleLevel <= 1;

    // Secciones de la consola Admin, agrupadas bajo el menú /admin.
    const adminItems: MenuItem[] = [
      { label: t('ADMIN.CONSOLE.MENU_MODELS'), icon: 'md md-memory', routerLink: '/admin/models' },
      { label: t('ADMIN.CONSOLE.MENU_MASTER'), icon: 'md md-star', routerLink: '/admin/maestro' },
      {
        label: t('ADMIN.CONSOLE.MENU_VIDEOS'),
        icon: 'md md-videocam',
        routerLink: '/admin/videos',
      },
      { label: t('ADMIN.CONSOLE.MENU_IMAGES'), icon: 'md md-image', routerLink: '/admin/imagenes' },
      { label: t('ADMIN.CONSOLE.MENU_LOGS'), icon: 'md md-list', routerLink: '/admin/logs' },
      {
        label: t('ADMIN.CONSOLE.MENU_GPU'),
        icon: 'md md-desktop_windows',
        routerLink: '/admin/gpu',
      },
      { label: t('ADMIN.CONSOLE.MENU_USERS'), icon: 'md md-people', routerLink: '/admin/users' },
      { label: t('ADMIN.CONSOLE.MENU_BUCKET'), icon: 'md md-storage', routerLink: '/admin/bucket' },
      {
        label: t('ADMIN.CONSOLE.MENU_NOTIFICATIONS'),
        icon: 'md md-notifications',
        routerLink: '/admin/notifications',
      },
      { label: t('ADMIN.CONSOLE.MENU_TRASH'), icon: 'md md-delete', routerLink: '/admin/papelera' },
      {
        label: t('ADMIN.CONSOLE.MENU_TENANTS'),
        icon: 'md md-business',
        routerLink: '/admin/tenants',
      },
    ];

    // Sub-items del menú de herramientas (popover HERRAMIENTAS; se amplía sin tocar el back).
    // Nota: solo toolItems alimenta el popover; no duplicar la lista acá.

    return [
      { label: t('APP.ROUTES.AGENCY'), routerLink: '/agency' },
      { label: t('APP.ROUTES.STUDIO'), routerLink: '/studio' },
      { label: t('APP.ROUTES.PROJECTS'), routerLink: '/projects' },
      { label: t('APP.ROUTES.RESOURCES'), routerLink: '/resources' },
      { label: t('APP.ROUTES.MY_GENERATIONS'), routerLink: '/my-generations' },
      {
        label: t('TOOLS.TITLE'),
        // Sin routerLink PrimeNG nunca la marca activa: el resaltado en
        // /tools/* lo pone esta clase (ver CSS .tools-active + pill).
        styleClass: this.toolsRouteActive() ? 'tools-active' : undefined,
        // PrimeNG entrega MenuItemCommandEvent ({ originalEvent, item }), no el
        // evento DOM: el popover necesita el originalEvent para anclarse y no
        // romper su listener de click (TypeError: reading 'contains').
        command: (event: MenuItemCommandEvent) => {
          event.originalEvent?.preventDefault?.();
          this.toggleTools(event.originalEvent);
        },
      },
      {
        label: t('ADMIN.CONSOLE.MENU_TITLE'),
        routerLink: '/admin',
        routerLinkActiveOptions: { exact: false },
        items: adminItems,
      },
    ];
  });

  protected toggleTools(event?: Event): void {
    if (event) {
      event.stopPropagation?.();
      this.toolsPopover()?.toggle(event);
    }
  }

  protected hideTools(): void {
    this.toolsPopover()?.hide();
  }
}

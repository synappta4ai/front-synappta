import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs/operators';
import { MenuItem } from 'primeng/api';
import { Menubar } from 'primeng/menubar';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { UserSessionStore } from '@core/store/user.session';
import { ServerUrlPipe } from '@core/pipes/server-url.pipe';
import { GenerationBellComponent } from '../generation-bell/generation-bell.component';
import { ThemePanelComponent } from '../theme-panel/theme-panel.component';
import { ProviderBalancesComponent } from '../provider-balances/provider-balances.component';
import { SlidePillDirective } from '../slide-pill/slide-pill.directive';

/** Etapa de producción de un flujo (el menú los agrupa por etapa). */
type ToolSection = 'pre' | 'post';

@Component({
  selector: 'app-nav-bar',
  imports: [
    RouterLink,
    NgOptimizedImage,
    ServerUrlPipe,
    GenerationBellComponent,
    ThemePanelComponent,
    ProviderBalancesComponent,
    Menubar,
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

  /** URL actual: decide a qué grupo del menú pertenece la ruta. */
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /**
   * Grupo activo del navbar. No basta con el `routerLink` del ítem: /agency y
   * /tools/* viven DENTRO de Estudio, y sin esta marca ningún ítem de primer
   * nivel quedaba activo — la píldora se quedaba donde estaba y pintaba un
   * segundo destino.
   */
  protected readonly activeGroup = computed<'studio' | 'library' | 'admin' | null>(() => {
    const url = this.currentUrl();
    if (!url) {
      return null;
    }
    if (url.startsWith('/studio') || url.startsWith('/agentes') || url.startsWith('/tools')) {
      return 'studio';
    }
    if (
      url.startsWith('/projects') ||
      url.startsWith('/resources') ||
      url.startsWith('/my-generations')
    ) {
      return 'library';
    }
    if (url.startsWith('/admin')) {
      return 'admin';
    }
    return null;
  });

  /** Herramientas del cliente (submenú CREAR; se amplía sin tocar el back). */
  protected readonly toolItems = computed(() => {
    this.translate.currentLang();
    const t = (key: string): string => this.translate.instant(key);
    return [
      {
        label: t('TOOLS.POSE_SHEET'),
        description: t('TOOLS.POSE_SHEET_DESC'),
        icon: 'md md-person',
        section: 'pre',
        routerLink: '/tools/pose-sheet',
      },
      {
        label: t('TOOLS.LOCATION'),
        description: t('TOOLS.LOCATION_DESC'),
        icon: 'md md-place',
        section: 'pre',
        routerLink: '/tools/location',
      },
      {
        label: t('TOOLS.STORYBOARD'),
        description: t('TOOLS.STORYBOARD_DESC'),
        icon: 'md md-movie',
        section: 'pre',
        routerLink: '/tools/storyboard',
      },
      {
        label: t('TOOLS.IMAGE_LAB'),
        description: t('TOOLS.IMAGE_LAB_DESC'),
        icon: 'md md-image',
        section: 'pre',
        routerLink: '/tools/image-lab',
      },
      {
        label: t('TOOLS.PROHANCER'),
        description: t('TOOLS.PROHANCER_DESC'),
        icon: 'md md-auto_fix_high',
        section: 'pre',
        routerLink: '/tools/prohancer',
      },
      {
        label: t('TOOLS.EDITOR'),
        description: t('TOOLS.EDITOR_DESC'),
        icon: 'md md-content_cut',
        section: 'post',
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

    // Tres destinos, agrupados por lo que el usuario viene a hacer:
    //   Estudio    → producir (video sencillo + agentes + flujos por etapa)
    //   Biblioteca → lo que ya existe (proyectos, recursos, generaciones)
    //   Admin      → configurar el tenant
    // Estudio NO tiene routerLink a propósito: al tocar la etiqueta se abre el
    // desplegable y el usuario elige; si navegara, elegir un agente o una
    // herramienta te dejaba primero dentro del Studio.
    const flows = (section: ToolSection) =>
      this.toolItems()
        .filter((tool) => tool.section === section)
        .map((tool) => ({ label: tool.label, icon: tool.icon, routerLink: tool.routerLink }));

    // El grupo de la ruta actual se marca en el <li> para que la píldora
    // deslizante sepa a qué destino pertenece (slide-pill → activeParentClass).
    const groupClass = (group: 'studio' | 'library' | 'admin'): string =>
      this.activeGroup() === group ? 'nav-group-active' : '';

    return [
      {
        label: t('APP.ROUTES.STUDIO'),
        styleClass: groupClass('studio'),
        items: [
          // Video sencillo = el Studio de siempre (prompt → take). Entra como
          // ítem del desplegable para que la etiqueta "Estudio" solo abra el
          // menú y no arrastre a nadie a la pantalla de generación.
          {
            label: t('SHARED.NAV.SIMPLE_VIDEO'),
            icon: 'md md-videocam',
            routerLink: '/studio',
          },
          { label: t('APP.ROUTES.AGENCY'), icon: 'md md-movie', routerLink: '/agentes' },
          { separator: true },
          // Las etapas se nombran como en un ambiente audiovisual: el público
          // objetivo (agencias y productoras) ya piensa en pre y post.
          { label: t('SHARED.NAV.PRE_PRODUCTION'), items: flows('pre') },
          { label: t('SHARED.NAV.POST_PRODUCTION'), items: flows('post') },
        ],
      },
      {
        label: t('SHARED.NAV.LIBRARY'),
        styleClass: groupClass('library'),
        items: [
          { label: t('APP.ROUTES.PROJECTS'), icon: 'md md-grid_view', routerLink: '/projects' },
          {
            label: t('APP.ROUTES.RESOURCES'),
            icon: 'md md-photo_library',
            routerLink: '/resources',
          },
          {
            label: t('APP.ROUTES.MY_GENERATIONS'),
            icon: 'md md-movie',
            routerLink: '/my-generations',
          },
        ],
      },
      {
        label: t('ADMIN.CONSOLE.MENU_TITLE'),
        routerLink: '/admin',
        styleClass: groupClass('admin'),
        routerLinkActiveOptions: { exact: false },
        items: adminItems,
      },
    ];
  });
}

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { NgOptimizedImage, isPlatformBrowser } from '@angular/common';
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

/** Ruta → rótulo del navbar (indicador de dónde está el usuario). */
interface NavDestination {
  readonly path: string;
  readonly label: string;
  readonly icon: string;
  readonly group: 'studio' | 'library' | 'admin';
}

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
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  /**
   * Barra colapsada: una sola pastilla «Menú» en el centro que despliega los
   * tres destinos. El chip de la izquierda (grupo › herramienta) sigue
   * diciendo dónde está el usuario, así que la pastilla no repite ese dato.
   */
  private readonly menuOpen = signal(false);
  protected readonly menuExpanded = this.menuOpen.asReadonly();

  /**
   * Por debajo de 961 px el `root-list` deja de ser una fila y pasa a ser el
   * panel del hamburguesa: ahí colapsar solo agrega un toque, así que el
   * despliegue progresivo es exclusivo de la barra ancha.
   */
  private readonly wideViewport = signal(true);

  constructor() {
    // jsdom no implementa matchMedia: sin el guard, el spec revienta al crear
    // el componente. Sin soporte se asume barra ancha (comportamiento previo),
    // que es lo que hacía la barra antes de este cambio.
    if (isPlatformBrowser(this.platformId) && typeof window.matchMedia === 'function') {
      const query = window.matchMedia('(min-width: 961px)');
      this.wideViewport.set(query.matches);
      const onViewportChange = (event: MediaQueryListEvent): void => this.wideViewport.set(event.matches);
      query.addEventListener('change', onViewportChange);

      const onDocumentClick = (event: MouseEvent): void => {
        const target = event.target as Node | null;
        if (!this.menuOpen() || !target) {
          return;
        }
        if (!this.hostRef.nativeElement.contains(target)) {
          this.menuOpen.set(false);
        }
      };
      const onKeydown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape' && this.menuOpen()) {
          this.menuOpen.set(false);
        }
      };
      document.addEventListener('click', onDocumentClick);
      document.addEventListener('keydown', onKeydown);

      this.destroyRef.onDestroy(() => {
        query.removeEventListener('change', onViewportChange);
        document.removeEventListener('click', onDocumentClick);
        document.removeEventListener('keydown', onKeydown);
      });
    }

    // Al navegar, la barra vuelve a su estado tranquilo: una sola pastilla.
    effect(() => {
      this.currentUrl();
      this.menuOpen.set(false);
    });
  }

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

  /**
   * Destinos con nombre propio. El navbar los usa para dos cosas: el rótulo de
   * ubicación (junto al logo) y el texto de la píldora del grupo, que pasa de
   * «Estudio» a «Hoja de poses» cuando el usuario está dentro de la herramienta.
   */
  private readonly destinations: readonly NavDestination[] = [
    { path: '/studio', label: 'SHARED.NAV.SIMPLE_VIDEO', icon: 'md md-videocam', group: 'studio' },
    { path: '/agentes', label: 'APP.ROUTES.AGENCY', icon: 'md md-movie', group: 'studio' },
    { path: '/tools/pose-sheet', label: 'TOOLS.POSE_SHEET', icon: 'md md-person', group: 'studio' },
    { path: '/tools/location', label: 'TOOLS.LOCATION', icon: 'md md-place', group: 'studio' },
    { path: '/tools/storyboard', label: 'TOOLS.STORYBOARD', icon: 'md md-movie', group: 'studio' },
    { path: '/tools/image-lab', label: 'TOOLS.IMAGE_LAB', icon: 'md md-image', group: 'studio' },
    { path: '/tools/prohancer', label: 'TOOLS.PROHANCER', icon: 'md md-auto_fix_high', group: 'studio' },
    { path: '/tools/dop', label: 'TOOLS.DOP', icon: 'md md-photo_camera', group: 'studio' },
    { path: '/tools/editor', label: 'TOOLS.EDITOR', icon: 'md md-content_cut', group: 'studio' },
    { path: '/projects', label: 'APP.ROUTES.PROJECTS', icon: 'md md-grid_view', group: 'library' },
    { path: '/resources', label: 'APP.ROUTES.RESOURCES', icon: 'md md-photo_library', group: 'library' },
    {
      path: '/my-generations',
      label: 'APP.ROUTES.MY_GENERATIONS',
      icon: 'md md-movie',
      group: 'library',
    },
    { path: '/admin/models', label: 'ADMIN.CONSOLE.MENU_MODELS', icon: 'md md-memory', group: 'admin' },
    { path: '/admin/maestro', label: 'ADMIN.CONSOLE.MENU_MASTER', icon: 'md md-star', group: 'admin' },
    { path: '/admin/videos', label: 'ADMIN.CONSOLE.MENU_VIDEOS', icon: 'md md-videocam', group: 'admin' },
    { path: '/admin/imagenes', label: 'ADMIN.CONSOLE.MENU_IMAGES', icon: 'md md-image', group: 'admin' },
    { path: '/admin/logs', label: 'ADMIN.CONSOLE.MENU_LOGS', icon: 'md md-list', group: 'admin' },
    { path: '/admin/gpu', label: 'ADMIN.CONSOLE.MENU_GPU', icon: 'md md-desktop_windows', group: 'admin' },
    { path: '/admin/users', label: 'ADMIN.CONSOLE.MENU_USERS', icon: 'md md-people', group: 'admin' },
    { path: '/admin/bucket', label: 'ADMIN.CONSOLE.MENU_BUCKET', icon: 'md md-storage', group: 'admin' },
    { path: '/admin/presupuestos', label: 'ADMIN.CONSOLE.MENU_BUDGETS', icon: 'md md-payments', group: 'admin' },
    {
      path: '/admin/notifications',
      label: 'ADMIN.CONSOLE.MENU_NOTIFICATIONS',
      icon: 'md md-notifications',
      group: 'admin',
    },
    { path: '/admin/papelera', label: 'ADMIN.CONSOLE.MENU_TRASH', icon: 'md md-delete', group: 'admin' },
    { path: '/admin/tenants', label: 'ADMIN.CONSOLE.MENU_TENANTS', icon: 'md md-business', group: 'admin' },
    // Pantallas del admin del tenant que hasta ahora solo existían por URL.
    { path: '/mis-modelos', label: 'TENANT_MODELS.TITLE', icon: 'md md-tune', group: 'admin' },
    { path: '/gpu', label: 'GPU.TITLE', icon: 'md md-computer', group: 'admin' },
  ];

  /** Destino actual (el prefijo más largo que matchee la URL). */
  protected readonly currentDestination = computed<NavDestination | null>(() => {
    const url = this.currentUrl().split('?')[0].split('#')[0];
    if (!url || url === '/') {
      return null;
    }
    let match: NavDestination | null = null;
    for (const destination of this.destinations) {
      const hit = url === destination.path || url.startsWith(`${destination.path}/`);
      if (hit && (!match || destination.path.length > match.path.length)) {
        match = destination;
      }
    }
    return match;
  });

  /** Nombre traducido del destino actual; vacío si la ruta no está mapeada. */
  protected readonly currentName = computed<string>(() => {
    this.translate.currentLang();
    const destination = this.currentDestination();
    return destination ? this.translate.instant(destination.label) : '';
  });

  /** Nombre traducido del grupo activo (Estudio / Biblioteca / Admin). */
  protected readonly currentGroupName = computed<string>(() => {
    this.translate.currentLang();
    switch (this.activeGroup()) {
      case 'studio':
        return this.translate.instant('APP.ROUTES.STUDIO');
      case 'library':
        return this.translate.instant('SHARED.NAV.LIBRARY');
      case 'admin':
        return this.translate.instant('ADMIN.CONSOLE.MENU_TITLE');
      default:
        return '';
    }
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
        label: t('TOOLS.DOP'),
        description: t('TOOLS.DOP_DESC'),
        icon: 'md md-photo_camera',
        section: 'pre',
        routerLink: '/tools/dop',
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
    /** Usuario común: no ve ninguna opción de administración en el menú. */
    const isRegularUser = roleLevel !== undefined && roleLevel !== null && roleLevel > 1;

    // Secciones de la consola Admin, agrupadas bajo el menú /admin.
    const adminItems: MenuItem[] = [
      { label: t('ADMIN.CONSOLE.MENU_MODELS'), icon: 'md md-memory', routerLink: '/admin/models' },
      // Curaduría propia del tenant: hermana de /admin/models, no dentro de ella.
      { label: t('TENANT_MODELS.TITLE'), icon: 'md md-tune', routerLink: '/mis-modelos' },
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
      // Emparejar las máquinas con GPU del equipo (hermana de /admin/gpu).
      { label: t('GPU.TITLE'), icon: 'md md-computer', routerLink: '/gpu' },
      { label: t('ADMIN.CONSOLE.MENU_USERS'), icon: 'md md-people', routerLink: '/admin/users' },
      { label: t('ADMIN.CONSOLE.MENU_BUCKET'), icon: 'md md-storage', routerLink: '/admin/bucket' },
      {
        label: t('ADMIN.CONSOLE.MENU_BUDGETS'),
        icon: 'md md-payments',
        routerLink: '/admin/presupuestos',
      },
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

    // La consola /admin es solo para el superadmin. Un admin de tenant (nivel 1)
    // solo conserva sus pantallas propias. Un usuario común no ve el grupo Admin.
    const visibleAdminItems = isSuperadmin
      ? adminItems
      : adminItems.filter((item) => item.routerLink === '/mis-modelos' || item.routerLink === '/gpu');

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

    // Las pastillas nombran DESTINOS (Estudio / Biblioteca / Admin), nunca la
    // pantalla concreta: eso ya lo dice el chip de la izquierda («Estudio ›
    // Video sencillo»). Repetirlo aquí era el error de UX que había dos veces
    // el mismo dato a 60 px de distancia.
    const destinations: MenuItem[] = [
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
      // Admin, igual que Estudio: la etiqueta abre el submenú y la navegación
      // la elige el usuario. Con routerLink, tocar «Admin» saltaba directo a
      // /admin/models y nunca se veía la lista de secciones.
      ...(isRegularUser
        ? []
        : [
            {
              label: t('ADMIN.CONSOLE.MENU_TITLE'),
              // Sin `routerLink` a propósito, igual que Estudio: tocar la etiqueta
              // debe SOLO desplegar las secciones de la consola y dejar que el
              // usuario elija cuál mirar. Con `routerLink: '/admin'` abría además la
              // consola de una vez, saltándose la elección.
              styleClass: groupClass('admin'),
              items: visibleAdminItems,
            },
          ]),
    ];

    // Barra ancha y menú cerrado = una sola pastilla. En móvil (panel del
    // hamburguesa) los tres destinos van siempre visibles.
    if (!this.wideViewport() || this.menuOpen()) {
      return destinations;
    }

    return [
      {
        label: t('SHARED.NAV.MENU'),
        icon: 'md md-menu',
        styleClass: 'nav-menu-toggle',
        command: () => this.menuOpen.set(true),
      },
    ];
  });
}

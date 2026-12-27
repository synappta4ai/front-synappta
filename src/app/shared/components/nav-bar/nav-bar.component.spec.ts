import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { MenuItem } from 'primeng/api';

import { NavBarComponent } from './nav-bar.component';

/** Acceso de test a signals protegidos. */
interface NavBarInternals {
  menuItems: () => MenuItem[];
}

/** Comodín para que navigateByUrl emita NavigationEnd en rutas inexistentes. */
@Component({ template: '' })
class BlankComponent {}

/**
 * Estructura del menú: la barra ancha arranca con una sola pastilla «Menú» y
 * los tres destinos (Estudio / Biblioteca / Admin) aparecen al tocarla.
 * `provideTranslateService()` sin loader devuelve la key, así que las etiquetas
 * se comparan por su clave i18n.
 */
describe('NavBarComponent menu structure', () => {
  let fixture: ComponentFixture<NavBarComponent>;
  let internals: NavBarInternals;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([{ path: '**', component: BlankComponent }]),
      ],
    });
    // Solo el menú: evita campana, tema y menubar (servicios con back).
    TestBed.overrideComponent(NavBarComponent, {
      set: { template: '', imports: [] },
    });
    fixture = TestBed.createComponent(NavBarComponent);
    internals = fixture.componentInstance as unknown as NavBarInternals;
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  /** Toca la pastilla «Menú» (command del único ítem colapsado). */
  function expand(): void {
    // El effect que colapsa al navegar se ejecuta en el primer detectChanges
    // después del NavigationEnd; si no se vacía antes, deshace la apertura.
    fixture.detectChanges();
    const [toggle] = internals.menuItems();
    toggle.command?.({} as never);
    fixture.detectChanges();
  }

  function labels(): string[] {
    return internals.menuItems().map((item) => item.label ?? '');
  }

  function top(label: string): MenuItem | undefined {
    return internals.menuItems().find((item) => item.label === label);
  }

  /** Grupo por posición: Estudio / Biblioteca / Admin. */
  function group(index: number): MenuItem | undefined {
    return internals.menuItems()[index];
  }

  it('arranca con una sola pastilla «Menú»', () => {
    expect(labels()).toEqual(['SHARED.NAV.MENU']);
    expect(internals.menuItems()[0].styleClass).toBe('nav-menu-toggle');
  });

  it('tocar la pastilla despliega los tres destinos', () => {
    expand();
    expect(labels()).toEqual([
      'APP.ROUTES.STUDIO',
      'SHARED.NAV.LIBRARY',
      'ADMIN.CONSOLE.MENU_TITLE',
    ]);
  });

  it('al navegar la barra vuelve a una sola pastilla', async () => {
    expand();
    expect(labels().length).toBe(3);

    await router.navigateByUrl('/projects');
    fixture.detectChanges();

    expect(labels()).toEqual(['SHARED.NAV.MENU']);
  });

  it('Estudio no navega: la etiqueta solo abre el desplegable', () => {
    // Si navegara a /studio, elegir un agente o una herramienta te dejaba
    // primero dentro de la pantalla de generación.
    expand();
    expect(top('APP.ROUTES.STUDIO')?.routerLink).toBeUndefined();
  });

  it('Estudio agrupa video sencillo, agentes y las etapas de producción', () => {
    expand();
    const items = top('APP.ROUTES.STUDIO')?.items ?? [];
    const first = items[0];
    expect(first?.label).toBe('SHARED.NAV.SIMPLE_VIDEO');
    expect(first?.routerLink).toBe('/studio');

    const links = items.map((item) => item.routerLink).filter(Boolean);
    expect(links).toContain('/studio');
    expect(links).toContain('/agentes');

    // Pre y post son submenús por etapa, no una lista plana.
    const pre = items.find((item) => item.label === 'SHARED.NAV.PRE_PRODUCTION');
    const post = items.find((item) => item.label === 'SHARED.NAV.POST_PRODUCTION');
    const preLinks = (pre?.items ?? []).map((item) => item.routerLink);
    const postLinks = (post?.items ?? []).map((item) => item.routerLink);

    expect(preLinks).toEqual([
      '/tools/pose-sheet',
      '/tools/location',
      '/tools/storyboard',
      '/tools/image-lab',
      '/tools/prohancer',
      '/tools/dop',
    ]);
    expect(postLinks).toEqual(['/tools/editor']);
  });

  it('Biblioteca contiene proyectos, recursos y generaciones', () => {
    expand();
    const links = (top('SHARED.NAV.LIBRARY')?.items ?? []).map((item) => item.routerLink);
    expect(links).toEqual(['/projects', '/resources', '/my-generations']);
  });

  it('marca el grupo al que pertenece la ruta (la píldora no se queda atrás)', async () => {
    // /agency vive DENTRO de Estudio aunque su routerLink no sea /studio.
    await router.navigateByUrl('/agentes');
    expand();
    expect(group(0)?.styleClass).toBe('nav-group-active');
    expect(group(1)?.styleClass).toBe('');

    await router.navigateByUrl('/projects');
    expand();
    expect(group(1)?.styleClass).toBe('nav-group-active');
    expect(group(0)?.styleClass).toBe('');
  });

  it('las pastillas nombran destinos, no la pantalla actual', async () => {
    // El chip de la izquierda ya dice «Estudio › Hoja de poses»: repetirlo en
    // la pastilla era el dato duplicado que sobraba en la barra.
    await router.navigateByUrl('/tools/pose-sheet');
    expand();
    expect(group(0)?.label).toBe('APP.ROUTES.STUDIO');

    await router.navigateByUrl('/resources');
    expand();
    expect(group(1)?.label).toBe('SHARED.NAV.LIBRARY');
    expect(group(0)?.label).toBe('APP.ROUTES.STUDIO');
  });
});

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
 * Estructura del menú: tres destinos agrupados por tarea (Crear / Biblioteca /
 * Admin). `provideTranslateService()` sin loader devuelve la key, así que las
 * etiquetas se comparan por su clave i18n.
 */
describe('NavBarComponent menu structure', () => {
  let fixture: ComponentFixture<NavBarComponent>;
  let internals: NavBarInternals;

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
    fixture.detectChanges();
  });

  function top(label: string): MenuItem | undefined {
    return internals.menuItems().find((item) => item.label === label);
  }

  /** Grupo por posición: sus rótulos cambian según la ruta (Estudio → Hoja de poses). */
  function group(index: number): MenuItem | undefined {
    return internals.menuItems()[index];
  }

  it('tiene exactamente tres destinos de primer nivel', () => {
    expect(internals.menuItems().map((item) => item.label)).toEqual([
      'APP.ROUTES.STUDIO',
      'SHARED.NAV.LIBRARY',
      'ADMIN.CONSOLE.MENU_TITLE',
    ]);
  });

  it('Estudio no navega: la etiqueta solo abre el desplegable', () => {
    // Si navegara a /studio, elegir un agente o una herramienta te dejaba
    // primero dentro de la pantalla de generación.
    expect(top('APP.ROUTES.STUDIO')?.routerLink).toBeUndefined();
  });

  it('Estudio agrupa video sencillo, agentes y las etapas de producción', () => {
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
    ]);
    expect(postLinks).toEqual(['/tools/editor']);
  });

  it('Biblioteca contiene proyectos, recursos y generaciones', () => {
    const links = (top('SHARED.NAV.LIBRARY')?.items ?? []).map((item) => item.routerLink);
    expect(links).toEqual(['/projects', '/resources', '/my-generations']);
  });

  it('marca el grupo al que pertenece la ruta (la píldora no se queda atrás)', async () => {
    const router = TestBed.inject(Router);
    // /agency vive DENTRO de Estudio aunque su routerLink no sea /studio.
    await router.navigateByUrl('/agentes');
    expect(group(0)?.styleClass).toBe('nav-group-active');
    expect(group(1)?.styleClass).toBe('');

    await router.navigateByUrl('/projects');
    expect(group(1)?.styleClass).toBe('nav-group-active');
    expect(group(0)?.styleClass).toBe('');
  });

  it('la píldora del grupo muestra el destino actual', async () => {
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/tools/pose-sheet');
    expect(group(0)?.label).toBe('TOOLS.POSE_SHEET');
    expect(group(1)?.label).toBe('SHARED.NAV.LIBRARY');

    await router.navigateByUrl('/resources');
    expect(group(1)?.label).toBe('APP.ROUTES.RESOURCES');
    expect(group(0)?.label).toBe('APP.ROUTES.STUDIO');
  });
});

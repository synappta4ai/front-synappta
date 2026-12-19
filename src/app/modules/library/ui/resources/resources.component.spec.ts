import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';

import { environment } from '@env/environment';
import { FileAsset, FileIngredientRef } from '@modules/library/interfaces';

import { ResourcesComponent } from './resources.component';

const base = environment.API_URL;

/** Ingrediente (locación) que comparten las tomas de una misma escena. */
const tech: FileIngredientRef = { id: 'ing-tech', type: 'location', name: 'tech' };
const patio: FileIngredientRef = { id: 'ing-patio', type: 'location', name: 'patio' };

/** Dos tomas del mismo ingrediente + un recurso suelto, más nuevos primero. */
const files: FileAsset[] = [
  {
    id: 'f-1',
    filename: 'tech/45° frontal izquierda.jpg',
    url: '/uploads/images/tech/frontal.jpg',
    thumbnail_url: '/uploads/thumbnails/images/tech/frontal.jpg',
    mime_type: 'image/jpeg',
    size: 817_152,
    sha256: 'hash-1',
    category: 'location',
    format: 'jpeg',
    storage: 'local',
    trashed: false,
    ingredients: [tech],
    created_at: '2026-10-18T12:00:00Z',
    updated_at: '2026-10-18T12:00:00Z',
  },
  {
    id: 'f-2',
    filename: 'tech/Cenital.jpg',
    url: '/uploads/images/tech/cenital.jpg',
    thumbnail_url: '/uploads/thumbnails/images/tech/cenital.jpg',
    mime_type: 'image/jpeg',
    size: 877_568,
    sha256: 'hash-2',
    category: 'location',
    format: 'jpeg',
    storage: 'local',
    trashed: false,
    ingredients: [tech],
    created_at: '2026-10-18T11:00:00Z',
    updated_at: '2026-10-18T11:00:00Z',
  },
  {
    id: 'f-3',
    filename: 'suelto.jpg',
    url: '/uploads/images/suelto.jpg',
    thumbnail_url: null,
    mime_type: 'image/jpeg',
    size: 204_800,
    sha256: 'hash-3',
    category: 'images',
    format: 'jpeg',
    storage: 'local',
    trashed: false,
    created_at: '2026-10-17T10:00:00Z',
    updated_at: '2026-10-17T10:00:00Z',
  },
];

/** Un archivo que referencia dos ingredientes une sus grupos. */
const bridging: FileAsset[] = [
  { ...files[0], id: 'b-1', filename: 'patio/norte.jpg', ingredients: [patio] },
  {
    ...files[1],
    id: 'b-2',
    filename: 'tech/este.jpg',
    ingredients: [tech],
    created_at: '2026-10-18T10:00:00Z',
  },
  {
    ...files[0],
    id: 'b-3',
    filename: 'patio/norte-2.jpg',
    ingredients: [tech, patio],
    created_at: '2026-10-16T09:00:00Z',
  },
];

interface GroupLike {
  files: FileAsset[];
  primary: FileAsset;
  ingredients: FileIngredientRef[];
}

interface Internals {
  counts: () => Record<string, number>;
  filteredGroups: () => readonly GroupLike[];
}

describe('ResourcesComponent — agrupación por ingrediente', () => {
  let fixture: ComponentFixture<ResourcesComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ResourcesComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideTranslateService()],
    }).compileComponents();

    fixture = TestBed.createComponent(ResourcesComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  /** El diálogo "Editar elemento" pide el catálogo de proyectos al montarse. */
  function flushEvents(): void {
    for (const req of http.match((request) => request.url.startsWith(`${base}/events`))) {
      req.flush({ success: true, message: 'success', data: [] });
    }
  }

  /** El componente pide el catálogo de ingredientes para las descripciones. */
  function flushIngredients(): void {
    for (const req of http.match((request) => request.url === `${base}/ingredients`)) {
      req.flush({ success: true, message: 'success', data: [] });
    }
  }

  /** Y el histórico de generaciones, para la trazabilidad de la ficha. */
  function flushGenerations(): void {
    for (const req of http.match((request) => request.url === `${base}/agency/logs/generation`)) {
      req.flush({
        success: true,
        message: 'success',
        data: { logs: [], total: 0, page: 1, limit: 300, total_pages: 0 },
      });
    }
  }

  /** Sirve una página de /files/page y deja la grilla renderizada. */
  async function load(items: FileAsset[]): Promise<HTMLElement> {
    fixture.detectChanges();
    http
      .expectOne((req) => req.url === `${base}/files/page`)
      .flush({
        success: true,
        message: 'success',
        data: { items, total: items.length, page: 1, page_size: 48 },
      });
    flushEvents();
    flushIngredients();
    flushGenerations();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('junta en una tarjeta los recursos del mismo ingrediente y cuenta sus imágenes', async () => {
    const dom = await load(files);
    const groups = (fixture.componentInstance as unknown as Internals).filteredGroups();

    expect(groups.length).toBe(2);
    expect(groups[0].files.length).toBe(2);
    // La tarjeta del grupo representa el recurso más nuevo.
    expect(groups[0].primary.filename).toBe('tech/45° frontal izquierda.jpg');
    expect(groups[1].files.length).toBe(1);

    // El carrusel pinta la tarjeta activa con el nombre y la ficha del recurso.
    const active = dom.querySelector('.cf-slot.is-active');
    expect(active?.querySelector('.cf-card__title')?.textContent?.trim()).toBe(
      'tech/45° frontal izquierda.jpg',
    );
    const cells = [...(active?.querySelectorAll('.cf-card__cell') ?? [])].map((cell) =>
      cell.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(cells.some((cell) => cell?.includes('tech'))).toBe(true);
    expect(cells.some((cell) => cell?.includes('LIBRARY.CARD_PROJECT'))).toBe(true);
  });

  it('une en un solo grupo los archivos que comparten ingrediente por cualquiera de sus refs', async () => {
    await load(bridging);
    const groups = (fixture.componentInstance as unknown as Internals).filteredGroups();

    expect(groups.length).toBe(1);
    expect(groups[0].files.length).toBe(3);
    // La tarjeta muestra todos los ingredientes que la componen, sin repetir.
    expect(groups[0].ingredients.length).toBe(2);
  });

  it('resume el grupo completo aunque el carrusel solo monte las tarjetas vecinas', async () => {
    // El back devuelve lo más nuevo primero.
    const many: FileAsset[] = Array.from({ length: 7 }, (_, i) => ({
      ...files[0],
      id: `m-${i}`,
      filename: `tech/plano-${i}.jpg`,
      created_at: `2026-10-18T1${i}:00:00Z`,
      updated_at: `2026-10-18T1${i}:00:00Z`,
    })).reverse();

    const dom = await load(many);
    const groups = (fixture.componentInstance as unknown as Internals).filteredGroups();

    expect(groups.length).toBe(1);
    expect(groups[0].files.length).toBe(7);
    expect(dom.querySelectorAll('.cf-slot').length).toBeLessThan(7);
    expect(dom.querySelector('.cf-slot.is-active')).toBeTruthy();
  });

  it('cuenta cards y no archivos en las pestañas de filtro', async () => {
    await load(files);
    const internals = fixture.componentInstance as unknown as Internals;

    expect(internals.counts()['all']).toBe(2);
    expect(internals.counts()['images']).toBe(2);
    expect(internals.counts()['location']).toBe(1);
  });
});

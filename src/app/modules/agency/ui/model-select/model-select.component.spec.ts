import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { environment } from '@env/environment';
import { GpuCapabilityService } from '@modules/gpu/services/gpu-capability.service';

import { AiModel } from '../../interfaces';
import { ModelSelectComponent } from './model-select.component';

const base = environment.API_URL;

function model(
  name: string,
  modality: AiModel['modality'],
  ratios: string[],
  provider: AiModel['credential_provider'] = 'gemini',
  maxReferences = 0,
): AiModel {
  return {
    name,
    display_name: name,
    modality,
    generator: 'x',
    credential_provider: provider,
    base_url: 'https://example.test',
    endpoint: '/x',
    gallery_sync: false,
    ...(maxReferences > 0 ? { max_references: maxReferences } : {}),
    defaults: { ratios },
  };
}

/** Modelo local (worker) con spec de VRAM conocido. */
function downloadedModel(name: string, vramGb: number): AiModel {
  return {
    ...model(name, 'image', ['1:1']),
    type: 'downloaded',
    downloaded: { vram_gb: vramGb },
  };
}

/** Estado protegido que el test necesita leer. */
interface Internals {
  filtered: () => readonly AiModel[];
  showFilter: () => boolean;
  control: FormControl<string>;
  fitFor: (model: AiModel) => 'good' | 'tight' | 'insufficient' | null;
  workerVramMb: () => number | null;
}

/** Stub del servicio de capacidad GPU: «sin GPU conocida», orden intacto. */
const NO_GPU_STUB = {
  provide: GpuCapabilityService,
  useValue: { vramMb: () => of(null), refresh: () => {} },
};

const imageCatalog: AiModel[] = [
  model('higgsfield-soul-2-standard', 'image', ['1:1', '3:2', '16:9'], 'higgsfield'),
  model('higgsfield-recraft-4-1', 'image', ['1:1', '16:9'], 'higgsfield'),
  model('gemini-3-pro-image-preview', 'image', ['1:1', '3:2', '4:3'], 'gemini', 14),
  model('dola-seedream-5-0-pro-260628', 'image', ['1:1', '16:9'], 'gemini', 10),
];

/** Pantalla con dos selectores de distinta modalidad en el mismo formulario. */
@Component({
  imports: [ModelSelectComponent, ReactiveFormsModule],
  template: `
    <form [formGroup]="form">
      <app-model-select modality="text" formControlName="text" inputId="text-model" />
      <app-model-select modality="image" formControlName="image" inputId="image-model" />
    </form>
  `,
})
class FormHostComponent {
  readonly form = new FormGroup({
    text: new FormControl('', { nonNullable: true }),
    image: new FormControl('', { nonNullable: true }),
  });
}

describe('ModelSelectComponent', () => {
  let fixture: ComponentFixture<ModelSelectComponent>;
  let httpMock: HttpTestingController;
  let internals: Internals;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        NO_GPU_STUB,
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ModelSelectComponent);
    internals = fixture.componentInstance as unknown as Internals;
  });

  afterEach(() => {
    httpMock.verify();
  });

  /** Carga el catálogo de imagen y deja el componente estable. */
  async function loadImages(data: AiModel[] = imageCatalog): Promise<void> {
    fixture.detectChanges();
    httpMock.expectOne(`${base}/models/image`).flush({ success: true, message: 'success', data });
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('lista la modalidad pedida y filtra por relación de aspecto', async () => {
    fixture.componentRef.setInput('ratio', '3:2');
    const picked: string[] = [];
    fixture.componentInstance.selectionChange.subscribe((model) => {
      if (model) {
        picked.push(model.name);
      }
    });

    await loadImages();

    // Soul 2 y Gemini declaran 3:2; Recraft y Seedream no entran. La selección
    // automática cae en el modelo por defecto de la app (Google, Gemini 3 Pro).
    expect(picked).toEqual(['gemini-3-pro-image-preview']);
    expect(internals.filtered().map((m) => m.name)).toEqual([
      'higgsfield-soul-2-standard',
      'gemini-3-pro-image-preview',
    ]);
  });

  it('acota por nombres cuando la herramienta usa un modelo concreto', async () => {
    fixture.componentRef.setInput('names', ['gemini-3-pro-image-preview']);
    await loadImages();

    expect(internals.filtered().map((m) => m.name)).toEqual(['gemini-3-pro-image-preview']);
  });

  it('filtra por proveedor de credenciales', async () => {
    fixture.componentRef.setInput('provider', 'higgsfield');
    await loadImages();

    expect(internals.filtered().map((m) => m.name)).toEqual([
      'higgsfield-soul-2-standard',
      'higgsfield-recraft-4-1',
    ]);
  });

  it('sólo lista modelos que aceptan imágenes de referencia', async () => {
    fixture.componentRef.setInput('requiresReferences', true);
    await loadImages();

    expect(internals.filtered().map((m) => m.name)).toEqual([
      'gemini-3-pro-image-preview',
      'dola-seedream-5-0-pro-260628',
    ]);
    // La selección automática cae en el primero que sí acepta referencias.
    expect(internals.control.value).toBe('gemini-3-pro-image-preview');
  });

  it('incluye modelos con ruta multi-referencia aunque no declaren max_references', async () => {
    fixture.componentRef.setInput('modality', 'video');
    fixture.componentRef.setInput('requiresReferences', true);
    const videoCatalog: AiModel[] = [
      {
        ...model('higgsfield-wan-2-6-reference', 'video', ['16:9'], 'higgsfield'),
        reference_endpoint: '/wan/v2.6/reference-to-video',
      },
      model('higgsfield-kling-3-0-turbo-t2v', 'video', ['16:9'], 'higgsfield'),
    ];
    fixture.detectChanges();
    httpMock
      .expectOne(`${base}/models/video`)
      .flush({ success: true, message: 'success', data: videoCatalog });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(internals.filtered().map((m) => m.name)).toEqual([
      'higgsfield-wan-2-6-reference',
    ]);
  });

  it('antepone la opción vacía cuando hay autoLabel', async () => {
    fixture.componentRef.setInput('autoLabel', 'Automático');
    await loadImages();

    const filtered = internals.filtered();
    expect(filtered[0]!.name).toBe('');
    expect(filtered[0]!.display_name).toBe('Automático');
    expect(filtered.length).toBe(imageCatalog.length + 1);
    // La opción vacía se autoselecciona como en Agency ('' = automático).
    expect(internals.control.value).toBe('');
  });

  it('agrega las opciones extra al final (LLM de la credencial)', async () => {
    fixture.componentRef.setInput('modality', 'text');
    fixture.componentRef.setInput('extraOptions', [model('openrouter/mega-9b', 'text', [])]);
    fixture.detectChanges();

    httpMock
      .expectOne(`${base}/models/text`)
      .flush({ success: true, message: 'success', data: [model('claude-text', 'text', [])] });
    await fixture.whenStable();
    fixture.detectChanges();

    const names = internals.filtered().map((m) => m.name);
    expect(names[names.length - 1]).toBe('openrouter/mega-9b');
  });

  it('excluye las opciones extra de otra modalidad', async () => {
    fixture.componentRef.setInput('extraOptions', [model('openrouter/mega-9b', 'text', [])]);
    await loadImages();

    expect(internals.filtered().map((m) => m.name)).not.toContain('openrouter/mega-9b');
  });

  it('activa el buscador solo cuando hay más de 5 modelos', async () => {
    await loadImages();

    expect(internals.filtered().length).toBe(4);
    expect(internals.showFilter()).toBe(false);
  });

  it('activa el buscador cuando hay más de 5 modelos', async () => {
    await loadImages([
      ...imageCatalog,
      model('extra-1', 'image', ['1:1']),
      model('extra-2', 'image', ['1:1']),
    ]);

    expect(internals.filtered().length).toBe(6);
    expect(internals.showFilter()).toBe(true);
  });

  it('respeta el buscador forzado por el consumidor aunque haya pocos modelos', async () => {
    fixture.componentRef.setInput('filter', true);
    await loadImages();

    expect(internals.showFilter()).toBe(true);
  });

  it('respeta el valor escrito desde el formulario', async () => {
    fixture.componentRef.setInput('autoSelect', false);
    await loadImages();

    fixture.componentInstance.writeValue('dola-seedream-5-0-pro-260628');
    fixture.detectChanges();

    expect(internals.control.value).toBe('dola-seedream-5-0-pro-260628');
  });

  it('junta dos modalidades para un mismo selector', async () => {
    fixture.componentRef.setInput('modality', ['text', 'image']);
    fixture.detectChanges();

    httpMock.expectOne(`${base}/models/text`).flush({
      success: true,
      message: 'success',
      data: [model('claude-text', 'text', [])],
    });
    httpMock
      .expectOne(`${base}/models/image`)
      .flush({ success: true, message: 'success', data: imageCatalog });
    await fixture.whenStable();

    expect(internals.filtered().length).toBe(5);
  });
});

describe('ModelSelectComponent en un formulario reactivo', () => {
  let fixture: ComponentFixture<FormHostComponent>;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FormHostComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        NO_GPU_STUB,
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FormHostComponent);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('cada selector escribe su modalidad en el control del formulario', async () => {
    fixture.detectChanges();

    httpMock
      .expectOne(`${base}/models/text`)
      .flush({ success: true, message: 'success', data: [model('claude-text', 'text', [])] });
    httpMock
      .expectOne(`${base}/models/image`)
      .flush({ success: true, message: 'success', data: imageCatalog });
    await fixture.whenStable();

    // Dos modalidades en la misma pantalla: un solo select por tipo, cada uno
    // con el modelo por defecto de su modalidad (imagen: Gemini 3 Pro Image).
    expect(fixture.componentInstance.form.value).toEqual({
      text: 'claude-text',
      image: 'gemini-3-pro-image-preview',
    });
  });
});

describe('ModelSelectComponent recomendación por VRAM del worker', () => {
  let fixture: ComponentFixture<ModelSelectComponent>;
  let httpMock: HttpTestingController;
  let internals: Internals;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideTranslateService()],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ModelSelectComponent);
    internals = fixture.componentInstance as unknown as Internals;
  });

  afterEach(() => {
    httpMock.verify();
  });

  /**
   * Carga la lista de GPUs y el catálogo de imagen, dejando el componente estable.
   * Sin GPU utilizable el servicio consulta el worker central (`/worker/status`):
   * `status` es lo que ese worker reporta (VRAM incluida).
   */
  async function load(workers: unknown[], data: AiModel[], status: unknown = {}): Promise<void> {
    fixture.detectChanges();
    httpMock
      .expectOne(`${base}/gpu/workers`)
      .flush({ success: true, message: 'success', data: workers });
    const usable = (workers as { online?: boolean; paused?: boolean; vram_total_mb?: number }[]).filter(
      (w) => w.online && !w.paused && (w.vram_total_mb ?? 0) > 0,
    );
    if (usable.length === 0) {
      httpMock
        .expectOne(`${base}/worker/status`)
        .flush({ success: true, message: 'success', data: status });
    }
    httpMock.expectOne(`${base}/models/image`).flush({ success: true, message: 'success', data });
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('pone primero lo que corre cómodo y al final lo que no entra en la GPU', async () => {
    const catalog = [
      downloadedModel('heavy-12gb', 12), // insufficient con 8 GB
      downloadedModel('medium-6.5gb', 6.5), // tight: 6.5×1.25 > 8 pero 6.5 ≤ 8
      downloadedModel('light-4gb', 4), // good: 4×1.25 = 5 ≤ 8
    ];
    await load([{ id: 'w1', online: true, paused: false, vram_total_mb: 8192 }], catalog);

    expect(internals.filtered().map((m) => m.name)).toEqual([
      'light-4gb',
      'medium-6.5gb',
      'heavy-12gb',
    ]);
    expect(internals.fitFor(catalog[0]!)).toBe('insufficient');
    expect(internals.fitFor(catalog[1]!)).toBe('tight');
    expect(internals.fitFor(catalog[2]!)).toBe('good');
  });

  it('ignora GPUs offline o pausadas y usa la de más VRAM utilizable', async () => {
    const mid = downloadedModel('mid-5gb', 5);
    await load(
      [
        { id: 'w1', online: false, paused: false, vram_total_mb: 24576 }, // offline
        { id: 'w2', online: true, paused: true, vram_total_mb: 16384 }, // en pausa
        { id: 'w3', online: true, paused: false, vram_total_mb: 6144 }, // utilizable
      ],
      [mid],
    );

    expect(internals.workerVramMb()).toBe(6144);
    // 5×1.25 = 6.25 > 6 pero 5 ≤ 6 → tight, no good.
    expect(internals.fitFor(mid)).toBe('tight');
  });

  it('sin GPUs emparejadas no reordena ni inventa veredictos', async () => {
    const catalog = [downloadedModel('heavy-12gb', 12), downloadedModel('light-4gb', 4)];
    await load([], catalog);

    expect(internals.workerVramMb()).toBeNull();
    expect(internals.filtered().map((m) => m.name)).toEqual(['heavy-12gb', 'light-4gb']);
    expect(internals.fitFor(catalog[0]!)).toBeNull();
  });

  it('cuenta la VRAM usable del driver como el GB comercial de la GPU', async () => {
    // Una RTX 5070 Laptop de 8 GB reporta 8123 MB: un modelo de 8 GB entra
    // justo (amarillo), no queda fuera por los 69 MB que reserva el driver.
    const eight = downloadedModel('needs-8gb', 8);
    await load([], [eight], { configured: true, connected: true, vram_total_mb: 8123 });

    expect(internals.workerVramMb()).toBe(8123);
    expect(internals.fitFor(eight)).toBe('tight');
  });

  it('usa la VRAM del worker central cuando no hay GPUs emparejadas', async () => {
    const catalog = [downloadedModel('heavy-12gb', 12), downloadedModel('light-4gb', 4)];
    await load([], catalog, {
      configured: true,
      connected: true,
      device_name: 'RTX 5070 Laptop',
      vram_total_mb: 8192,
    });

    expect(internals.workerVramMb()).toBe(8192);
    expect(internals.filtered().map((m) => m.name)).toEqual(['light-4gb', 'heavy-12gb']);
    expect(internals.fitFor(catalog[0]!)).toBe('insufficient');
    expect(internals.fitFor(catalog[1]!)).toBe('good');
  });

  it('no inventa veredictos para modelos no descargados ni sin spec de VRAM', async () => {
    const remote = model('remote-gemini', 'image', ['1:1']);
    const noSpec: AiModel = { ...model('no-spec', 'image', ['1:1']), type: 'downloaded' };
    await load([{ id: 'w1', online: true, paused: false, vram_total_mb: 8192 }], [remote, noSpec]);

    expect(internals.filtered().length).toBe(2);
    expect(internals.fitFor(remote)).toBeNull();
    expect(internals.fitFor(noSpec)).toBeNull();
  });
});

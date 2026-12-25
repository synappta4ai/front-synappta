import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '@env/environment';

import { StudioService } from './studio.service';

const base = environment.API_URL;

describe('StudioService', () => {
  let service: StudioService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(StudioService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('listModels() sale del catálogo memorizado hasta refreshModels()', () => {
    service.listModels().subscribe();
    httpMock.expectOne(`${base}/models`).flush({ success: true, message: 'success', data: [] });

    // Sin refresh no hay petición nueva: la lista viene de lo memorizado.
    service.listModels().subscribe();
    httpMock.expectNone(`${base}/models`);

    // El botón de recargar descarta lo memorizado y vuelve a pedir la lista.
    service.refreshModels();
    service.listModels().subscribe();
    httpMock.expectOne(`${base}/models`).flush({ success: true, message: 'success', data: [] });
  });

  it('marca el upscaler del worker para elegirlo con una imagen', () => {
    service.listModels().subscribe((models) => {
      const upscaler = models.find((m) => m.name === 'SD-x4-Upscaler');
      // Se elige en el modo Imagen; el modo real del worker es "upscale".
      expect(upscaler?.modality).toBe('image');
      expect(upscaler?.upscale).toBe(true);
      const video = models.find((m) => m.name === 'Wan2.2-TI2V-5B');
      expect(video?.upscale).toBe(false);
    });
    httpMock.expectOne(`${base}/models`).flush({
      success: true,
      message: 'success',
      data: [
        {
          name: 'SD-x4-Upscaler',
          display_name: 'SD x4 Upscaler (imagen, 4x)',
          modality: 'image',
          type: 'downloaded',
          downloaded: { mode: 'upscale', available: true, vram_gb: 10 },
          defaults: {},
        },
        {
          name: 'Wan2.2-TI2V-5B',
          display_name: 'Wan 2.2 TI2V-5B',
          modality: 'video',
          type: 'downloaded',
          downloaded: { mode: 'video', available: true, vram_gb: 6 },
          defaults: {},
        },
      ],
    });
  });
});

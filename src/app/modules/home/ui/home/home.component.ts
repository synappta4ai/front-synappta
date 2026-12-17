import { ChangeDetectionStrategy, Component, ElementRef, computed, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CONTACT_EMAIL } from '@constants/contact.constants';
import { RevealDirective } from '@shared/components/reveal/reveal.directive';

/** Un paso del mecanismo (así piensa la plataforma). */
interface HomeStep {
  readonly index: string;
  readonly title: string;
  readonly text: string;
}

/** Caso de uso mostrado como prueba. */
interface HomeCase {
  readonly vertical: string;
  readonly headline: string;
  readonly detail: string;
}

/** Plan de la tabla de precios. */
interface HomePlan {
  readonly name: string;
  readonly price: string;
  readonly period: string;
  readonly note: string;
  readonly features: readonly string[];
  readonly featured: boolean;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink, RevealDirective],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:scroll)': 'onScroll()', '(window:resize)': 'onScroll()' },
})
export class HomeComponent {
  /**
   * Entrada real de la app. NO existe ruta de registro: apunta al login.
   * PARA CAMBIARLA cuando se cree el registro, editar solo esta línea.
   */
  protected readonly registerUrl = '/auth/login';
  protected readonly contactEmail = CONTACT_EMAIL;

  private readonly hero = viewChild<ElementRef<HTMLElement>>('heroSection');
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('heroVideo');

  /** Avance del tramo de scroll del hero: 0 (arriba) → 1 (final del tramo). */
  protected readonly progress = signal(0);
  /** El título se mantiene entero el primer tercio y después se retira. */
  protected readonly introOpacity = computed(() => {
    const value = this.progress();
    if (value <= 0.28) {
      return 1;
    }
    return Math.max(0, 1 - (value - 0.28) * 3.2);
  });
  /** Los capítulos entran cuando el hero ya está en modo recorrido. */
  protected readonly chaptersOpacity = computed(() => Math.min(1, Math.max(0, (this.progress() - 0.12) * 5)));
  /** Capítulo activo (0, 1, 2) según el avance. */
  protected readonly chapter = computed(() => {
    const value = this.progress();
    if (value < 0.34) {
      return 0;
    }
    return value < 0.67 ? 1 : 2;
  });

  /** Capítulos que se iluminan con el avance del hero (0, 1 y 2). */
  protected readonly heroChapters: readonly string[] = [
    'El cerebro escribe el guion y las tomas',
    'Luz, lente y cámara, resueltos',
    'Tú decides. La IA propone.',
  ];

  protected readonly steps: readonly HomeStep[] = [
    {
      index: '01',
      title: 'Escribí la idea',
      text: 'Un brief, un guion o dos líneas de lo que querés contar. Elegís formato, duración y cuántas tomas.',
    },
    {
      index: '02',
      title: 'El cerebro dirige',
      text: 'El agente escribe las tomas y elige plano, lente, luz y look. Vos revisás y ajustás, toma por toma.',
    },
    {
      index: '03',
      title: 'Tus recursos, consistentes',
      text: 'Personajes, locaciones y props con ficha y descripción: el mismo personaje en la toma 1 y en la 48.',
    },
    {
      index: '04',
      title: 'Generá y entregá',
      text: 'Los modelos más potentes de imagen y video, cola de generación, timeline propio y exportación.',
    },
  ];

  protected readonly cases: readonly HomeCase[] = [
    {
      vertical: 'Telco',
      headline: 'Sálgase del trancón',
      detail: 'Cast, locación, storyboard y piezas para campaña de temporada.',
    },
    {
      vertical: 'Retail',
      headline: 'Temporada de deseos',
      detail: '24 escenas dirigidas, del concepto a la pieza final de 20 segundos.',
    },
    {
      vertical: 'Banca',
      headline: 'Black Friday',
      detail: 'Cápsulas de oferta, casting consistente y montaje en el editor de la plataforma.',
    },
  ];

  protected readonly plans: readonly HomePlan[] = [
    {
      name: 'Creador',
      price: 'USD 29',
      period: '/mes',
      note: 'Para quien produce solo.',
      features: [
        '1 workspace',
        'Biblioteca de recursos propia',
        'Generación por créditos',
        'Exportación sin marca',
      ],
      featured: false,
    },
    {
      name: 'Agencia',
      price: 'USD 149',
      period: '/mes',
      note: 'Para equipos con clientes.',
      features: [
        'Hasta 10 miembros',
        'Proyectos y clientes ilimitados',
        'Control de costos por pieza',
        'Storyboard y preproducción',
      ],
      featured: true,
    },
    {
      name: 'Empresa',
      price: 'A medida',
      period: '',
      note: 'Instancia dedicada y white label.',
      features: [
        'Tenant propio',
        'Modelos y proveedores a elección',
        'Auditoría y trazabilidad total',
        'Soporte de dirección',
      ],
      featured: false,
    },
  ];

  private lastSync = 0;
  private duration = 0;

  protected onMetadata(event: Event): void {
    const video = event.target as HTMLVideoElement;
    this.duration = Number.isFinite(video.duration) ? video.duration : 0;
    this.syncFrame();
  }

  /**
   * Throttle por timestamp (no por rAF): un requestAnimationFrame que no llega
   * —pestaña en segundo plano, frame descartado— dejaba el hero congelado para
   * siempre, porque el id pendiente bloqueaba las siguientes llamadas.
   */
  protected onScroll(): void {
    const now = performance.now();
    if (now - this.lastSync < 16) {
      return;
    }
    this.lastSync = now;
    this.syncFrame();
  }

  /** Traduce la posición del hero (tramo alto + stage sticky) en avance 0→1. */
  private syncFrame(): void {
    const section = this.hero()?.nativeElement;
    if (!section) {
      return;
    }
    const rect = section.getBoundingClientRect();
    const span = rect.height - window.innerHeight;
    const value = span <= 0 ? 0 : Math.min(1, Math.max(0, -rect.top / span));
    this.progress.set(value);
    this.seekVideo(value);
  }

  /** El scroll manda: el video nunca avanza solo, se busca el frame exacto. */
  private seekVideo(value: number): void {
    const video = this.video()?.nativeElement;
    if (!video || this.duration <= 0) {
      return;
    }
    const target = value * (this.duration - 0.08);
    if (Math.abs(video.currentTime - target) > 0.02) {
      video.currentTime = target;
    }
  }
}

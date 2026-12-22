import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, computed, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { CONTACT_EMAIL } from '@constants/contact.constants';
import { RevealDirective } from '@shared/components/reveal/reveal.directive';

/** Un paso del mecanismo (así piensa la plataforma). */
interface HomeStep {
  readonly index: string;
  readonly title: string;
  readonly text: string;
}

/** Clip del hero: video de 6 s all-intra (scrub exacto por scroll) + su poster. */
interface HeroClip {
  readonly video: string;
  readonly poster: string;
}

/** Se elige uno al azar por visita: cada quien recorre una pieza distinta. */
const HERO_CLIPS: readonly HeroClip[] = Array.from({length: 10}, (_, i) => {
  const n = String(i + 1).padStart(2, '0');
  return {video: `/Media/hero/hero-${n}.mp4`, poster: `/Media/hero/hero-${n}.webp`};
});

/** Pieza real publicada (caso de uso): video + ficha corta. */
interface HomeCase {
  readonly vertical: string;
  readonly headline: string;
  readonly detail: string;
  readonly video: string;
  readonly poster: string;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink, RevealDirective],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:scroll)': 'onScroll()', '(window:resize)': 'onScroll()' },
})
export class HomeComponent implements AfterViewInit {
  /**
   * Entrada real de la app. NO existe ruta de registro: apunta al login.
   * PARA CAMBIARLA cuando se cree el registro, editar solo esta línea.
   */
  protected readonly registerUrl = '/auth/login';
  protected readonly contactEmail = CONTACT_EMAIL;

  private readonly hero = viewChild<ElementRef<HTMLElement>>('heroSection');
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('heroVideo');

  /** Clip activo del hero (aleatorio por visita, ver ngAfterViewInit). */
  protected readonly heroClip = signal<HeroClip>(HERO_CLIPS[0]);
  /** Hasta que hidrata no se pinta el src: evita descargar el clip 1 en SSR y saltar a otro. */
  private readonly mounted = signal(false);
  protected readonly heroSrc = computed(() => (this.mounted() ? this.heroClip().video : null));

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
      vertical: 'Telco · campaña de temporada',
      headline: 'Sálgase del trancón',
      detail: 'Cast, locación, storyboard y piezas para campaña de temporada.',
      video: '/Media/piezas/salgase-del-trancon.mp4',
      poster: '/Media/piezas/salgase-del-trancon.webp',
    },
    {
      vertical: 'Telco · Mundial',
      headline: 'Ya lo tienes',
      detail: 'Segunda pieza del mismo universo: continúa el cast y el tono.',
      video: '/Media/piezas/ya-lo-tienes.mp4',
      poster: '/Media/piezas/ya-lo-tienes.webp',
    },
    {
      vertical: 'Telco · Navidad',
      headline: 'Temporada de deseos',
      detail: '24 escenas dirigidas, del concepto a la pieza final de 30 segundos.',
      video: '/Media/piezas/temporada-de-deseos.mp4',
      poster: '/Media/piezas/temporada-de-deseos.webp',
    },
    {
      vertical: 'Banca · retail',
      headline: 'Black Friday',
      detail: 'Cápsulas de oferta, casting consistente y montaje en el editor de la plataforma.',
      video: '/Media/piezas/black-friday.mp4',
      poster: '/Media/piezas/black-friday.webp',
    },
    {
      vertical: 'Tecnología · producto',
      headline: 'Epson · Full Club',
      detail: 'Pieza de producto con beneficio claro y cierre de marca.',
      video: '/Media/piezas/epson.mp4',
      poster: '/Media/piezas/epson.webp',
    },
    {
      vertical: 'Construcción · testimonial',
      headline: 'Argos · Luz verde',
      detail: 'Testimonial con producto real y locación en obra.',
      video: '/Media/piezas/argos.mp4',
      poster: '/Media/piezas/argos.webp',
    },
    {
      vertical: 'Bebidas · producto',
      headline: 'Smirnoff',
      detail: 'Producto y momento de consumo en clave publicitaria.',
      video: '/Media/piezas/smirnoff.mp4',
      poster: '/Media/piezas/smirnoff.webp',
    },
  ];



  /** Reproduce la pieza del caso (hover/focus) sin bloquear la UI si el navegador lo niega. */
  protected playPiece(video: HTMLVideoElement): void {
    void video.play().catch(() => undefined);
  }

  /** Pausa y devuelve el póster al salir. */
  protected pausePiece(video: HTMLVideoElement): void {
    video.pause();
  }

  /** Tap en móvil: alterna reproducción. */
  protected togglePiece(video: HTMLVideoElement): void {
    if (video.paused) {
      this.playPiece(video);
    } else {
      this.pausePiece(video);
    }
  }

  private lastSync = 0;
  private duration = 0;

  /**
   * Con SSR + hidratación el `loadedmetadata` puede dispararse antes de que
   * Angular escuche el evento: si el video ya tiene duración al montar la vista,
   * se siembra aquí para que el scrub por scroll no se quede en el frame 0.
   */
  ngAfterViewInit(): void {
    const pick = HERO_CLIPS[Math.floor(Math.random() * HERO_CLIPS.length)];
    this.heroClip.set(pick);
    this.mounted.set(true);
    const video = this.video()?.nativeElement;
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      this.duration = video.duration;
      this.syncFrame();
    }
  }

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
    if (!video) {
      return;
    }
    if (this.duration <= 0 && Number.isFinite(video.duration) && video.duration > 0) {
      this.duration = video.duration;
    }
    if (this.duration <= 0) {
      return;
    }
    const target = value * (this.duration - 0.08);
    if (Math.abs(video.currentTime - target) > 0.02) {
      video.currentTime = target;
    }
  }
}
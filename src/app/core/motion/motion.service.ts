import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

type GsapModule = typeof import('gsap');
type LenisInstance = import('lenis').default;

/**
 * Movimiento de la landing: scroll suave (Lenis) y entrada de títulos (GSAP).
 *
 * Todo se carga en el navegador con `import()` dinámico: `ScrollTrigger` toca
 * `window` al registrarse y rompería el bundle de servidor si se importara
 * arriba. En el servidor este servicio no hace nada.
 *
 * Reglas que respeta:
 * - `prefers-reduced-motion`: sin desplazamiento, solo un fundido corto. La
 *   señal no se anula del todo (hay equipos con "reducir movimiento" activo)
 *   pero tampoco se marea.
 * - Un título se anima una sola vez (`data-motion="done"`), así refrescar la
 *   página o volver atrás no lo deja invisible.
 * - Los títulos dentro de diálogos o tablas no se tocan: cambian de tamaño en
 *   vivo y el trigger quedaría desfasado.
 */
@Injectable({ providedIn: 'root' })
export class MotionService {
  private readonly platformId = inject(PLATFORM_ID);

  private gsap: GsapModule['gsap'] | null = null;
  private scrollTrigger: typeof import('gsap/ScrollTrigger').ScrollTrigger | null = null;
  private lenis: LenisInstance | null = null;
  private booted: Promise<void> | null = null;
  private reduceMotion = false;
  private currentPath = '';

  /** Arranca una sola vez, ya en el navegador y tras el primer render. */
  start(): void {
    if (!isPlatformBrowser(this.platformId) || this.booted) return;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.booted = this.boot();
  }

  /** Tras una navegación: recoloca el scroll, recalcula y anima lo nuevo. */
  refresh(path?: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (path) this.currentPath = path;
    void this.booted?.then(() => requestAnimationFrame(() => this.afterNav()));
  }

  private async boot(): Promise<void> {
    const [{ gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
      import('gsap'),
      import('gsap/ScrollTrigger'),
      import('lenis'),
    ]);

    gsap.registerPlugin(ScrollTrigger);
    this.gsap = gsap;
    this.scrollTrigger = ScrollTrigger;

    const lenis = new Lenis({
      duration: this.reduceMotion ? 0.35 : 1.05,
      smoothWheel: !this.reduceMotion,
      wheelMultiplier: 1,
      touchMultiplier: 1.6,
    });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    this.lenis = lenis;

    // Diagnóstico en el navegador: permite comprobar que el motor corre sin
    // tocar código de producción. No se usa desde la app.
    (window as unknown as Record<string, unknown>)['__motion'] = { gsap, lenis, ScrollTrigger };

    this.afterNav();
  }

  private afterNav(): void {
    if (!this.gsap) return;
    // La página nueva puede ser más corta: sin esto Lenis se queda a mitad.
    this.lenis?.resize();
    this.scrollTrigger?.refresh();
    this.animateHeadings();
  }

  /** H1 y H2 de la ruta actual: máscara por línea en el hero, subida suave en el resto. */
  private animateHeadings(): void {
    const gsap = this.gsap;
    if (!gsap) return;

    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('h1:not([data-motion]), h2:not([data-motion])'),
    ).filter((el) => !el.closest('.p-dialog, .p-datatable, [data-no-motion]'));

    for (const el of nodes) {
      el.setAttribute('data-motion', 'done');

      const lines = Array.from(el.querySelectorAll<HTMLElement>(':scope > span.block, :scope > span'));
      const isHero = el.id === 'hero-title';

      if (isHero && lines.length) {
        // El hero arranca al entrar: el scroll todavía no se ha movido.
        // Cada línea entra desde fuera del viewport por la izquierda, recortada
        // por el `overflow: hidden` del titular: el efecto es que la tipografía
        // aparece barrida desde el borde, no un simple fundido.
        // Con "reducir movimiento" se acorta el recorrido en lugar de anularlo:
        // suprimido del todo es invisible para quien tiene la preferencia activa.
        gsap.set(lines, {
          xPercent: this.reduceMotion ? -18 : -118,
          skewX: this.reduceMotion ? 0 : 7,
        });
        gsap.to(lines, {
          xPercent: 0,
          skewX: 0,
          opacity: 1,
          duration: this.reduceMotion ? 0.6 : 1.25,
          ease: 'expo.out',
          stagger: this.reduceMotion ? 0.06 : 0.17,
          delay: this.reduceMotion ? 0.3 : 0.55,
          clearProps: 'transform,opacity',
        });
        this.animateHeroSupport();
        continue;
      }

      gsap.from(el, {
        y: this.reduceMotion ? 10 : 30,
        opacity: 0,
        duration: this.reduceMotion ? 0.3 : 0.85,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: el,
          start: 'top 88%',
          once: true,
        },
      });
    }

    // Bloques de apoyo de la landing: entran escalonados una sola vez.
    document
      .querySelectorAll<HTMLElement>('[data-reveal]:not([data-motion])')
      .forEach((el, i) => {
        el.setAttribute('data-motion', 'done');
        gsap.from(el, {
          y: this.reduceMotion ? 8 : 22,
          opacity: 0,
          duration: this.reduceMotion ? 0.25 : 0.7,
          ease: 'power2.out',
          delay: this.reduceMotion ? 0 : Math.min(i * 0.04, 0.28),
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: el, start: 'top 92%', once: true },
        });
      });
  }

  private animateHeroSupport(): void {
    const gsap = this.gsap;
    if (!gsap) return;
    const eyebrow = document.querySelector<HTMLElement>('.hero__eyebrow');
    const lead = document.querySelector<HTMLElement>('.hero__lede');
    const actions = document.querySelector<HTMLElement>('.hero__actions');
    const targets = [eyebrow, lead, actions].filter((n): n is HTMLElement => !!n);
    if (!targets.length) return;
    gsap.from(targets, {
      y: this.reduceMotion ? 8 : 18,
      opacity: 0,
      duration: this.reduceMotion ? 0.25 : 0.8,
      ease: 'power2.out',
      stagger: this.reduceMotion ? 0 : 0.08,
      delay: this.reduceMotion ? 0.05 : 0.35,
      clearProps: 'transform,opacity',
    });
  }
}

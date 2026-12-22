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

    // Los triggers se crean con el layout ya estable. Si se crean antes de que
    // las webfonts y las imágenes de las secciones ocupen su altura, todos
    // arrancan en y=0 y se disparan de golpe: la animación ocurre fuera de
    // pantalla y el visitante solo ve el estado final.
    // Un solo pase, y nunca en el primer frame: en ese momento el hero todavía
    // puede medir 0 y todos los triggers arrancan arriba, se disparan de golpe y
    // con `once` quedan muertos antes de que el visitante llegue a verlos.
    requestAnimationFrame(() => {
      setTimeout(() => {
        this.scrollTrigger?.refresh();
        this.animateHeadings();
      }, 280);
      void document.fonts?.ready.then(() => this.scrollTrigger?.refresh());
    });
  }

  /**
   * H1 y H2 de la ruta actual.
   *
   * La entrada se dispara con IntersectionObserver, no con ScrollTrigger: el
   * trigger de GSAP mide la posición del elemento al crearse, y en una landing
   * con un hero de 260vh esa medida llega antes de que el layout tenga altura,
   * así que el primer titular se disparaba fuera de pantalla y quedaba marcado
   * como animado sin que nadie lo viera. El observer no mide: reacciona.
   */
  private animateHeadings(): void {
    const gsap = this.gsap;
    if (!gsap) return;

    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('h1:not([data-motion]), h2:not([data-motion])'),
    ).filter((el) => !el.closest('.p-dialog, .p-datatable, [data-no-motion]'));

    const blocks = Array.from(
      document.querySelectorAll<HTMLElement>('[data-reveal]:not([data-motion])'),
    ).filter((el) => !el.closest('.p-dialog, .p-datatable, [data-no-motion]'));

    nodes.forEach((el) => el.setAttribute('data-motion', 'done'));
    blocks.forEach((el) => el.setAttribute('data-motion', 'done'));

    // El hero entra al cargar, no al scrollear.
    const hero = nodes.find((el) => el.id === 'hero-title');
    if (hero) {
      this.animateHeroTitle(hero);
      this.animateHeroSupport();
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          const el = entry.target as HTMLElement;
          if (el.tagName === 'H2') this.animateSectionHeading(el);
          else this.animateBlock(el);
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.01 },
    );

    nodes.filter((el) => el !== hero).forEach((el) => observer.observe(el));
    blocks.forEach((el) => observer.observe(el));
  }

  /** Titular de sección: barrido lateral desde fuera del viewport. */
  private animateSectionHeading(el: HTMLElement): void {
    const gsap = this.gsap;
    if (!gsap) return;
    const dir = el.getAttribute('data-motion-x') === 'right' ? 1 : -1;
    gsap.fromTo(
      el,
      { xPercent: dir * (this.reduceMotion ? 9 : 118), opacity: this.reduceMotion ? 0.2 : 0 },
      {
        xPercent: 0,
        opacity: 1,
        duration: this.reduceMotion ? 0.55 : 1.15,
        ease: 'expo.out',
        clearProps: 'transform,opacity',
      },
    );
  }

  /** Textos pequeños: revelado por máscara. Resto de bloques: subida corta. */
  private animateBlock(el: HTMLElement): void {
    const gsap = this.gsap;
    if (!gsap) return;

    if (el.getAttribute('data-reveal') === 'text') {
      gsap.fromTo(
        el,
        {
          clipPath: this.reduceMotion ? 'inset(0 0 35% 0)' : 'inset(0 0 100% 0)',
          y: this.reduceMotion ? 4 : 14,
        },
        {
          clipPath: 'inset(0 0 0% 0)',
          y: 0,
          duration: this.reduceMotion ? 0.45 : 0.95,
          ease: 'power3.out',
          clearProps: 'clip-path,transform',
        },
      );
      return;
    }

    gsap.fromTo(
      el,
      { y: this.reduceMotion ? 8 : 22, opacity: this.reduceMotion ? 0.3 : 0 },
      {
        y: 0,
        opacity: 1,
        duration: this.reduceMotion ? 0.4 : 0.75,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      },
    );
  }

  /** H1 del hero: cada línea barre desde fuera, recortada por el overflow del h1. */
  private animateHeroTitle(el: HTMLElement): void {
    const gsap = this.gsap;
    if (!gsap) return;
    const lines = Array.from(el.querySelectorAll<HTMLElement>(':scope > span'));
    if (!lines.length) return;

    gsap.set(lines, {
      xPercent: this.reduceMotion ? -18 : -118,
      skewX: this.reduceMotion ? 0 : 7,
    });
    gsap.to(lines, {
      xPercent: 0,
      skewX: 0,
      duration: this.reduceMotion ? 0.6 : 1.25,
      ease: 'expo.out',
      stagger: this.reduceMotion ? 0.06 : 0.17,
      delay: this.reduceMotion ? 0.3 : 0.55,
      clearProps: 'transform,opacity',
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

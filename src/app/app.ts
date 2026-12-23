import { Component, inject, signal, afterNextRender } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Toast } from 'primeng/toast';

import { SelectScrollGuardService } from '@services/select-scroll-guard.service';
import { TooltipViewportGuardService } from '@services/tooltip-viewport-guard.service';
import { ButtonHintService } from '@services/button-hint.service';
import { MotionService } from '@core/motion/motion.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Toast],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly title = signal('front-synapta');

  constructor() {
    // Guards globales de UI: se instancian una sola vez en el root.
    inject(SelectScrollGuardService);
    inject(TooltipViewportGuardService);
    inject(ButtonHintService);

    // Scroll suave (Lenis) y entrada de títulos (GSAP). Solo navegador.
    const motion = inject(MotionService);
    const router = inject(Router);
    afterNextRender(() => motion.start());
    router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => motion.refresh(e.urlAfterRedirects));
  }
}

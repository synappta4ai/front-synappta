import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { GuideService } from './guide.service';
import { GuideStep } from './guide.types';

/**
 * Capa 1 de la guía: el checklist del módulo.
 *
 * No es un modal ni un wizard: es una tarjeta que vive en el panel, tacha sola
 * los pasos cumplidos (mismos predicados que los coach marks) y deja reabrir la
 * guía en el paso que el usuario quiera. Cuando todo está cumplido se colapsa
 * sola para no ocupar sitio.
 */
@Component({
  selector: 'app-guide-checklist',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styles: [
    `
      :host {
        display: block;
      }

      .checklist {
        border: 1px solid var(--st-line, var(--color-surface-border));
        border-radius: var(--radius-lg);
        background: var(--st-panel, var(--color-surface));
        overflow: hidden;
      }

      .head {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 8px 10px;
        border: 0;
        background: transparent;
        color: var(--st-text-2, var(--color-ink-muted));
        font: inherit;
        font-size: 11.5px;
        font-weight: 700;
        text-align: left;
        cursor: pointer;
      }

      .head:hover {
        color: var(--color-ink);
      }

      .head .count {
        margin-left: auto;
        font-variant-numeric: tabular-nums;
        color: var(--color-ink-muted);
      }

      .head .chev {
        transition: transform 0.18s ease;
      }

      .head[aria-expanded='true'] .chev {
        transform: rotate(180deg);
      }

      .bar {
        height: 2px;
        background: var(--st-line, var(--color-surface-border));
      }

      .bar span {
        display: block;
        height: 100%;
        background: var(--color-accent);
        transition: width 0.3s ease;
      }

      ol {
        margin: 0;
        padding: 4px 6px 8px;
        list-style: none;
      }

      li + li {
        margin-top: 1px;
      }

      .item {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        width: 100%;
        padding: 6px 6px;
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--color-ink);
        font: inherit;
        font-size: 12px;
        text-align: left;
        cursor: pointer;
      }

      .item:hover {
        background: rgb(0 0 0 / 5%);
      }

      .dot {
        flex: 0 0 auto;
        display: grid;
        place-items: center;
        width: 15px;
        height: 15px;
        margin-top: 1px;
        border: 1px solid var(--st-line, var(--color-surface-border-strong));
        border-radius: var(--radius-full);
        font-size: 9px;
        font-weight: 700;
        color: transparent;
      }

      .item.done .dot {
        border-color: var(--color-success);
        background: var(--color-success);
        color: var(--color-success-ink);
      }

      .item.done .label {
        color: var(--color-ink-muted);
        text-decoration: line-through;
        text-decoration-thickness: 1px;
      }

      .label {
        line-height: 1.3;
      }

      .foot {
        display: flex;
        gap: 10px;
        padding: 0 10px 10px;
      }

      .link {
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--color-ink-muted);
        font: inherit;
        font-size: 11px;
        text-decoration: underline;
        text-underline-offset: 2px;
        cursor: pointer;
      }

      .link:hover {
        color: var(--color-ink);
      }
    `,
  ],
  template: `
    <div class="checklist">
      <button
        class="head"
        type="button"
        [attr.aria-expanded]="open()"
        (click)="open.set(!open())"
      >
        <i class="md md-lightbulb" aria-hidden="true"></i>
        {{ 'GUIDE.CHECKLIST_TITLE' | translate }}
        <span class="count">{{ doneCount() }}/{{ steps().length }}</span>
        <i class="md md-expand_more chev" aria-hidden="true"></i>
      </button>
      <div class="bar"><span [style.width.%]="percent()"></span></div>

      @if (open()) {
        <ol>
          @for (step of steps(); track step.id; let i = $index) {
            <li>
              <button
                class="item"
                [class.done]="guide.isDone(step)"
                type="button"
                (click)="startAt(i)"
              >
                <span class="dot" aria-hidden="true">✓</span>
                <span class="label">{{ step.titleKey | translate }}</span>
              </button>
            </li>
          }
        </ol>
        <div class="foot">
          <button class="link" type="button" (click)="restart()">
            {{ 'GUIDE.REPLAY' | translate }}
          </button>
          <button class="link" type="button" (click)="reset()">
            {{ 'GUIDE.RESET' | translate }}
          </button>
        </div>
      }
    </div>
  `,
})
export class GuideChecklist {
  readonly scope = input.required<string>();
  readonly steps = input.required<readonly GuideStep[]>();

  protected readonly guide = inject(GuideService);
  protected readonly open = signal(true);

  protected readonly doneCount = computed(() =>
    this.steps().filter((s) => this.guide.isDone(s)).length,
  );
  protected readonly percent = computed(() => {
    const total = this.steps().length || 1;
    return Math.round((this.doneCount() / total) * 100);
  });

  protected startAt(index: number): void {
    this.guide.startAt(this.scope(), this.steps(), index);
  }

  protected restart(): void {
    this.guide.start(this.scope(), this.steps());
  }

  protected reset(): void {
    this.guide.reset(this.scope());
    this.guide.start(this.scope(), this.steps());
  }
}

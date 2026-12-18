import { Component, DOCUMENT, ElementRef, Injector, afterNextRender, inject } from '@angular/core';
import { WatchActionNoticeService } from './watch-action-notice.service';

@Component({
  selector: 'app-watch-action-notice',
  host: {
    class:
      'fixed inset-x-0 bottom-0 z-90 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pointer-events-none print:hidden',
    'aria-live': 'polite',
    '(mouseenter)': 'notices.hold("hover", true)',
    '(mouseleave)': 'notices.hold("hover", false)',
    '(focusin)': 'notices.hold("focus", true)',
    '(focusout)': 'notices.hold("focus", contains($event.relatedTarget))',
  },
  template: `
    @if (notices.notice(); as notice) {
      <div
        class="relative overflow-hidden pointer-events-auto flex w-full max-w-xl items-center gap-2 rounded-lg pl-4 pr-1 py-1 shadow-lg bg-light-font text-light-bg-secondary dark:bg-dark-bg-secondary dark:text-dark-font dark:border dark:border-dark-border"
      >
        <p class="m-0 flex-1 min-w-0 py-1.5 text-sm line-clamp-2">{{ notice.message }}</p>
        @if (notice.change) {
          <button
            type="button"
            (click)="undo()"
            [disabled]="notices.undoing()"
            class="shrink-0 min-h-8 max-md:min-h-11 px-3 rounded-md border border-current/35 text-sm font-semibold cursor-pointer hover:bg-current/10 focus-visible:outline-current disabled:opacity-50"
          >
            Undo
          </button>
        }
        <button
          type="button"
          (click)="dismiss()"
          aria-label="Dismiss message"
          class="shrink-0 size-8 rounded-md text-base leading-none cursor-pointer hover:bg-current/10 focus-visible:outline-current"
        >
          <span aria-hidden="true">×</span>
        </button>
        @for (run of [notices.timerRun()]; track run) {
          <span
            class="countdown absolute inset-x-0 bottom-0 h-0.5 origin-left bg-current opacity-40"
            [style.animation-duration.ms]="notices.durationMs"
            aria-hidden="true"
          ></span>
        }
      </div>
    }
  `,
  styles: `
    .countdown {
      animation: countdown linear forwards;
    }
    :host(:hover) .countdown,
    :host(:focus-within) .countdown {
      animation-play-state: paused;
    }
    @media (prefers-reduced-motion: reduce) {
      .countdown {
        display: none;
      }
    }
    @keyframes countdown {
      to {
        transform: scaleX(0);
      }
    }
  `,
})
export class WatchActionNoticeComponent {
  protected readonly notices = inject(WatchActionNoticeService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  protected async undo() {
    await this.notices.undo();
    afterNextRender(
      () => {
        if (this.focusWasLost()) this.document.getElementById('main-content')?.focus();
        this.notices.hold('focus', this.contains(this.document.activeElement));
      },
      { injector: this.injector },
    );
  }

  protected dismiss() {
    this.document.getElementById('main-content')?.focus();
    this.notices.dismiss();
  }

  protected contains(target: EventTarget | null) {
    return target instanceof Node && this.host.contains(target);
  }

  private focusWasLost() {
    const active = this.document.activeElement;
    return !active || active === this.document.body;
  }
}

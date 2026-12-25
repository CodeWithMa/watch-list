import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { summarizeYear } from '../../domain/year-summary';
import { StatsService } from '../../services/stats.service';
import { WrappedCardComponent } from './wrapped-card/wrapped-card.component';
import { WrappedCard, buildCards } from './wrapped-cards';

const CARD_COLORS: Record<WrappedCard['id'], string> = {
  total: 'bg-accent-primary text-[#020b1c]',
  hours: 'bg-accent-warning text-[#1c1500]',
  'top-show': 'bg-dark-font text-light-font',
  genres: 'bg-status-paused-text-dark text-status-paused-bg-dark',
  'biggest-day': 'bg-[#e5484d] text-[#1c0304]',
  gap: 'bg-dark-hover text-dark-font',
  recommendations: 'bg-accent-success text-[#02140a]',
  'first-and-latest': 'bg-dark-font text-light-font',
  'viewer-type': 'bg-accent-primary text-[#020b1c]',
};

const SCROLL_STOPPED_MS = 120;
const HALF = 'md:basis-[calc(50%-0.75rem)]';
const THIRD = 'md:basis-[calc(33.333%-0.75rem)]';

const OVERVIEW_WIDTHS: Record<WrappedCard['id'], string> = {
  total: 'md:basis-[calc(66.666%-0.75rem)]',
  hours: THIRD,
  'top-show': HALF,
  genres: HALF,
  'biggest-day': THIRD,
  gap: THIRD,
  recommendations: THIRD,
  'first-and-latest': HALF,
  'viewer-type': HALF,
};

@Component({
  selector: 'app-wrapped',
  imports: [RouterLink, WrappedCardComponent],
  host: {
    '(document:keydown.arrowleft)': 'turn($event, -1)',
    '(document:keydown.arrowright)': 'turn($event, 1)',
  },
  template: `
    <a
      routerLink="/stats"
      class="text-sm text-light-font-secondary dark:text-dark-font-secondary hover:text-accent-primary"
      >Back to stats</a
    >
    <div class="mt-2 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <h1 #heading tabindex="-1" class="page-title scroll-mt-20 outline-none">Wrapped</h1>
      @if (years().length > 1) {
        <nav aria-label="Years" class="flex flex-wrap gap-1">
          @for (option of years(); track option) {
            <a
              [routerLink]="['/stats/wrapped', option]"
              [attr.aria-current]="option === year() ? 'page' : null"
              class="btn btn-sm aria-[current]:bg-light-hover dark:aria-[current]:bg-dark-hover"
              >{{ option }}</a
            >
          }
        </nav>
      }
      @if (isOverview()) {
        <button type="button" class="btn ml-auto" (click)="playAgain()">Play again</button>
      }
    </div>

    @if (cards().length === 0) {
      <div class="card p-8 text-center">
        <p class="m-0 mb-4 text-light-font-secondary dark:text-dark-font-secondary">
          Nothing watched in this year. There is no summary to show.
        </p>
        <a routerLink="/stats" class="btn btn-primary">Go to stats</a>
      </div>
    } @else {
      <div
        #scroller
        [class]="
          isOverview()
            ? 'flex flex-wrap gap-3'
            : 'mx-auto flex h-[clamp(20rem,calc(100dvh-19rem),52rem)] max-w-[430px] snap-x snap-mandatory overflow-x-auto rounded-2xl [scrollbar-width:none] motion-safe:scroll-smooth'
        "
        (scroll)="settleSoon()"
      >
        @for (card of cards(); track card.id) {
          <app-wrapped-card
            [card]="card"
            [class]="cardClass(card.id)"
            [inert]="!isOverview() && step() !== $index"
            [attr.tabindex]="isOverview() ? null : 0"
            [attr.role]="isOverview() ? null : 'group'"
            [attr.aria-label]="isOverview() ? null : 'Card ' + ($index + 1)"
          />
        }
      </div>
      @if (!isOverview()) {
        <div class="mt-4 flex items-center justify-center gap-3">
          <button type="button" class="btn" [disabled]="step() === 0" (click)="move(-1)">
            Back
          </button>
          <span
            aria-live="polite"
            class="min-w-14 text-center text-sm text-light-font-secondary dark:text-dark-font-secondary"
            >{{ position() }}</span
          >
          <button type="button" class="btn" (click)="next()">
            {{ isLast() ? 'See everything' : 'Next' }}
          </button>
        </div>
        <div class="mt-2 text-center">
          <button
            type="button"
            class="btn border-transparent dark:border-transparent"
            (click)="showOverview()"
          >
            Skip to overview
          </button>
        </div>
      }
    }
  `,
})
export class WrappedComponent {
  private readonly stats = inject(StatsService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  private settling?: ReturnType<typeof setTimeout>;

  protected readonly years = this.stats.wrappedYears;
  protected readonly year = computed(() => Number(this.params()?.get('year')));
  protected readonly cards = computed(() => {
    const summary = summarizeYear(this.stats.wrappedItems(), this.year());
    return summary ? buildCards(summary) : [];
  });
  private readonly place = linkedSignal<number, number | 'overview'>({
    source: this.year,
    computation: () => 0,
  });
  protected readonly step = computed(() => {
    const place = this.place();
    return place === 'overview' ? place : Math.max(0, Math.min(this.cards().length - 1, place));
  });
  protected readonly isOverview = computed(() => this.step() === 'overview');
  protected readonly isLast = computed(() => this.step() === this.cards().length - 1);
  protected readonly position = computed(
    () => `${Number(this.step()) + 1} of ${this.cards().length}`,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.settling));
    afterRenderEffect(() => {
      this.year();
      if (this.isOverview()) return;
      this.scroller()?.nativeElement.scrollTo({ left: 0, behavior: 'instant' });
    });
  }

  protected cardClass(id: WrappedCard['id']) {
    return this.isOverview()
      ? `${CARD_COLORS[id]} ${OVERVIEW_WIDTHS[id]} min-w-0 grow basis-full justify-between rounded-2xl p-6`
      : `${CARD_COLORS[id]} min-w-0 shrink-0 basis-full snap-start snap-always justify-center-safe overflow-y-auto px-6 py-8 outline-offset-[-4px]`;
  }

  protected move(change: number) {
    const step = this.step();
    const scroller = this.scroller()?.nativeElement;
    if (step === 'overview' || !scroller) return;
    const index = Math.max(0, Math.min(this.cards().length - 1, step + change));
    scroller.scrollLeft = index * scroller.clientWidth;
    this.showCard(index);
  }

  protected turn(event: Event, change: number) {
    if (this.isOverview() || this.cards().length === 0) return;
    event.preventDefault();
    this.move(change);
  }

  protected next() {
    if (this.isLast()) this.showOverview();
    else this.move(1);
  }

  protected settleSoon() {
    clearTimeout(this.settling);
    this.settling = setTimeout(() => this.settle(), SCROLL_STOPPED_MS);
  }

  private settle() {
    const scroller = this.scroller()?.nativeElement;
    if (!scroller || this.isOverview()) return;
    this.showCard(Math.round(scroller.scrollLeft / scroller.clientWidth));
  }

  protected showOverview() {
    this.place.set('overview');
    this.heading().nativeElement.focus();
  }

  protected playAgain() {
    this.place.set(0);
    this.heading().nativeElement.focus();
  }

  private showCard(index: number) {
    const scroller = this.scroller()?.nativeElement;
    const hadFocus = scroller?.contains(this.document.activeElement);
    this.place.set(index);
    if (!hadFocus) return;
    afterNextRender(
      () =>
        scroller
          ?.querySelector<HTMLElement>('app-wrapped-card:not([inert])')
          ?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }
}

import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { RoundRobinService } from '../../services/round-robin.service';
import { WatchListService } from '../../services/watch-list.service';
import { ItemCardComponent } from '../item-card/item-card.component';
import { ReadonlyItem as Item, ItemStatus } from '../../models/item.model';
import { isEpisodicType } from '../../domain/item.constants';
import { ProviderSettingsService } from '../../services/provider-settings.service';
import { watchActionFailure } from '../watch-action-feedback';
import { MutationFeedback } from '../mutation-feedback';
import { ConflictRecoveryComponent } from '../conflict-recovery/conflict-recovery.component';
import { deferralReturnDate } from '../../domain/availability-deferral';
import { DiscussionSettingsService } from '../../services/discussion-settings.service';
import { DiscussionLinkComponent } from '../discussion-link/discussion-link.component';
import { WatchActionNoticeService } from '../watch-action-notice/watch-action-notice.service';

@Component({
  selector: 'app-home',
  imports: [
    ItemCardComponent,
    CommonModule,
    RouterLink,
    ConflictRecoveryComponent,
    DiscussionLinkComponent,
  ],
  template: `
    <div>
      <h1 class="page-title mb-6">What should I watch now?</h1>
      <app-conflict-recovery [disabled]="actions.busy()" (recovered)="actions.error.set(null)" />
      @if (actions.error()) {
        <p role="alert" class="mb-4 text-sm text-accent-danger">{{ actions.error() }}</p>
      }
      @if (actions.sessionSuccess()) {
        <p role="status" class="mb-4 text-sm">Changed for this session only; not saved to disk.</p>
      }

      @if (lastWatched(); as entry) {
        <div class="flex flex-wrap items-center gap-3 mb-6 text-sm">
          <span
            >Last watched: {{ entry.itemTitle }}
            @if (entry.season && entry.episode) {
              — S{{ entry.season }}E{{ entry.episode }}
            }
          </span>
          <app-discussion-link [title]="entry.itemTitle" [type]="entry.itemType" [entry]="entry" />
        </div>
      }

      <div class="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8 justify-items-center">
        <div class="w-full max-w-[220px] justify-self-center">
          <h2
            class="m-0 mb-3 text-center text-sm font-medium text-light-font-secondary dark:text-dark-font-secondary"
          >
            Next Series
          </h2>
          @if (nextSeries(); as series) {
            <div class="w-full">
              <app-item-card [item]="series" />
              <div class="flex flex-wrap justify-center gap-2 mt-3">
                <button
                  (click)="markItem(nextSeries, 'watched')"
                  [disabled]="actions.busy()"
                  class="btn btn-sm btn-primary"
                >
                  Mark Watched
                </button>
                <button
                  type="button"
                  (click)="openDeferral()"
                  [disabled]="actions.busy()"
                  class="btn btn-sm"
                >
                  Not available yet
                </button>
                <button
                  (click)="markItem(nextSeries, 'paused')"
                  [disabled]="actions.busy()"
                  class="btn btn-sm"
                >
                  Pause
                </button>
                <button
                  (click)="markItem(nextSeries, 'dropped')"
                  [disabled]="actions.busy()"
                  class="btn btn-sm"
                >
                  Drop
                </button>
              </div>
            </div>
          } @else {
            <p
              class="w-full p-6 text-center text-sm rounded-lg border border-dashed border-light-border dark:border-dark-border text-light-font-muted dark:text-dark-font-muted"
            >
              @if (allDeferredUntil(); as until) {
                All aired episodes are temporarily deferred. Earliest return:
                {{ until | date: 'short' }} (local time).
              } @else if (hasSeries()) {
                @if (hasInProgressSeries()) {
                  No aired series episodes available
                } @else {
                  No series currently being watched
                }
              } @else {
                No series in your watch list
              }
            </p>
          }
          @if (deferringItem(); as target) {
            <div class="mt-4 p-3 border border-light-border dark:border-dark-border rounded-lg">
              <p class="text-sm mb-3">Defer {{ target.title }}'s current episode</p>
              <label
                for="deferral-hours"
                class="block text-sm mb-1 text-light-font-secondary dark:text-dark-font-secondary"
                >Hours</label
              >
              <input
                #hoursInput
                id="deferral-hours"
                type="number"
                min="1"
                step="1"
                [value]="deferralHours()"
                (input)="deferralHours.set(hoursInput.value)"
                [disabled]="actions.busy()"
                aria-describedby="deferral-preview"
                class="form-control"
              />
              <p id="deferral-preview" aria-live="polite" class="text-sm my-3">
                @if (returnDate(); as until) {
                  Returns {{ until | date: 'short' }} (local time)
                } @else {
                  Enter positive whole hours with a valid return date.
                }
              </p>
              <button
                type="button"
                (click)="confirmDeferral()"
                [disabled]="actions.busy() || !returnDate()"
                class="btn btn-sm btn-primary mr-2"
              >
                Confirm deferral
              </button>
              <button
                type="button"
                (click)="deferringItem.set(null)"
                [disabled]="actions.busy()"
                class="btn btn-sm"
              >
                Cancel
              </button>
            </div>
          }
        </div>

        <div class="w-full max-w-[220px] justify-self-center">
          <h2
            class="m-0 mb-3 text-center text-sm font-medium text-light-font-secondary dark:text-dark-font-secondary"
          >
            Next Movie
          </h2>
          @if (nextMovie(); as movie) {
            <div class="w-full">
              <app-item-card [item]="movie" />
              <div class="flex flex-wrap justify-center gap-2 mt-3">
                <button
                  (click)="markItem(nextMovie, 'watched')"
                  [disabled]="actions.busy()"
                  class="btn btn-sm btn-primary"
                >
                  Mark Watched
                </button>
                <button
                  (click)="markItem(nextMovie, 'paused')"
                  [disabled]="actions.busy()"
                  class="btn btn-sm"
                >
                  Pause
                </button>
                <button
                  (click)="markItem(nextMovie, 'dropped')"
                  [disabled]="actions.busy()"
                  class="btn btn-sm"
                >
                  Drop
                </button>
              </div>
            </div>
          } @else {
            <p
              class="w-full p-6 text-center text-sm rounded-lg border border-dashed border-light-border dark:border-dark-border text-light-font-muted dark:text-dark-font-muted"
            >
              @if (hasMovies()) {
                No movies currently being watched
              } @else {
                No movies in your watch list
              }
            </p>
          }
        </div>
      </div>

      <div class="border-t border-light-border dark:border-dark-border pt-6 mt-6">
        <h2 class="section-title">Backlog</h2>
        @if (backlogItems().length > 0) {
          <div class="card overflow-hidden">
            @for (item of backlogItems(); track item.id) {
              <div
                class="flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-light-border dark:border-dark-border last:border-b-0"
              >
                <div class="min-w-0 flex items-center gap-3">
                  <a
                    [routerLink]="['/items', item.id]"
                    class="truncate no-underline text-sm font-medium text-light-font dark:text-dark-font hover:text-accent-primary"
                    >{{ item.title }}</a
                  >
                  <span
                    class="shrink-0 rounded-md bg-light-hover dark:bg-dark-hover px-1.5 py-0.5 text-xs capitalize text-light-font-secondary dark:text-dark-font-secondary"
                    >{{ item.type }}</span
                  >
                </div>
                <div class="flex shrink-0 gap-2">
                  <button
                    (click)="startBacklogItem(item.id)"
                    [disabled]="actions.busy()"
                    class="btn btn-sm"
                  >
                    Add to currently watching
                  </button>
                  <button
                    (click)="dropBacklogItem(item.id)"
                    [disabled]="actions.busy()"
                    class="btn btn-sm"
                  >
                    Drop
                  </button>
                </div>
              </div>
            }
          </div>
        } @else {
          <p
            class="card p-6 text-center text-sm text-light-font-secondary dark:text-dark-font-secondary"
          >
            No items in backlog
          </p>
        }
      </div>

      <div class="border-t border-light-border dark:border-dark-border pt-6 mt-6">
        <h2 class="section-title">Paused</h2>
        @if (pausedItems().length > 0) {
          <div class="card overflow-hidden">
            @for (item of pausedItems(); track item.id) {
              <div
                class="flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-light-border dark:border-dark-border last:border-b-0"
              >
                <div class="min-w-0 flex items-center gap-3">
                  <a
                    [routerLink]="['/items', item.id]"
                    class="truncate no-underline text-sm font-medium text-light-font dark:text-dark-font hover:text-accent-primary"
                    >{{ item.title }}</a
                  >
                  <span
                    class="shrink-0 rounded-md bg-light-hover dark:bg-dark-hover px-1.5 py-0.5 text-xs capitalize text-light-font-secondary dark:text-dark-font-secondary"
                    >{{ item.type }}</span
                  >
                </div>
                <div class="flex shrink-0 gap-2">
                  <button
                    (click)="resumePausedItem(item.id)"
                    [disabled]="actions.busy()"
                    class="btn btn-sm"
                  >
                    Resume
                  </button>
                  <button
                    (click)="dropPausedItem(item.id)"
                    [disabled]="actions.busy()"
                    class="btn btn-sm"
                  >
                    Drop
                  </button>
                </div>
              </div>
            }
          </div>
        } @else {
          <p
            class="card p-6 text-center text-sm text-light-font-secondary dark:text-dark-font-secondary"
          >
            No items paused
          </p>
        }
      </div>
    </div>
  `,
})
export class HomeComponent {
  private roundRobinService = inject(RoundRobinService);
  private watchListService = inject(WatchListService);
  private providerSettings = inject(ProviderSettingsService);
  private discussionSettings = inject(DiscussionSettingsService);
  readonly lastWatched = computed(() => {
    if (!this.discussionSettings.settings().enabled) return null;
    const hideAdult = this.providerSettings.settings().adultDisplayMode === 'hide';
    const visibleIds = hideAdult
      ? new Set(
          this.watchListService
            .items()
            .filter((item) => !item.isAdult)
            .map((item) => item.id),
        )
      : null;
    return (
      this.watchListService
        .history()
        .find((entry) => !entry.isDeleted && (!visibleIds || visibleIds.has(entry.itemId))) ?? null
    );
  });
  readonly actions = new MutationFeedback(watchActionFailure);
  private readonly notices = inject(WatchActionNoticeService);

  nextSeries = this.roundRobinService.nextSeries;
  nextMovie = this.roundRobinService.nextMovie;
  readonly allDeferredUntil = this.roundRobinService.allDeferredUntil;
  readonly deferringItem = signal<Item | null>(null);
  readonly deferralHours = signal('1');
  private readonly durationHours = computed(() =>
    /^\d+$/.test(this.deferralHours()) ? Number(this.deferralHours()) : NaN,
  );
  private readonly previewNow = signal(Date.now());
  readonly returnDate = computed(() => deferralReturnDate(this.durationHours(), this.previewNow()));

  constructor() {
    effect((onCleanup) => {
      if (!this.deferringItem()) return;
      const timer = setInterval(() => this.previewNow.set(Date.now()), 1000);
      onCleanup(() => clearInterval(timer));
    });
  }

  openDeferral() {
    const item = this.nextSeries();
    if (!item || this.actions.busy()) return;
    this.deferralHours.set('1');
    this.previewNow.set(Date.now());
    this.deferringItem.set(item);
  }

  async confirmDeferral() {
    const item = this.deferringItem();
    const hours = this.durationHours();
    if (!item || !deferralReturnDate(hours)) return;
    const result = await this.notices.run(
      this.actions,
      () =>
        this.watchListService.deferEpisode(
          item.id,
          hours,
          item.progress ?? { season: 1, episode: 1 },
        ),
      'Could not save the availability deferral.',
    );
    if (result) this.deferringItem.set(null);
  }

  backlogItems = computed(() => this.visibleNewestFirst('not-started'));

  pausedItems = computed(() => this.visibleNewestFirst('paused'));

  protected hasSeries = computed(() =>
    this.watchListService.items().some((item) => isEpisodicType(item.type)),
  );
  protected hasMovies = computed(() =>
    this.watchListService.items().some((item) => item.type === 'movie'),
  );
  protected hasInProgressSeries = computed(
    () => this.watchListService.inProgressSeries().length > 0,
  );

  markItem(
    getter: () => Item | null | undefined,
    action: 'watched' | 'completed' | 'dropped' | 'paused',
  ) {
    const item = getter();
    if (!item) return;
    return this.notices.run(
      this.actions,
      () => {
        if (action === 'watched') return this.watchListService.markWatched(item.id);
        if (action === 'completed') return this.watchListService.markCompleted(item.id);
        if (action === 'dropped') return this.watchListService.markDropped(item.id);
        return this.watchListService.markPaused(item.id);
      },
      'Could not save the watch action.',
    );
  }

  startBacklogItem(itemId: string) {
    return this.notices.run(
      this.actions,
      () => this.watchListService.markStarted(itemId),
      'Could not start the item.',
    );
  }

  dropBacklogItem(itemId: string) {
    return this.notices.run(
      this.actions,
      () => this.watchListService.markDropped(itemId),
      'Could not drop the item.',
    );
  }

  resumePausedItem(itemId: string) {
    return this.startBacklogItem(itemId);
  }

  dropPausedItem(itemId: string) {
    return this.dropBacklogItem(itemId);
  }

  private visibleNewestFirst(status: ItemStatus) {
    const hideAdult = this.providerSettings.settings().adultDisplayMode === 'hide';
    return this.watchListService
      .items()
      .filter((item) => item.status === status && !(hideAdult && item.isAdult))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

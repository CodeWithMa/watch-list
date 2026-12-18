import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { WatchListService } from '../../services/watch-list.service';
import { GroupService } from '../../services/group.service';
import { RoundRobinService } from '../../services/round-robin.service';
import { injectPosterUrl } from '../../services/poster-reader';
import { ItemStatus } from '../../models/item.model';
import { TimeAgoComponent } from '../time-ago/time-ago.component';
import { getMostRecentWatchDate } from '../../utils/progress.utils';
import { getPlaceholderUrl } from '../../utils/tmdb-image.utils';
import { isEpisodicType } from '../../domain/item.constants';
import { watchActionFailure } from '../watch-action-feedback';
import { MutationFeedback } from '../mutation-feedback';
import { ConflictRecoveryComponent } from '../conflict-recovery/conflict-recovery.component';
import { DiscussionLinkComponent } from '../discussion-link/discussion-link.component';
import {
  canSnoozeCurrentSeason,
  getCurrentSeason,
  isValidSnoozeCount,
} from '../../domain/episode-release';
import { WatchActionNoticeService } from '../watch-action-notice/watch-action-notice.service';

type QuickAction = 'watched' | 'started' | 'paused' | 'dropped';

@Component({
  selector: 'app-item-view',
  imports: [
    DatePipe,
    RouterLink,
    TimeAgoComponent,
    ConflictRecoveryComponent,
    DiscussionLinkComponent,
  ],
  template: `
    <div>
      <app-conflict-recovery [disabled]="actions.busy()" (recovered)="actions.error.set(null)" />
      @if (item(); as currentItem) {
        <div class="flex items-center justify-between mb-6">
          <h1 class="m-0">{{ currentItem.title }}</h1>
          <div class="flex gap-2">
            <a
              [routerLink]="['/items', currentItem.id, 'edit']"
              class="px-6 py-3 bg-accent-primary text-white no-underline rounded font-medium hover:bg-accent-primary-hover"
              >Edit Item</a
            >
          </div>
        </div>

        <div
          class="border border-light-border dark:border-dark-border rounded-lg bg-light-bg-secondary dark:bg-dark-bg-secondary p-6 mb-6"
        >
          <div class="flex flex-col gap-6 sm:flex-row">
            <img
              [src]="posterUrl()"
              [alt]="currentItem.title + ' poster'"
              class="w-full max-w-[180px] aspect-[2/3] object-cover rounded"
            />

            <dl class="grid grid-cols-1 gap-4 flex-1 m-0 sm:grid-cols-2">
              <div>
                <dt class="text-sm text-light-font-muted dark:text-dark-font-muted">Type</dt>
                <dd class="m-0 capitalize">{{ currentItem.type }}</dd>
              </div>
              <div>
                <dt class="text-sm text-light-font-muted dark:text-dark-font-muted">Status</dt>
                <dd class="m-0 capitalize">{{ currentItem.status.replace('-', ' ') }}</dd>
              </div>
              <div>
                <dt class="text-sm text-light-font-muted dark:text-dark-font-muted">Group</dt>
                <dd class="m-0">{{ groupName() ?? 'Ungrouped' }}</dd>
              </div>
              <div>
                <dt class="text-sm text-light-font-muted dark:text-dark-font-muted">Added</dt>
                <dd class="m-0">{{ currentItem.createdAt | date: 'medium' }}</dd>
              </div>
              <div>
                <dt class="text-sm text-light-font-muted dark:text-dark-font-muted">
                  Last watched
                </dt>
                <dd class="m-0">
                  @if (hasWatchHistory()) {
                    <app-time-ago [date]="lastWatchedDate()" />
                  } @else {
                    Never
                  }
                </dd>
              </div>
              @if (currentItem.progress) {
                <div>
                  <dt class="text-sm text-light-font-muted dark:text-dark-font-muted">Progress</dt>
                  <dd class="m-0 font-mono">
                    S{{ currentItem.progress.season }}E{{ currentItem.progress.episode }}
                  </dd>
                </div>
              }
            </dl>
          </div>
        </div>

        <section class="mb-6">
          <h2 class="text-xl mb-3">Quick Actions</h2>
          @if (deferralUntil(); as until) {
            <div class="mb-4 p-4 border border-light-border dark:border-dark-border rounded">
              <p class="text-sm mb-2">
                Availability deferred until {{ until | date: 'short' }} (local time).
              </p>
              <button
                type="button"
                (click)="clearDeferral()"
                [disabled]="actions.busy()"
                class="px-4 py-2 border border-light-border dark:border-dark-border rounded bg-light-bg-primary dark:bg-dark-bg-primary text-light-font dark:text-dark-font cursor-pointer hover:border-accent-primary disabled:opacity-50"
              >
                Clear deferral
              </button>
            </div>
          }
          <div class="flex flex-wrap gap-2">
            @for (action of quickActions(); track action.label) {
              <button
                type="button"
                (click)="runAction(action.action)"
                [disabled]="actions.busy()"
                class="px-4 py-2 border border-light-border dark:border-dark-border rounded bg-light-bg-primary dark:bg-dark-bg-primary text-light-font dark:text-dark-font cursor-pointer hover:border-accent-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {{ action.label }}
              </button>
            }
            @if (showReleaseDelayControls()) {
              <button
                type="button"
                (click)="changeReleaseDelay(1)"
                [disabled]="actions.busy() || !canSnooze()"
                class="px-4 py-2 border border-light-border dark:border-dark-border rounded bg-light-bg-primary dark:bg-dark-bg-primary text-light-font dark:text-dark-font cursor-pointer hover:border-accent-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Snooze 1 week
              </button>
              @if (canRemoveDelay()) {
                <button
                  type="button"
                  (click)="changeReleaseDelay(-1)"
                  [disabled]="actions.busy()"
                  class="px-4 py-2 border border-light-border dark:border-dark-border rounded bg-light-bg-primary dark:bg-dark-bg-primary text-light-font dark:text-dark-font cursor-pointer hover:border-accent-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Remove 1 week delay
                </button>
              }
            }
          </div>
          @if (actions.error()) {
            <p role="alert" class="mt-3 text-sm text-accent-danger">{{ actions.error() }}</p>
          }
          @if (actions.sessionSuccess()) {
            <p role="status" class="mt-3 text-sm">
              Changed for this session only; not saved to disk.
            </p>
          }
        </section>

        <section>
          <h2 class="text-xl mb-3">Watch History</h2>
          @if (watchHistory().length === 0) {
            <p
              class="p-8 text-center bg-light-bg-secondary dark:bg-dark-bg-secondary rounded-lg border border-light-border dark:border-dark-border"
            >
              No watch history yet.
            </p>
          } @else {
            <ol class="space-y-2 list-none p-0 m-0">
              @for (entry of watchHistory(); track $index) {
                <li
                  class="flex flex-wrap items-center gap-4 px-5 py-3 bg-light-bg-secondary dark:bg-dark-bg-secondary rounded-lg border border-light-border dark:border-dark-border"
                >
                  <span>{{ entry.date | date: 'medium' }}</span>
                  @if (entry.season) {
                    <span
                      class="text-xs bg-accent-primary/10 text-accent-primary px-2 py-0.5 rounded-full font-medium"
                      >S{{ entry.season }}E{{ entry.episode }}</span
                    >
                  }
                  <app-discussion-link
                    [title]="currentItem.title"
                    [type]="currentItem.type"
                    [entry]="entry"
                  />
                </li>
              }
            </ol>
          }
        </section>
      } @else {
        <div class="text-center px-8 py-16">
          <h2 class="mb-4">Item not found</h2>
          <a [routerLink]="['/items']">Back to Items</a>
        </div>
      }
    </div>
  `,
})
export class ItemViewComponent {
  private route = inject(ActivatedRoute);
  private watchListService = inject(WatchListService);
  private groupService = inject(GroupService);
  private roundRobinService = inject(RoundRobinService);

  private readonly quickActionsByStatus: Record<
    ItemStatus,
    readonly { label: string; action: QuickAction }[]
  > = {
    'not-started': [
      { label: 'Mark Watched', action: 'watched' },
      { label: 'Start', action: 'started' },
      { label: 'Drop', action: 'dropped' },
    ],
    'in-progress': [
      { label: 'Mark Watched', action: 'watched' },
      { label: 'Pause', action: 'paused' },
      { label: 'Drop', action: 'dropped' },
    ],
    paused: [
      { label: 'Resume', action: 'started' },
      { label: 'Drop', action: 'dropped' },
    ],
    completed: [{ label: 'Start', action: 'started' }],
    dropped: [{ label: 'Start', action: 'started' }],
  };

  readonly paramMap = toSignal(this.route.paramMap);

  readonly item = computed(() => {
    const id = this.paramMap()?.get('id');
    return id ? (this.watchListService.items().find((item) => item.id === id) ?? null) : null;
  });
  readonly groupName = computed(() => {
    const item = this.item();
    return item
      ? (this.groupService.groups().find((group) => group.id === item.groupId)?.name ?? null)
      : null;
  });
  readonly lastWatchedDate = computed(() => {
    const item = this.item();
    return item && this.hasWatchHistory() ? getMostRecentWatchDate(item) : '';
  });
  readonly hasWatchHistory = computed(() => (this.item()?.watchHistory.length ?? 0) > 0);
  private readonly storedPosterUrl = injectPosterUrl(() => this.item()?.posterId);
  readonly posterUrl = computed(() => this.storedPosterUrl() ?? getPlaceholderUrl());
  readonly watchHistory = computed(() =>
    [...(this.item()?.watchHistory ?? [])].sort(
      (left, right) => new Date(right.date).getTime() - new Date(left.date).getTime(),
    ),
  );
  readonly quickActions = computed(() => {
    const item = this.item();
    if (!item) return [];

    return this.quickActionsByStatus[item.status];
  });
  readonly showReleaseDelayControls = computed(() => {
    const item = this.item();
    return !!item && isEpisodicType(item.type) && item.status === 'in-progress';
  });
  readonly deferralUntil = computed(() => {
    const item = this.item();
    return item ? this.roundRobinService.activeDeferralUntil(item) : null;
  });
  readonly currentSeason = computed(() => {
    const item = this.item();
    return item ? getCurrentSeason(item) : undefined;
  });
  readonly snoozeCount = computed(() => this.currentSeason()?.snoozeCount ?? 0);
  readonly canSnooze = computed(() => {
    const item = this.item();
    return !!item && canSnoozeCurrentSeason(item);
  });
  readonly canRemoveDelay = computed(
    () => isValidSnoozeCount(this.snoozeCount()) && this.snoozeCount() > 0,
  );
  readonly actions = new MutationFeedback(watchActionFailure);
  private readonly notices = inject(WatchActionNoticeService);

  clearDeferral() {
    const item = this.item();
    if (!item) return;
    return this.notices.run(
      this.actions,
      () => this.watchListService.clearDeferral(item.id),
      'Unable to clear the availability deferral.',
    );
  }

  runAction(action: QuickAction) {
    const item = this.item();
    if (!item) return;

    return this.notices.run(
      this.actions,
      () => {
        if (action === 'watched') return this.watchListService.markWatched(item.id);
        if (action === 'started') return this.watchListService.markStarted(item.id);
        if (action === 'paused') return this.watchListService.markPaused(item.id);
        return this.watchListService.markDropped(item.id);
      },
      'Could not save the watch action.',
    );
  }

  changeReleaseDelay(change: 1 | -1) {
    const item = this.item();
    if (!item || !this.showReleaseDelayControls()) return;
    if (change === 1 ? !this.canSnooze() : !this.canRemoveDelay()) return;
    return this.notices.run(
      this.actions,
      () =>
        change === 1
          ? this.watchListService.snoozeOneWeek(item.id)
          : this.watchListService.removeOneWeekDelay(item.id),
      'Could not save the release delay.',
    );
  }
}

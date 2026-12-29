import { DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ITEM_TYPE_LABELS } from '../../domain/item.constants';
import { StatsService } from '../../services/stats.service';
import { yearLabel } from '../wrapped/year-label';
import { StatsHeatmapComponent } from './stats-heatmap/stats-heatmap.component';
import { StatsDailyActivityComponent } from './stats-daily-activity/stats-daily-activity.component';
import { StatsViewerTypeComponent } from './stats-viewer-type/stats-viewer-type.component';

@Component({
  selector: 'app-stats',
  imports: [
    DecimalPipe,
    RouterLink,
    StatsHeatmapComponent,
    StatsDailyActivityComponent,
    StatsViewerTypeComponent,
  ],
  template: `
    <div>
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 class="page-title">Stats</h1>
        @if (wrapped(); as link) {
          <a [routerLink]="['/stats/wrapped', link.year]" class="btn btn-primary">{{
            link.label
          }}</a>
        }
      </div>

      @if (totalItems() === 0 && history().length === 0) {
        <div class="card text-center p-12">
          <div class="text-3xl mb-3 opacity-30">📊</div>
          <p class="text-light-font-secondary dark:text-dark-font-secondary mb-2">
            No data to show yet.
          </p>
          <p class="text-sm text-light-font-muted dark:text-dark-font-muted mb-4">
            Add items and start watching to see your stats!
          </p>
          <a [routerLink]="['/items']" class="btn btn-primary">Browse Items</a>
        </div>
      } @else {
        <div class="space-y-6">
          <section>
            <h2 class="section-title">Overview</h2>
            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-primary">{{ totalItems() }}</div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Total Items
                </div>
              </div>
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-info">{{ inProgressCount() }}</div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Watching
                </div>
              </div>
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-success">{{ completedCount() }}</div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Completed
                </div>
              </div>
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-danger">{{ droppedCount() }}</div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Dropped
                </div>
              </div>
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-warning">
                  {{ totalEpisodesWatched() }}
                </div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Episodes
                </div>
              </div>
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-light-font dark:text-dark-font">
                  {{ history().length }}
                </div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Watch Entries
                </div>
              </div>
            </div>
          </section>

          <section>
            <h2 class="section-title">Viewer Type</h2>
            <app-stats-viewer-type [viewerType]="viewerType()" />
          </section>

          <section>
            <h2 class="section-title">Activity</h2>
            <div class="card p-5">
              <app-stats-heatmap [historyEntries]="history()" />
            </div>
          </section>

          <section>
            <h2 class="section-title">Daily Activity</h2>
            <div class="card p-5">
              <app-stats-daily-activity [historyEntries]="history()" />
            </div>
          </section>

          <section>
            <h2 class="section-title">Streaks</h2>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-warning">{{ currentStreak() }}</div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Current Streak (days)
                </div>
              </div>
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-primary">{{ longestStreak() }}</div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Longest Streak (days)
                </div>
              </div>
              <div class="card p-4 text-center">
                <div class="text-xl font-semibold text-accent-success">
                  {{ totalDaysWatched() }}
                </div>
                <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                  Total Days Watched
                </div>
              </div>
            </div>
          </section>

          @if (recommendations(); as outcomes) {
            <section>
              <h2 class="section-title">Recommendations</h2>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div class="card p-4 text-center">
                  <div class="text-xl font-semibold text-accent-primary">
                    {{ outcomes.hitRate }}%
                  </div>
                  <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                    Hit Rate
                  </div>
                </div>
                <div class="card p-4 text-center">
                  <div class="text-xl font-semibold text-accent-success">
                    {{ outcomes.followed }}
                  </div>
                  <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                    Followed
                  </div>
                </div>
                <div class="card p-4 text-center">
                  <div class="text-xl font-semibold text-accent-warning">{{ outcomes.dodged }}</div>
                  <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                    Dodged
                  </div>
                </div>
                <div class="card p-4 text-center">
                  <div class="text-xl font-semibold text-accent-danger">
                    {{ outcomes.rejected }}
                  </div>
                  <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                    Rejected
                  </div>
                </div>
              </div>
            </section>
          }

          @if (watchTime(); as time) {
            <section>
              <h2 class="section-title">Watch Time</h2>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="card p-4 text-center">
                  <div class="text-xl font-semibold text-accent-primary">
                    ~{{ time.hours | number: '1.0-1' }}
                  </div>
                  <div class="text-xs text-light-font-muted dark:text-dark-font-muted mt-1">
                    Hours Watched (estimate)
                  </div>
                  @if (time.missingRuntimeCount > 0) {
                    <p class="m-0 mt-3 text-xs text-light-font-muted dark:text-dark-font-muted">
                      {{ time.missingRuntimeCount }}
                      {{
                        time.missingRuntimeCount === 1
                          ? 'watched title has no runtime'
                          : 'watched titles have no runtime'
                      }}
                    </p>
                  }
                </div>
                @if (time.topGenres.length > 0) {
                  <div class="card p-4">
                    <h3
                      class="m-0 mb-3 text-sm font-medium text-light-font-secondary dark:text-dark-font-secondary"
                    >
                      Top Genres
                    </h3>
                    <div class="space-y-2">
                      @for (genre of time.topGenres; track genre.name) {
                        <div class="flex justify-between gap-3 text-sm">
                          <span
                            class="min-w-0 break-words text-light-font-muted dark:text-dark-font-muted"
                            >{{ genre.name }}</span
                          >
                          <span class="font-medium text-light-font dark:text-dark-font shrink-0"
                            >{{ genre.hours | number: '1.0-1' }} h</span
                          >
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            </section>
          }

          @if (mostWatchedItems().length > 0) {
            <section>
              <h2 class="section-title">Most Watched</h2>
              <div class="card overflow-hidden">
                @for (item of mostWatchedItems(); track item.id; let i = $index) {
                  <div
                    class="flex items-center gap-3 px-4 py-2 border-b border-light-border-light dark:border-dark-border-light last:border-b-0 hover:bg-light-hover dark:hover:bg-dark-hover transition-colors"
                  >
                    <span
                      class="text-sm font-mono text-light-font-muted dark:text-dark-font-muted w-6 text-right"
                      >{{ i + 1 }}</span
                    >
                    <div
                      class="w-1.5 h-1.5 rounded-full shrink-0"
                      [class.bg-accent-primary]="item.type === 'series'"
                      [class.bg-accent-success]="item.type === 'movie'"
                      [class.bg-accent-info]="item.type === 'ova'"
                      [class.bg-accent-warning]="item.type === 'ona'"
                    ></div>
                    <a
                      [routerLink]="['/items', item.id]"
                      class="flex-1 truncate no-underline text-sm font-medium text-light-font dark:text-dark-font hover:text-accent-primary transition-colors"
                    >
                      {{ item.title }}
                    </a>
                    <span
                      class="text-xs px-1.5 py-0.5 rounded-md bg-light-hover dark:bg-dark-hover text-light-font-secondary dark:text-dark-font-secondary shrink-0"
                      >{{ typeLabels[item.type] }}</span
                    >
                    <span
                      class="text-sm font-mono font-medium text-light-font dark:text-dark-font shrink-0"
                      >{{ item.watchHistory.length }}</span
                    >
                    <span class="text-xs text-light-font-muted dark:text-dark-font-muted shrink-0"
                      >entries</span
                    >
                  </div>
                }
              </div>
            </section>
          }

          <section>
            <h2 class="section-title">Breakdown</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="card p-4">
                <h3
                  class="m-0 mb-3 text-sm font-medium text-light-font-secondary dark:text-dark-font-secondary"
                >
                  Series
                </h3>
                <div class="space-y-2">
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">In Progress</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      seriesCountByStatus()['in-progress']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Paused</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      seriesCountByStatus()['paused']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Completed</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      seriesCountByStatus()['completed']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Dropped</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      seriesCountByStatus()['dropped']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Not Started</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      seriesCountByStatus()['not-started']
                    }}</span>
                  </div>
                  <div
                    class="border-t border-light-border-light dark:border-dark-border-light pt-2 mt-2 flex justify-between text-sm"
                  >
                    <span class="text-light-font-muted dark:text-dark-font-muted"
                      >Avg. Episodes / Active</span
                    >
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      avgEpisodesPerActiveSeries()
                    }}</span>
                  </div>
                </div>
              </div>
              <div class="card p-4">
                <h3
                  class="m-0 mb-3 text-sm font-medium text-light-font-secondary dark:text-dark-font-secondary"
                >
                  Movies
                </h3>
                <div class="space-y-2">
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">In Progress</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      moviesCountByStatus()['in-progress']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Paused</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      moviesCountByStatus()['paused']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Completed</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      moviesCountByStatus()['completed']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Dropped</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      moviesCountByStatus()['dropped']
                    }}</span>
                  </div>
                  <div class="flex justify-between text-sm">
                    <span class="text-light-font-muted dark:text-dark-font-muted">Not Started</span>
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      moviesCountByStatus()['not-started']
                    }}</span>
                  </div>
                  <div
                    class="border-t border-light-border-light dark:border-dark-border-light pt-2 mt-2 flex justify-between text-sm"
                  >
                    <span class="text-light-font-muted dark:text-dark-font-muted"
                      >Avg. Time to Complete</span
                    >
                    <span class="font-medium text-light-font dark:text-dark-font">{{
                      avgTimeToComplete()
                    }}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class StatsComponent {
  private statsService = inject(StatsService);

  readonly typeLabels = ITEM_TYPE_LABELS;
  items = this.statsService.items;
  history = this.statsService.history;

  totalItems = this.statsService.totalItems;
  inProgressCount = this.statsService.inProgressCount;
  completedCount = this.statsService.completedCount;
  droppedCount = this.statsService.droppedCount;
  totalEpisodesWatched = this.statsService.totalEpisodesWatched;
  seriesCountByStatus = this.statsService.seriesCountByStatus;
  moviesCountByStatus = this.statsService.moviesCountByStatus;
  mostWatchedItems = this.statsService.mostWatchedItems;
  avgEpisodesPerActiveSeries = this.statsService.avgEpisodesPerActiveSeries;
  avgTimeToComplete = this.statsService.avgTimeToComplete;
  totalDaysWatched = this.statsService.totalDaysWatched;
  currentStreak = this.statsService.currentStreak;
  longestStreak = this.statsService.longestStreak;
  recommendations = this.statsService.recommendations;
  watchTime = this.statsService.watchTime;
  viewerType = this.statsService.viewerType;
  wrapped = computed(() => {
    const years = this.statsService.wrappedYears();
    const thisYear = new Date().getFullYear();
    const year = years.includes(thisYear) ? thisYear : years.at(0);
    return year === undefined ? null : { year, label: yearLabel(year) };
  });
}

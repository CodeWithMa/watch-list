import { Injectable, inject, computed } from '@angular/core';
import { WatchListService } from './watch-list.service';
import { daysBetween, toLocalDateKey, toLocalDateKeyFromISO } from '../utils/date.utils';
import { isEpisodicType } from '../domain/item.constants';
import { summarizeRecommendations } from '../domain/recommendation-outcomes';
import { VIEWER_TYPE_DAYS, findViewerType } from '../domain/viewer-type';
import { summarizeWatchTime } from '../domain/watch-time';
import { watchedYears } from '../domain/year-summary';
import { ItemStatus } from '../models/item.model';
import { ProviderSettingsService } from './provider-settings.service';

function emptyStatusCounts(): Record<ItemStatus, number> {
  return { 'not-started': 0, 'in-progress': 0, paused: 0, completed: 0, dropped: 0 };
}

@Injectable({ providedIn: 'root' })
export class StatsService {
  private watchListService = inject(WatchListService);
  private providerSettings = inject(ProviderSettingsService);

  items = this.watchListService.items;
  history = this.watchListService.history;

  totalItems = computed(() => this.items().length);

  inProgressCount = computed(() => this.items().filter((i) => i.status === 'in-progress').length);
  completedCount = computed(() => this.items().filter((i) => i.status === 'completed').length);
  droppedCount = computed(() => this.items().filter((i) => i.status === 'dropped').length);

  totalEpisodesWatched = computed(() => {
    let count = 0;
    for (const item of this.items()) {
      if (isEpisodicType(item.type)) {
        count += item.watchHistory.length;
      }
    }
    return count;
  });

  seriesCountByStatus = computed(() => {
    const counts = emptyStatusCounts();
    for (const item of this.items()) {
      if (isEpisodicType(item.type)) {
        counts[item.status]++;
      }
    }
    return counts;
  });

  moviesCountByStatus = computed(() => {
    const counts = emptyStatusCounts();
    for (const item of this.items()) {
      if (item.type === 'movie') {
        counts[item.status]++;
      }
    }
    return counts;
  });

  mostWatchedItems = computed(() => {
    return [...this.items()]
      .filter((i) => i.watchHistory.length > 0)
      .sort((a, b) => b.watchHistory.length - a.watchHistory.length)
      .slice(0, 10);
  });

  avgEpisodesPerActiveSeries = computed(() => {
    const activeSeries = this.items().filter(
      (i) => isEpisodicType(i.type) && i.status === 'in-progress',
    );
    if (activeSeries.length === 0) return '0';
    const totalEps = activeSeries.reduce((sum, s) => sum + s.watchHistory.length, 0);
    return (totalEps / activeSeries.length).toFixed(1);
  });

  avgTimeToComplete = computed(() => {
    const completed = this.items().filter(
      (i) => i.type === 'movie' && i.status === 'completed' && i.watchHistory.length > 0,
    );
    if (completed.length === 0) return 'N/A';
    const totalMs = completed.reduce((sum, item) => {
      const created = new Date(item.createdAt).getTime();
      const lastWatch = new Date(item.watchHistory[item.watchHistory.length - 1].date).getTime();
      return sum + (lastWatch - created);
    }, 0);
    const avgDays = totalMs / completed.length / (1000 * 60 * 60 * 24);
    const rounded = Math.round(avgDays);
    if (rounded <= 0) return '< 1 day';
    if (rounded === 1) return '1 day';
    return `${rounded} days`;
  });

  recommendations = computed(() => summarizeRecommendations(this.items()));

  watchTime = computed(() => summarizeWatchTime(this.items()));

  viewerType = computed(() => {
    const now = new Date();
    const start = new Date(now);
    start.setDate(start.getDate() - VIEWER_TYPE_DAYS);
    return findViewerType(this.items(), { start, end: now });
  });

  wrappedItems = computed(() => {
    const items = this.items();
    if (this.providerSettings.settings().adultDisplayMode !== 'hide') return items;
    const hiddenIds = new Set(items.filter(({ isAdult }) => isAdult).map(({ id }) => id));
    return items
      .filter(({ id }) => !hiddenIds.has(id))
      .map((item) => ({
        ...item,
        watchHistory: item.watchHistory.map(({ recommendedId, ...entry }) =>
          recommendedId && !hiddenIds.has(recommendedId) ? { ...entry, recommendedId } : entry,
        ),
      }));
  });

  wrappedYears = computed(() => watchedYears(this.wrappedItems()));

  private uniqueWatchDates = computed(() => {
    const dates = new Set<string>();
    for (const entry of this.history()) {
      dates.add(toLocalDateKeyFromISO(entry.date));
    }
    return dates;
  });

  totalDaysWatched = computed(() => this.uniqueWatchDates().size);

  currentStreak = computed(() => this.computeCurrentStreak());
  longestStreak = computed(() => this.computeLongestStreak());

  private computeCurrentStreak(): number {
    const dates = this.uniqueWatchDates();
    if (dates.size === 0) return 0;

    const today = new Date();
    const current = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    if (!dates.has(toLocalDateKey(current))) {
      current.setDate(current.getDate() - 1);
      if (!dates.has(toLocalDateKey(current))) {
        return 0;
      }
    }

    let streak = 0;
    while (dates.has(toLocalDateKey(current))) {
      streak++;
      current.setDate(current.getDate() - 1);
    }

    return streak;
  }

  private computeLongestStreak(): number {
    const dates = [...this.uniqueWatchDates()].sort();
    if (dates.length === 0) return 0;

    let longest = 1;
    let current = 1;

    for (let i = 1; i < dates.length; i++) {
      const [py, pm, pd] = dates[i - 1].split('-').map(Number);
      const [cy, cm, cd] = dates[i].split('-').map(Number);

      if (daysBetween(py, pm, pd, cy, cm, cd) === 1) {
        current++;
        longest = Math.max(longest, current);
      } else {
        current = 1;
      }
    }

    return longest;
  }
}

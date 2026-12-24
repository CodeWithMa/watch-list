import { ItemType, ReadonlyItem } from '../models/item.model';
import { getMostRecentWatchDate } from '../utils/progress.utils';
import { activeDeferralUntil } from './availability-deferral';
import { hasAiredCurrentEpisode } from './episode-release';
import { isEpisodicType } from './item.constants';

function byLeastRecentlyWatched(a: ReadonlyItem, b: ReadonlyItem) {
  return (
    new Date(getMostRecentWatchDate(a)).getTime() - new Date(getMostRecentWatchDate(b)).getTime()
  );
}

export function recommendSeries(items: readonly ReadonlyItem[], now: number) {
  const today = new Date(now);
  const watchable = items
    .filter(
      (item) =>
        isEpisodicType(item.type) &&
        item.status === 'in-progress' &&
        hasAiredCurrentEpisode(item, today) &&
        !activeDeferralUntil(item, now),
    )
    .sort(byLeastRecentlyWatched);
  const suggested = watchable.find((series) =>
    watchable.every((other) => other.id === series.id || other.watchHistory.length > 0),
  );
  return suggested ?? watchable.at(0) ?? null;
}

export function recommendMovie(items: readonly ReadonlyItem[]) {
  const movies = items.filter((item) => item.type === 'movie' && item.status === 'in-progress');
  return movies.sort(byLeastRecentlyWatched).at(0) ?? null;
}

export function recommendForType(type: ItemType, items: readonly ReadonlyItem[], now: number) {
  return isEpisodicType(type) ? recommendSeries(items, now) : recommendMovie(items);
}

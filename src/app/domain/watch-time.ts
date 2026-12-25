import { ReadonlyItem } from '../models/item.model';
import { mergeGenres } from './genres';
import { Period, isWithin } from './period';

const TOP_GENRE_COUNT = 5;

export function summarizeWatchTime(items: readonly ReadonlyItem[], period?: Period) {
  let totalMinutes = 0;
  let missingRuntimeCount = 0;
  const genreMinutes = new Map<string, number>();
  for (const { watchHistory, details } of items) {
    const watches = period
      ? watchHistory.filter(({ date }) => isWithin(period, date)).length
      : watchHistory.length;
    if (watches === 0) continue;
    if (!details?.runtimeMinutes) {
      missingRuntimeCount++;
      continue;
    }
    const minutes = watches * details.runtimeMinutes;
    totalMinutes += minutes;
    for (const genre of mergeGenres(details.genres)) {
      genreMinutes.set(genre, (genreMinutes.get(genre) ?? 0) + minutes);
    }
  }
  if (totalMinutes === 0) return null;
  const topGenres = [...genreMinutes]
    .sort(([, a], [, b]) => b - a)
    .slice(0, TOP_GENRE_COUNT)
    .map(([name, minutes]) => ({ name, hours: minutes / 60 }));
  return { hours: totalMinutes / 60, missingRuntimeCount, topGenres };
}

import { ReadonlyItem } from '../models/item.model';
import { Period, isWithin } from './period';
import { startsSitting } from './sitting';

export function summarizeRecommendations(items: readonly ReadonlyItem[], period?: Period) {
  let followed = 0;
  let dodged = 0;
  let rejected = 0;
  for (const item of items) {
    for (const [index, { date, recommendedId }] of item.watchHistory.entries()) {
      if (period && !isWithin(period, date)) continue;
      if (!recommendedId || !startsSitting(item.watchHistory, index)) continue;
      if (recommendedId === item.id) followed++;
      else if (index > 0) dodged++;
    }
    rejected +=
      item.statusHistory?.filter(
        ({ recommended, date }) => recommended && (!period || isWithin(period, date)),
      ).length ?? 0;
  }
  const total = followed + dodged + rejected;
  if (total === 0) return null;
  return { followed, dodged, rejected, hitRate: Math.round((followed / total) * 100) };
}

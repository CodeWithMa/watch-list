import { ReadonlyItem } from '../models/item.model';

const SITTING_GAP_MS = 6 * 60 * 60 * 1000;

export function startsAfterGap(
  history: ReadonlyItem['watchHistory'],
  index: number,
  gapMs: number,
) {
  return (
    index === 0 || Date.parse(history[index].date) - Date.parse(history[index - 1].date) > gapMs
  );
}

export function startsSitting(history: ReadonlyItem['watchHistory'], index: number) {
  return startsAfterGap(history, index, SITTING_GAP_MS);
}

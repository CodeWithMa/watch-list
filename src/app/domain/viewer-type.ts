import { ReadonlyItem } from '../models/item.model';
import { toLocalDateKey } from '../utils/date.utils';
import { isEpisodicType } from './item.constants';
import { startsAfterGap, startsSitting } from './sitting';

const WATCHES_NEEDED = 20;
const DAYS_NEEDED = 7;
const BURST_GAP_MS = 5 * 60 * 1000;
const BINGE_EPISODES = 3;
const JUGGLED_SERIES = 4;

function isNight(date: Date) {
  return date.getHours() >= 22 || date.getHours() < 5;
}

function isMorning(date: Date) {
  return date.getHours() >= 5 && date.getHours() < 12;
}

function isWeekend(date: Date) {
  return date.getDay() === 0 || date.getDay() === 6;
}

function localWeekKey(date: Date) {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return toLocalDateKey(
    new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday),
  );
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2;
}

function strongest<T extends { score: number }>(candidates: T[]) {
  return candidates
    .filter(({ score }) => score >= 1)
    .sort((a, b) => b.score - a.score)
    .at(0);
}

function collectWatches(items: readonly ReadonlyItem[], start: Date, end: Date) {
  const watchedAt: Date[] = [];
  const burstStarts: Date[] = [];
  const sittings: number[] = [];
  const seriesByWeek = new Map<string, Set<string>>();
  let discoveries = 0;

  for (const item of items) {
    const episodic = isEpisodicType(item.type);
    const history = [...item.watchHistory].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const inPeriod = history.filter(({ date }) => {
      const time = Date.parse(date);
      return time >= start.getTime() && time <= end.getTime();
    });
    for (const [index, entry] of inPeriod.entries()) {
      const date = new Date(entry.date);
      watchedAt.push(date);
      const startsSeries = entry === history[0] && entry.season === 1 && entry.episode === 1;
      if (!episodic || startsSeries) discoveries++;

      const startsBurst = startsAfterGap(inPeriod, index, BURST_GAP_MS);
      if (startsBurst) burstStarts.push(date);
      if (!episodic) continue;

      if (startsSitting(inPeriod, index)) sittings.push(0);
      if (startsBurst) sittings[sittings.length - 1]++;
      const week = localWeekKey(date);
      seriesByWeek.set(week, (seriesByWeek.get(week) ?? new Set<string>()).add(item.id));
    }
  }
  return {
    watchedAt,
    burstStarts,
    sittings,
    discoveries,
    seriesPerWeek: median([...seriesByWeek.values()].map((series) => series.size)),
  };
}

function findWhen(burstStarts: Date[]) {
  const rate = (matches: (date: Date) => boolean, limitPercent: number) => {
    const hundredfold = burstStarts.filter(matches).length * 100;
    return {
      percent: hundredfold / burstStarts.length,
      score: hundredfold / (burstStarts.length * limitPercent),
    };
  };
  return strongest([
    { name: 'Nocturnal' as const, ...rate(isNight, 40) },
    { name: 'Early Bird' as const, ...rate(isMorning, 40) },
    { name: 'Weekend' as const, ...rate(isWeekend, 60) },
  ]);
}

export function findViewerType(items: readonly ReadonlyItem[], start: Date, end: Date) {
  const { watchedAt, burstStarts, sittings, discoveries, seriesPerWeek } = collectWatches(
    items,
    start,
    end,
  );
  const watches = watchedAt.length;
  const days = new Set(watchedAt.map(toLocalDateKey)).size;
  if (watches < WATCHES_NEEDED || days < DAYS_NEEDED) {
    return {
      kind: 'not-enough-data' as const,
      watches: { count: watches, needed: WATCHES_NEEDED },
      days: { count: days, needed: DAYS_NEEDED },
    };
  }

  const binges = sittings.filter((episodes) => episodes >= BINGE_EPISODES).length;
  const how =
    strongest([
      {
        name: 'Binger' as const,
        binges,
        sittings: sittings.length,
        score: (binges * 3) / sittings.length,
      },
      { name: 'Juggler' as const, seriesPerWeek, score: seriesPerWeek / JUGGLED_SERIES },
      { name: 'Explorer' as const, discoveries, watches, score: (discoveries * 3) / watches },
    ]) ??
    (seriesPerWeek === 1
      ? { name: 'Loyalist' as const, seriesPerWeek }
      : { name: 'Regular' as const, watches, days });

  return { kind: 'type' as const, when: findWhen(burstStarts), how };
}

export type ViewerType = ReturnType<typeof findViewerType>;

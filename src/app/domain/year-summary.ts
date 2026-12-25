import { ReadonlyItem } from '../models/item.model';
import { daysBetween, toLocalDateKey } from '../utils/date.utils';
import { isEpisodicType } from './item.constants';
import { Period, isWithin } from './period';
import { summarizeRecommendations } from './recommendation-outcomes';
import { findViewerType } from './viewer-type';
import { summarizeWatchTime } from './watch-time';

const SHORTEST_GAP_DAYS = 2;

interface Watch {
  item: ReadonlyItem;
  date: Date;
  season?: number;
  episode?: number;
}

function sortHistory(item: ReadonlyItem): ReadonlyItem {
  const watchHistory = [...item.watchHistory].sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date),
  );
  return { ...item, watchHistory };
}

function collectWatches(items: readonly ReadonlyItem[], period: Period) {
  return items
    .flatMap((item) =>
      item.watchHistory
        .filter(({ date }) => isWithin(period, date))
        .map(({ date, season, episode }): Watch => ({
          item,
          date: new Date(date),
          season,
          episode,
        })),
    )
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

function groupWatches<K>(watches: Watch[], keyOf: (watch: Watch) => K) {
  const groups = new Map<K, Watch[]>();
  for (const watch of watches) {
    const key = keyOf(watch);
    const group = groups.get(key);
    if (group) group.push(watch);
    else groups.set(key, [watch]);
  }
  return [...groups.values()];
}

function rankBySize(groups: Watch[][]) {
  const latest = (group: Watch[]) => group[group.length - 1].date.getTime();
  return [...groups].sort((a, b) => b.length - a.length || latest(b) - latest(a));
}

function countByKind(watches: Watch[]) {
  const episodes = watches.filter(({ item }) => isEpisodicType(item.type)).length;
  return { episodes, movies: watches.length - episodes };
}

function findTopShow(watches: Watch[]) {
  const titles = rankBySize(groupWatches(watches, ({ item }) => item.id));
  const show = titles.find(([{ item }]) => isEpisodicType(item.type));
  if (!show) return null;
  const others = titles.filter((title) => title !== show);
  return {
    item: show[0].item,
    count: show.length,
    beatsOthers: others.length > 0 && others.every((title) => title.length < show.length),
  };
}

function findBiggestDay(days: Watch[][]) {
  const [day] = rankBySize(days);
  const [top] = rankBySize(groupWatches(day, ({ item }) => item.id));
  const { title, type } = top[0].item;
  return {
    date: day[0].date,
    ...countByKind(day),
    top: { title, episodic: isEpisodicType(type), count: top.length },
  };
}

function countDaysBetween(from: Date, to: Date) {
  const nights = daysBetween(
    from.getFullYear(),
    from.getMonth() + 1,
    from.getDate(),
    to.getFullYear(),
    to.getMonth() + 1,
    to.getDate(),
  );
  return nights - 1;
}

function findLongestGap(days: Watch[][]) {
  const gaps = days.slice(1).map(([{ date: to }], index) => {
    const from = days[index][0].date;
    return { days: countDaysBetween(from, to), from, to };
  });
  const longest = gaps.sort((a, b) => b.days - a.days || b.to.getTime() - a.to.getTime()).at(0);
  return longest && longest.days >= SHORTEST_GAP_DAYS ? longest : null;
}

function describeWatch({ item, date, season, episode }: Watch) {
  const place = isEpisodicType(item.type)
    ? { season, episode }
    : { season: undefined, episode: undefined };
  return { title: item.title, date, ...place };
}

export function watchedYears(items: readonly ReadonlyItem[]) {
  const years = items.flatMap(({ watchHistory }) =>
    watchHistory.map(({ date }) => new Date(date).getFullYear()),
  );
  return [...new Set(years)].sort((a, b) => b - a);
}

export function summarizeYear(items: readonly ReadonlyItem[], year: number) {
  const period = { start: new Date(year, 0, 1), end: new Date(year, 11, 31, 23, 59, 59, 999) };
  const sorted = items.map(sortHistory);
  const watches = collectWatches(sorted, period);
  if (watches.length === 0) return null;

  const days = groupWatches(watches, ({ date }) => toLocalDateKey(date));
  const viewerType = findViewerType(sorted, period);
  return {
    year,
    ...countByKind(watches),
    months: Array.from(
      { length: 12 },
      (_, month) => watches.filter(({ date }) => date.getMonth() === month).length,
    ),
    topShow: findTopShow(watches),
    biggestDay: findBiggestDay(days),
    longestGap: findLongestGap(days),
    first: describeWatch(watches[0]),
    latest: watches.length > 1 ? describeWatch(watches[watches.length - 1]) : null,
    watchTime: summarizeWatchTime(sorted, period),
    recommendations: summarizeRecommendations(sorted, period),
    viewerType: viewerType.kind === 'type' ? viewerType : null,
  };
}

export type YearSummary = NonNullable<ReturnType<typeof summarizeYear>>;

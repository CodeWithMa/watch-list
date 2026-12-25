import { Item } from '../models/item.model';
import { findViewerType } from './viewer-type';

const START = new Date(2026, 0, 5);
const END = new Date(2026, 3, 5);
const MINUTE = 1 / 60;
const SECOND = MINUTE / 60;

let nextId = 0;

function at(day: number, hour = 12) {
  return new Date(2026, 0, 5 + day, 0, 0, Math.round(hour * 3600));
}

function times<T>(count: number, make: (index: number) => T) {
  return Array.from({ length: count }, (_, index) => make(index));
}

function weekdays(count: number, hour?: number) {
  return times(count, (index) => at(Math.floor(index / 5) * 7 + (index % 5), hour));
}

function weekends(count: number, hour?: number) {
  return times(count, (index) => at(Math.floor(index / 2) * 7 + 5 + (index % 2), hour));
}

function daily(hours: number[]) {
  return times(7, (day) => hours.map((hour) => at(day, hour))).flat();
}

function binges(count: number, firstDay = 0) {
  return times(count, (day) => [12, 13, 14].map((hour) => at(firstDay + day, hour))).flat();
}

function series(dates: Date[], season = 1, firstEpisode = 2): Item {
  return {
    id: `title-${nextId++}`,
    type: 'series',
    status: 'in-progress',
    title: 'Title',
    groupId: 'ungrouped',
    createdAt: '2025-01-01',
    isAdult: false,
    watchHistory: dates.map((date, index) => ({
      date: date.toISOString(),
      season,
      episode: firstEpisode + index,
    })),
  };
}

function movies(dates: Date[]) {
  return dates.map((date): Item => ({ ...series([date]), type: 'movie' }));
}

function seriesPerWeek(counts: number[], watchesPerWeek: number) {
  return times(Math.max(...counts), (index) =>
    series(
      counts.flatMap((count, week) =>
        index < count ? times(watchesPerWeek, (day) => at(week * 7 + day, 12 + index)) : [],
      ),
    ),
  );
}

function typeOf(items: Item[]) {
  const result = findViewerType(items, { start: START, end: END });
  if (result.kind !== 'type') throw new Error('Expected enough data');
  return result;
}

describe('findViewerType', () => {
  it.each([
    ['nothing watched', [], 0, 0],
    ['19 watches', weekdays(19), 19, 19],
    ['6 days', times(24, (index) => at(index % 6, 8 + Math.floor(index / 6))), 24, 6],
    ['entries outside the period', [at(0, -SECOND), START, END, at(90, SECOND)], 2, 2],
  ])('needs more data with %s', (_, dates, watches, days) => {
    expect(findViewerType([series(dates)], { start: START, end: END })).toEqual({
      kind: 'not-enough-data',
      watches: { count: watches, needed: 20 },
      days: { count: days, needed: 7 },
    });
  });

  it('needs only 20 watches on 7 days, counting every entry of a burst', () => {
    const burst = times(14, (index) => at(10, 12 + index * MINUTE));

    expect(
      findViewerType([series([...weekdays(6), ...burst])], { start: START, end: END }).kind,
    ).toBe('type');
  });

  it.each([
    ['40% from 22:00', [...weekdays(8, 22), ...weekdays(12)], 'Nocturnal'],
    ['less than 40% from 22:00', [...weekdays(7, 22), ...weekdays(13)], undefined],
    ['21:59', weekdays(20, 22 - MINUTE), undefined],
    ['04:59', weekdays(20, 5 - MINUTE), 'Nocturnal'],
    ['40% from 05:00', [...weekdays(8, 5), ...weekdays(12)], 'Early Bird'],
    ['less than 40% from 05:00', [...weekdays(7, 5), ...weekdays(13)], undefined],
    ['11:59', weekdays(20, 12 - MINUTE), 'Early Bird'],
    ['12:00', weekdays(20, 12), undefined],
    ['60% on weekends', [...weekends(12), ...weekdays(8)], 'Weekend'],
    ['less than 60% on weekends', [...weekends(11), ...weekdays(9)], undefined],
    ['60% with Saturday 00:00', [...weekends(11), at(5, 0), ...weekdays(8)], 'Weekend'],
    ['a Friday 23:59 instead', [...weekends(11), at(5, -MINUTE), ...weekdays(8)], undefined],
    ['60% with Sunday 23:59', [...weekends(11), at(7, -MINUTE), ...weekdays(8)], 'Weekend'],
    ['a Monday 00:00 instead', [...weekends(11), at(7, 0), ...weekdays(8)], undefined],
    ['a night and morning tie', [...weekdays(10, 23), ...weekdays(10, 6)], 'Nocturnal'],
    ['a night and weekend tie', [...weekends(12, 23), ...weekends(6), ...weekdays(9)], 'Nocturnal'],
    ['a stronger weekend', [...weekends(12, 23), ...weekends(7), ...weekdays(9)], 'Weekend'],
  ])('names the time of day for %s', (_, dates, expected) => {
    expect(typeOf(movies(dates)).when?.name).toBe(expected);
  });

  it('counts a burst once, at its first entry, for the time of day', () => {
    const burst = times(20, (index) => at(0, 22 - MINUTE + index * MINUTE));

    expect(typeOf([series([...burst, ...weekdays(9, 23).slice(1)])]).when).toMatchObject({
      name: 'Nocturnal',
      percent: 800 / 9,
    });
  });

  it.each([
    [
      'a third of the sittings',
      [...binges(4), ...times(8, (day) => at(4 + day))],
      { name: 'Binger', binges: 4, sittings: 12 },
    ],
    [
      'less than a third of the sittings',
      [...binges(4), ...times(9, (day) => at(4 + day))],
      { name: 'Loyalist' },
    ],
    [
      '10 episodes added within a minute of each other',
      daily(times(10, (index) => 12 + index * MINUTE)),
      { name: 'Loyalist' },
    ],
    [
      'episodes 5 minutes apart',
      daily([12, 12 + 5 * MINUTE, 12 + 10 * MINUTE]),
      { name: 'Loyalist' },
    ],
    [
      'episodes just over 5 minutes apart',
      daily([12, 12 + 5 * MINUTE + SECOND, 12 + 10 * MINUTE + 2 * SECOND]),
      { name: 'Binger', binges: 7, sittings: 7 },
    ],
    ['breaks of 6 hours', daily([6, 12, 18]), { name: 'Binger', binges: 7, sittings: 7 }],
    ['breaks of just over 6 hours', daily([6, 12 + SECOND, 18 + 2 * SECOND]), { name: 'Loyalist' }],
  ])('judges binges for %s', (_, dates, expected) => {
    expect(typeOf([series(dates)]).how).toMatchObject(expected);
  });

  it('does not add up the episodes of different titles to a binge', () => {
    const evenings = [12, 13, 14].map((hour) => series(daily([hour])));

    expect(typeOf(evenings).how).toEqual({ name: 'Regular', watches: 21, days: 7 });
  });

  it('counts movies as sittings, so one binge does not outweigh them', () => {
    const evening = series([18, 19, 20].map((hour) => at(80, hour)));

    expect(typeOf([evening, ...movies(times(60, (day) => at(day)))]).how).toMatchObject({
      name: 'Explorer',
      discoveries: 60,
      watches: 63,
    });
  });

  it('counts an evening with several titles as one sitting', () => {
    const others = [15, 16].map((hour) => series(times(10, (day) => at(day, hour))));
    const binged = series([...binges(8), at(8), at(9)]);

    expect(typeOf([binged, ...others]).how).toMatchObject({
      name: 'Binger',
      binges: 8,
      sittings: 10,
    });
  });

  it('judges a sitting that crosses the period start by its entries inside the period', () => {
    const rest = [...binges(3, 1), at(3, 15), ...times(8, (day) => at(4 + day))];
    const crossing = [at(0, -1), at(0, 0), at(0, 1)];

    expect(typeOf([series([...crossing, ...rest])]).how.name).toBe('Loyalist');
    expect(typeOf([series([...crossing, at(0, 2), ...rest])]).how).toMatchObject({
      name: 'Binger',
      binges: 4,
      sittings: 12,
    });
  });

  it.each([
    ['4 series', seriesPerWeek([4, 4, 4], 3), { name: 'Juggler', seriesPerWeek: 4 }],
    ['a median of 3.5 series', seriesPerWeek([3, 4], 4), { name: 'Regular' }],
    ['a median above the average', seriesPerWeek([1, 5, 5], 3), { name: 'Juggler' }],
    ['a median of 1.5 series', seriesPerWeek([1, 1, 2, 2], 4), { name: 'Regular' }],
    ['1 series', seriesPerWeek([1, 1, 1, 1], 5), { name: 'Loyalist', seriesPerWeek: 1 }],
    [
      'one series until Sunday and another from Monday',
      [6, 7].map((day) =>
        series(times(10, (index) => at(day + (index >> 1) * 14, 12 + (index % 2)))),
      ),
      { name: 'Loyalist' },
    ],
    ['only movies', movies(weekdays(20)), { name: 'Explorer', discoveries: 20, watches: 20 }],
  ])('judges a typical week with %s', (_, items, expected) => {
    expect(typeOf(items).how).toMatchObject(expected);
  });

  it.each([
    ['a movie', movies([at(0)])[0], true],
    ['a first episode', series([at(0)], 1, 1), true],
    ['a first episode of season 2', series([at(0)], 2, 1), false],
    ['a later episode', series([at(0)], 1, 2), false],
    [
      'a first episode watched again',
      {
        ...series([]),
        watchHistory: [at(-30), at(0)].map((date) => ({
          date: date.toISOString(),
          season: 1,
          episode: 1,
        })),
      },
      false,
    ],
  ])('reaches a third of discoveries with %s', (_, item, explorer) => {
    const items = [...movies(weekdays(6)), series(weekdays(14)), item];

    expect(typeOf(items).how.name === 'Explorer').toBe(explorer);
  });

  it.each([
    ['Binger before Explorer in a tie', 10, 'Binger'],
    ['a stronger Explorer', 11, 'Explorer'],
  ])('picks %s', (_, movieCount, expected) => {
    const binger = series([...binges(4), ...times(8, (day) => at(4 + day))]);

    expect(typeOf([binger, ...movies(times(movieCount, (day) => at(day)))]).how.name).toBe(
      expected,
    );
  });

  it('reads a newest-first history like an oldest-first one', () => {
    const item = series([...binges(6), ...times(6, (day) => at(6 + day))], 1, 1);
    const reversed = { ...item, watchHistory: [...item.watchHistory].reverse() };

    expect(typeOf([reversed])).toEqual(typeOf([item]));
  });
});

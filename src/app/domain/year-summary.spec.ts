import { Item } from '../models/item.model';
import { summarizeYear, watchedYears } from './year-summary';

const YEAR = 2025;

function on(month: number, day: number, hour = 12) {
  return new Date(YEAR, month - 1, day, hour);
}

function show(id: string, dates: Date[], overrides: Partial<Item> = {}): Item {
  return {
    id,
    type: 'series',
    status: 'in-progress',
    title: id.toUpperCase(),
    groupId: 'ungrouped',
    createdAt: '2024-01-01',
    isAdult: false,
    watchHistory: dates.map((date, index) => ({
      date: date.toISOString(),
      season: 1,
      episode: index + 1,
    })),
    ...overrides,
  };
}

function movie(id: string, dates: Date[], overrides: Partial<Item> = {}) {
  const watchHistory = dates.map((date) => ({ date: date.toISOString() }));
  return show(id, [], { type: 'movie', watchHistory, ...overrides });
}

function summarize(...items: Item[]) {
  const summary = summarizeYear(items, YEAR);
  if (!summary) throw new Error('Expected watches in the year');
  return summary;
}

function details(genres: string[], runtimeMinutes?: number) {
  return { source: 'tmdb' as const, id: 1, genres, runtimeMinutes };
}

describe('summarizeYear', () => {
  it.each([
    ['the last millisecond before', new Date(2024, 11, 31, 23, 59, 59, 999), false],
    ['the first millisecond', new Date(2025, 0, 1), true],
    ['the last millisecond', new Date(2025, 11, 31, 23, 59, 59, 999), true],
    ['the first millisecond after', new Date(2026, 0, 1), false],
  ])('judges %s by local time', (_, date, counts) => {
    expect(summarizeYear([show('a', [date])], YEAR) !== null).toBe(counts);
  });

  it.each([
    ['no items', [], YEAR],
    ['no watches', [show('a', [])], YEAR],
    ['a year that is not a number', [show('a', [on(1, 1)])], NaN],
  ])('has no summary with %s', (_, items, year) => {
    expect(summarizeYear(items, year)).toBeNull();
  });

  it('counts episodes and movies separately and all watches per month', () => {
    const summary = summarize(
      show('a', [on(1, 1, 0), on(1, 31, 23), on(3, 1, 0)]),
      show('b', [on(3, 2)], { type: 'ova' }),
      movie('m', [on(12, 31, 23)]),
    );

    expect(summary).toMatchObject({ episodes: 4, movies: 1 });
    expect(summary.months).toEqual([2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });

  it.each([
    ['the most watches', [show('a', [on(1, 1), on(1, 2)]), show('b', [on(5, 1)])], 'a', 2, true],
    ['a tie', [show('a', [on(1, 1), on(5, 1)]), show('b', [on(2, 1), on(3, 1)])], 'a', 2, false],
    [
      'a movie watched more often',
      [movie('m', [on(1, 1), on(1, 2)]), show('a', [on(1, 1)])],
      'a',
      1,
      false,
    ],
    ['no other title', [show('a', [on(1, 1)])], 'a', 1, false],
    [
      'watches in other years',
      [show('a', [on(1, 1)]), show('b', [new Date(2024, 5, 1), new Date(2024, 5, 2)])],
      'a',
      1,
      false,
    ],
  ])('finds the top show with %s', (_, items, id, count, beatsOthers) => {
    const { topShow } = summarize(...items);

    expect([topShow?.item.id, topShow?.count, topShow?.beatsOthers]).toEqual([
      id,
      count,
      beatsOthers,
    ]);
  });

  it('handles a year with only movies', () => {
    const summary = summarize(movie('m', [on(4, 1)]), movie('n', [on(4, 1, 20)]));

    expect(summary).toMatchObject({
      episodes: 0,
      movies: 2,
      topShow: null,
      biggestDay: { episodes: 0, movies: 2, top: { title: 'N', episodic: false, count: 1 } },
    });
  });

  it.each([
    [
      'the most watches across titles',
      [show('a', [on(3, 14, 0), on(3, 14, 23), on(3, 15, 0)]), movie('m', [on(3, 14)])],
      [3, 14],
      { episodes: 2, movies: 1, top: { title: 'A', count: 2 } },
    ],
    [
      'a tie between days',
      [show('a', [on(3, 14), on(7, 2)])],
      [7, 2],
      { episodes: 1, movies: 0, top: { title: 'A', count: 1 } },
    ],
  ])('finds the biggest day with %s', (_, items, [month, day], expected) => {
    const { biggestDay } = summarize(...items);

    expect(biggestDay).toMatchObject(expected);
    expect([biggestDay.date.getMonth() + 1, biggestDay.date.getDate()]).toEqual([month, day]);
  });

  it.each([
    ['July 6 and July 25', [on(7, 6, 23), on(7, 25, 1)], 18],
    ['two days between', [on(7, 6), on(7, 9)], 2],
    ['one day between', [on(7, 6), on(7, 8)], undefined],
    ['days in a row', [on(7, 6), on(7, 7)], undefined],
    ['a single watch day', [on(7, 6, 1), on(7, 6, 23)], undefined],
    ['a clock change in spring', [on(3, 1), on(4, 11)], 40],
    ['watches in the years around it', [new Date(2024, 5, 1), on(7, 6), on(7, 9)], 2],
  ])('counts the full days without a watch for %s', (_, dates, days) => {
    expect(summarize(show('a', dates)).longestGap?.days).toBe(days);
  });

  it('takes the latest of equally long gaps', () => {
    const gap = summarize(show('a', [on(1, 1), on(1, 5), on(1, 9)])).longestGap;

    expect(gap).toEqual({ days: 3, from: on(1, 5), to: on(1, 9) });
  });

  it('shows the first and latest watch, or only the first when there is one', () => {
    const watched = show('a', [on(2, 1), on(9, 1)]);

    expect(summarize(watched, movie('m', [on(1, 5)]))).toMatchObject({
      first: { title: 'M', date: on(1, 5), episode: undefined },
      latest: { title: 'A', date: on(9, 1), season: 1, episode: 2 },
    });
    expect(summarize(movie('m', [on(1, 5)])).latest).toBeNull();
  });

  it('reads a newest-first history like an oldest-first one', () => {
    const dates = [new Date(2024, 11, 1), ...Array.from({ length: 30 }, (_, day) => on(2, day))];
    const watchHistory = dates.map((date) => ({ date: date.toISOString(), recommendedId: 'b' }));
    const item = show('a', [], { watchHistory });
    const { topShow, ...oldestFirst } = summarize(item);
    const { topShow: reversedTopShow, ...newestFirst } = summarize({
      ...item,
      watchHistory: [...watchHistory].reverse(),
    });

    expect(newestFirst).toEqual(oldestFirst);
    expect(reversedTopShow?.count).toBe(topShow?.count);
  });

  describe('recommendations', () => {
    const newYearsEve = new Date(2024, 11, 31, 23);

    function outcomes(entries: [Date, string][], rejections: Date[] = []) {
      return summarize(
        show('other', [on(6, 1)]),
        show('a', [], {
          watchHistory: entries.map(([date, recommendedId]) => ({
            date: date.toISOString(),
            recommendedId,
          })),
          statusHistory: rejections.map((date) => ({
            status: 'dropped',
            date: date.toISOString(),
            recommended: true,
          })),
        }),
      ).recommendations;
    }

    it.each<[string, [Date, string][], object | null]>([
      [
        'a sitting that started before midnight',
        [
          [newYearsEve, 'a'],
          [on(1, 1, 1), 'a'],
        ],
        null,
      ],
      [
        'a new sitting of a title started last year',
        [
          [newYearsEve, 'a'],
          [on(1, 2), 'b'],
        ],
        { followed: 0, dodged: 1 },
      ],
      ['the first entry of a title', [[on(1, 2), 'b']], null],
      ['a followed recommendation', [[on(1, 2), 'a']], { followed: 1, dodged: 0 }],
    ])('judges %s on the full history', (_, entries, expected) => {
      const result = outcomes(entries);

      if (expected) expect(result).toMatchObject(expected);
      else expect(result).toBeNull();
    });

    it('counts rejections by their own date', () => {
      expect(outcomes([[on(1, 2), 'a']], [newYearsEve, on(5, 1), new Date(2026, 0, 1)])).toEqual({
        followed: 1,
        dodged: 0,
        rejected: 1,
        hitRate: 50,
      });
    });
  });

  it('counts runtime, genres and missing runtimes only for watches of the year', () => {
    const lastYear = new Date(2024, 5, 1);

    expect(
      summarize(
        show('a', [lastYear, on(1, 1), on(1, 2)], { details: details(['Drama'], 60) }),
        show('b', [lastYear], { details: details(['Comedy'], 60) }),
        show('c', [lastYear]),
        show('d', [on(1, 3)]),
      ).watchTime,
    ).toEqual({ hours: 2, missingRuntimeCount: 1, topGenres: [{ name: 'Drama', hours: 2 }] });
  });

  it('names the viewer type only with enough data in the year', () => {
    const nights = Array.from({ length: 20 }, (_, day) => on(2, day + 1, 23));
    const lastYear = nights.map((date) => new Date(2024, date.getMonth(), date.getDate(), 23));

    expect(summarize(show('a', nights)).viewerType).toMatchObject({
      when: { name: 'Nocturnal' },
      how: { name: 'Loyalist' },
    });
    expect(summarize(show('a', [...lastYear, on(3, 1)])).viewerType).toBeNull();
  });
});

describe('watchedYears', () => {
  it('lists each local year with watches once, newest first', () => {
    const dates = [new Date(2023, 11, 31, 23, 59), new Date(2025, 0, 1), on(3, 1)];

    expect(watchedYears([show('a', dates), show('b', [])])).toEqual([2025, 2023]);
  });
});

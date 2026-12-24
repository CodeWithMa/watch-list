import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { StatsService } from './stats.service';
import { WatchListService } from './watch-list.service';
import { Item, ItemStatus, ItemType } from '../models/item.model';
import { HistoryEntry } from '../models/storage.model';

function item(id: string, type: ItemType, status: ItemStatus): Item {
  return {
    id,
    type,
    status,
    title: id,
    groupId: 'ungrouped',
    watchHistory: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    isAdult: false,
  };
}

function watchedAt(date: Date): HistoryEntry {
  return { date: date.toISOString(), itemId: 'a', itemTitle: 'A', itemType: 'series' };
}

function setup(items: Item[], history: HistoryEntry[]) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: WatchListService,
        useValue: { items: signal(items), history: signal(history) },
      },
    ],
  });
  return TestBed.inject(StatsService);
}

describe('StatsService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts episodic types as series and movies separately by status', () => {
    const stats = setup(
      [
        item('s1', 'series', 'in-progress'),
        item('s2', 'ova', 'completed'),
        item('s3', 'ona', 'completed'),
        item('m1', 'movie', 'completed'),
        item('m2', 'movie', 'dropped'),
      ],
      [],
    );

    expect(stats.seriesCountByStatus()).toEqual({
      'not-started': 0,
      'in-progress': 1,
      paused: 0,
      completed: 2,
      dropped: 0,
    });
    expect(stats.moviesCountByStatus()).toEqual({
      'not-started': 0,
      'in-progress': 0,
      paused: 0,
      completed: 1,
      dropped: 1,
    });
  });

  it('counts a current streak of consecutive days ending today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 20));
    const stats = setup(
      [],
      [
        watchedAt(new Date(2026, 10, 27, 9)),
        watchedAt(new Date(2026, 10, 26, 21)),
        watchedAt(new Date(2026, 10, 25, 14)),
        watchedAt(new Date(2026, 10, 23, 14)),
      ],
    );

    expect(stats.currentStreak()).toBe(3);
  });

  it('keeps the current streak alive when the last watch was yesterday', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 20));
    const stats = setup(
      [],
      [watchedAt(new Date(2026, 10, 26, 21)), watchedAt(new Date(2026, 10, 25, 14))],
    );

    expect(stats.currentStreak()).toBe(2);
  });

  it('resets the current streak after a missed day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 27, 20));
    const stats = setup([], [watchedAt(new Date(2026, 10, 25, 14))]);

    expect(stats.currentStreak()).toBe(0);
  });

  it('leaves completed movies without history out of the average time to complete', () => {
    const watched = {
      ...item('m1', 'movie', 'completed'),
      watchHistory: [{ date: '2026-01-11T00:00:00.000Z' }],
    };
    const stats = setup([watched, item('m2', 'movie', 'completed')], []);

    expect(stats.avgTimeToComplete()).toBe('10 days');
  });

  it('reports no average time to complete when no completed movie has history', () => {
    const stats = setup([item('m1', 'movie', 'completed')], []);

    expect(stats.avgTimeToComplete()).toBe('N/A');
  });

  function recommendationItem(id: string, recommendedIds: (string | undefined)[], rejections = 0) {
    const date = '2026-01-02';
    return {
      ...item(id, 'series', 'in-progress'),
      watchHistory: recommendedIds.map((recommendedId, day) => ({
        date: new Date(Date.UTC(2026, 0, 2 + day)).toISOString(),
        recommendedId,
      })),
      statusHistory: [
        { status: 'in-progress' as const, date },
        ...Array.from({ length: rejections }, () => ({
          status: 'paused' as const,
          date,
          recommended: true as const,
        })),
      ],
    };
  }

  it('summarizes followed, dodged and rejected recommendations without counting new titles', () => {
    const stats = setup(
      [
        recommendationItem('a', ['a', 'a', undefined, 'b'], 1),
        recommendationItem('b', ['a', 'a', 'b']),
      ],
      [],
    );

    expect(stats.recommendations()).toEqual({ followed: 3, dodged: 2, rejected: 1, hitRate: 50 });
  });

  it.each([
    [['a', 'b', 'b'], 33],
    [['a', 'a', 'b'], 67],
  ])('rounds the hit rate of %j to %i percent', (recommendedIds, hitRate) => {
    const stats = setup([recommendationItem('a', recommendedIds)], []);

    expect(stats.recommendations()?.hitRate).toBe(hitRate);
  });

  it('still counts a dodge after the passed-over title was deleted', () => {
    const stats = setup([recommendationItem('a', [undefined, 'deleted'])], []);

    expect(stats.recommendations()).toEqual({ followed: 0, dodged: 1, rejected: 0, hitRate: 0 });
  });

  it('has no recommendation summary when only new titles and unlabelled entries exist', () => {
    const stats = setup([recommendationItem('a', ['b', undefined])], []);

    expect(stats.recommendations()).toBeNull();
  });

  describe('sittings', () => {
    function outcomes(...entries: [date: string, recommendedId?: string][]) {
      const watched = {
        ...item('a', 'series', 'in-progress'),
        watchHistory: entries.map(([date, recommendedId]) => ({ date, recommendedId })),
      };
      return setup([watched], []).recommendations();
    }

    it('counts one follow when more episodes are watched in the same sitting', () => {
      expect(
        outcomes(
          ['2026-01-02T18:00:00.000Z', 'a'],
          ['2026-01-02T18:30:00.000Z', 'b'],
          ['2026-01-02T19:00:00.000Z', 'b'],
          ['2026-01-02T19:30:00.000Z', 'b'],
        ),
      ).toEqual({ followed: 1, dodged: 0, rejected: 0, hitRate: 100 });
    });

    it.each([
      ['continues a sitting after exactly 6 hours', '2026-01-02T18:00:00.000Z', 0],
      ['starts a new sitting after just over 6 hours', '2026-01-02T18:00:00.001Z', 1],
    ])('%s', (_, date, dodged) => {
      expect(outcomes(['2026-01-02T12:00:00.000Z', 'a'], [date, 'b'])).toMatchObject({
        followed: 1,
        dodged,
      });
    });

    it('keeps a long chain of short gaps in one sitting', () => {
      expect(
        outcomes(
          ['2026-01-02T10:00:00.000Z', 'a'],
          ['2026-01-02T15:00:00.000Z', 'b'],
          ['2026-01-02T20:00:00.000Z', 'b'],
        ),
      ).toMatchObject({ followed: 1, dodged: 0 });
    });

    it('measures the gap from a previous entry without a stored recommendation', () => {
      expect(outcomes(['2026-01-02T18:00:00.000Z'], ['2026-01-02T19:00:00.000Z', 'b'])).toBeNull();
    });

    it('does not count the next episode of a brand-new title in the same sitting as a dodge', () => {
      expect(
        outcomes(['2026-01-02T18:00:00.000Z', 'b'], ['2026-01-02T18:30:00.000Z', 'b']),
      ).toBeNull();
    });

    it('counts a dodge when the title is watched again the next day', () => {
      expect(
        outcomes(['2026-01-02T18:00:00.000Z', 'b'], ['2026-01-03T18:00:00.000Z', 'b']),
      ).toMatchObject({ followed: 0, dodged: 1 });
    });
  });

  describe('watch time', () => {
    function watched(id: string, entries: number, runtimeMinutes?: number, genres: string[] = []) {
      return {
        ...item(id, 'series', 'in-progress'),
        watchHistory: Array.from({ length: entries }, () => ({ date: '2026-01-02' })),
        details: { source: 'tmdb' as const, id: 1, runtimeMinutes, genres },
      };
    }

    it('multiplies every watch entry, rewatches included, by the runtime', () => {
      const stats = setup([watched('a', 3, 40), watched('b', 2, 90), watched('c', 0, 500)], []);

      expect(stats.watchTime()).toEqual({ hours: 5, missingRuntimeCount: 0, topGenres: [] });
    });

    it('counts only watched titles without a runtime as missing', () => {
      const byHand = { ...watched('by-hand', 1), details: undefined };
      const stats = setup(
        [watched('a', 1, 60), watched('b', 4, undefined, ['Drama']), byHand, watched('c', 0)],
        [],
      );

      expect(stats.watchTime()).toEqual({ hours: 1, missingRuntimeCount: 2, topGenres: [] });
    });

    it('has no watch time while no watched title has a runtime', () => {
      expect(setup([watched('a', 2), watched('b', 0, 60)], []).watchTime()).toBeNull();
    });

    it('merges genres that mean the same across titles', () => {
      const stats = setup(
        [watched('a', 1, 60, ['Science Fiction']), watched('b', 2, 60, ['Sci-Fi'])],
        [],
      );

      expect(stats.watchTime()?.topGenres).toEqual([{ name: 'Sci-Fi', hours: 3 }]);
    });

    it.each([
      ['Sci-Fi & Fantasy', ['Sci-Fi', 'Fantasy']],
      ['Action & Adventure', ['Action', 'Adventure']],
      ['War & Politics', ['War', 'Politics']],
      ['Slice of Life', ['Slice of Life']],
      ['constructor', ['constructor']],
    ])('counts the full hours of %s for %j', (genre, names) => {
      expect(setup([watched('a', 2, 60, [genre])], []).watchTime()?.topGenres).toEqual(
        names.map((name) => ({ name, hours: 2 })),
      );
    });

    it('counts a title once per merged genre', () => {
      const genres = ['Sci-Fi & Fantasy', 'Science Fiction', 'Fantasy'];

      expect(setup([watched('a', 1, 60, genres)], []).watchTime()?.topGenres).toEqual([
        { name: 'Sci-Fi', hours: 1 },
        { name: 'Fantasy', hours: 1 },
      ]);
    });

    it('keeps the five genres with the most hours', () => {
      const stats = setup(
        [3, 6, 1, 5, 2, 4].map((hours) => watched(`t${hours}`, hours, 60, [`Genre ${hours}`])),
        [],
      );

      expect(stats.watchTime()?.topGenres).toEqual(
        [6, 5, 4, 3, 2].map((hours) => ({ name: `Genre ${hours}`, hours })),
      );
    });
  });
});

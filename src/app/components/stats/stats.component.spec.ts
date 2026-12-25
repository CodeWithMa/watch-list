import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Item } from '../../models/item.model';
import { WatchListService } from '../../services/watch-list.service';
import { StatsComponent } from './stats.component';

function createItem(overrides: Partial<Item>): Item {
  return {
    id: 'a',
    type: 'series',
    status: 'paused',
    title: 'A',
    groupId: 'ungrouped',
    createdAt: '2026-01-01',
    isAdult: false,
    watchHistory: [],
    ...overrides,
  };
}

function renderSection(heading: string, items: Item[]) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: WatchListService, useValue: { items: signal(items), history: signal([]) } },
    ],
  });
  const fixture = TestBed.createComponent(StatsComponent);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  return [...page.querySelectorAll('section')].find(
    (section) => section.querySelector('h2')?.textContent?.trim() === heading,
  );
}

describe('StatsComponent recommendations', () => {
  function recommendationSection(watchHistory: Item['watchHistory']) {
    return renderSection('Recommendations', [createItem({ watchHistory })]);
  }

  it('shows the hit rate and the outcome counts', () => {
    const section = recommendationSection([
      { date: '2026-01-02', recommendedId: 'a' },
      { date: '2026-01-03', recommendedId: 'a' },
      { date: '2026-01-04', recommendedId: 'b' },
    ]);
    const tiles = [...section!.querySelectorAll('.card')].map((tile) =>
      [...tile.children].map((line) => line.textContent?.trim()),
    );

    expect(tiles).toEqual([
      ['67%', 'Hit Rate'],
      ['2', 'Followed'],
      ['1', 'Dodged'],
      ['0', 'Rejected'],
    ]);
  });

  it('hides the section while no recommendation was followed, dodged or rejected', () => {
    expect(recommendationSection([{ date: '2026-01-02', recommendedId: 'b' }])).toBeUndefined();
  });
});

describe('StatsComponent watch time', () => {
  const watchHistory = [{ date: '2026-01-02' }, { date: '2026-01-03' }];
  const timed = createItem({
    watchHistory,
    details: { source: 'tmdb', id: 1, runtimeMinutes: 45, genres: ['Drama', 'Science Fiction'] },
  });

  function watchTimeText(items: Item[]) {
    return renderSection('Watch Time', items)?.textContent?.replace(/\s+/g, ' ');
  }

  it('shows the estimated hours and the top genres with their hours', () => {
    const text = watchTimeText([timed]);

    expect(text).toContain('~1.5 Hours Watched (estimate)');
    expect(text).toMatch(/Drama ?1\.5 h/);
    expect(text).toMatch(/Sci-Fi ?1\.5 h/);
    expect(text).not.toContain('no runtime');
  });

  it.each([
    [1, '1 watched title has no runtime'],
    [3, '3 watched titles have no runtime'],
  ])('says that %i watched titles have no runtime', (count, message) => {
    const untimed = Array.from({ length: count }, (_, index) =>
      createItem({ id: `untimed-${index}`, watchHistory }),
    );

    expect(watchTimeText([timed, ...untimed])).toContain(message);
  });

  it('hides the section while no watched title has a runtime', () => {
    expect(
      renderSection('Watch Time', [
        createItem({ watchHistory }),
        createItem({ id: 'b', details: timed.details }),
      ]),
    ).toBeUndefined();
  });
});

describe('StatsComponent viewer type', () => {
  function daysAgo(days: number) {
    const date = new Date();
    date.setDate(date.getDate() - days);
    date.setHours(23, 0, 0, 0);
    return { date: date.toISOString() };
  }

  it('shows the type found in the last 90 days', () => {
    const recent = Array.from({ length: 20 }, (_, index) => daysAgo(index + 1));
    const section = renderSection('Viewer Type', [createItem({ watchHistory: recent })]);

    expect(section?.textContent).toContain('Nocturnal Loyalist');
  });

  it('leaves out what was watched more than 90 days ago', () => {
    const old = Array.from({ length: 20 }, (_, index) => daysAgo(index + 91));
    const section = renderSection('Viewer Type', [createItem({ watchHistory: old })]);

    expect(section?.textContent).toContain('20 more episodes or movies');
  });
});

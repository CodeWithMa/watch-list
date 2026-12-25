import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Item } from '../../models/item.model';
import { RoundRobinService } from '../../services/round-robin.service';
import { WatchListService } from '../../services/watch-list.service';
import { ImageStorageService } from '../../services/image-storage.service';
import { HomeComponent } from './home.component';

function createItem(overrides: Partial<Item> & Pick<Item, 'id' | 'title'>): Item {
  return {
    type: 'series',
    groupId: 'ungrouped',
    status: 'not-started',
    isAdult: false,
    watchHistory: [],
    createdAt: '2026-05-01T10:00:00.000Z',
    ...overrides,
  } as Item;
}

describe('HomeComponent', () => {
  const items: Item[] = [
    {
      id: 'paused-movie',
      title: 'Paused Movie',
      type: 'movie',
      groupId: 'ungrouped',
      status: 'paused',
      isAdult: false,
      watchHistory: [],
      createdAt: '2026-05-02T10:00:00.000Z',
    },
    {
      id: 'backlog-item',
      title: 'Backlog Series',
      type: 'series',
      groupId: 'ungrouped',
      status: 'not-started',
      isAdult: false,
      watchHistory: [],
      createdAt: '2026-05-01T10:00:00.000Z',
    },
  ];

  function setup({
    watchItems = items,
    inProgressSeries = [],
    nextSeries = null,
    nextMovie = null,
  }: {
    watchItems?: Item[];
    inProgressSeries?: Item[];
    nextSeries?: Item | null;
    nextMovie?: Item | null;
  } = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: RoundRobinService,
          useValue: {
            nextSeries: signal(nextSeries),
            nextMovie: signal(nextMovie),
            allDeferredUntil: signal(null),
          },
        },
        {
          provide: WatchListService,
          useValue: {
            items: signal(watchItems),
            inProgressSeries: signal(inProgressSeries),
            markWatched: vi.fn().mockResolvedValue({ value: undefined, durability: 'persistent' }),
            changeStatus: vi.fn().mockResolvedValue({ value: undefined, durability: 'persistent' }),
          },
        },
        {
          provide: ImageStorageService,
          useValue: {
            version: signal(0).asReadonly(),
            getUrl: vi.fn(() => Promise.resolve(null)),
          },
        },
      ],
    });
  }

  async function clickButton(section: string, label: string) {
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const heading = [...root.querySelectorAll('h2')].find(
      (element) => element.textContent.trim() === section,
    );
    [...heading!.parentElement!.querySelectorAll('button')]
      .find((button) => button.textContent.trim() === label)!
      .click();
    await fixture.whenStable();
  }

  beforeEach(() => {
    setup();
  });

  it('shows paused movies separately from backlog', async () => {
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const sections = Array.from(
      fixture.nativeElement.querySelectorAll('h2'),
    ) as HTMLHeadingElement[];
    const pausedSection = sections.find((section) => section.textContent?.trim() === 'Paused');
    const pausedContainer = pausedSection?.parentElement;

    expect(pausedContainer?.textContent).toContain('Paused Movie');
    expect(pausedContainer?.textContent).not.toContain('Backlog Series');
  });

  it.each([
    ['Backlog', 'Add to currently watching', 'backlog-item', 'in-progress'],
    ['Backlog', 'Drop', 'backlog-item', 'dropped'],
    ['Paused', 'Resume', 'paused-movie', 'in-progress'],
    ['Paused', 'Drop', 'paused-movie', 'dropped'],
  ])('%s: "%s" changes the status', async (section, label, itemId, status) => {
    await clickButton(section, label);
    expect(TestBed.inject(WatchListService).changeStatus).toHaveBeenCalledExactlyOnceWith(
      itemId,
      status,
    );
  });

  it('shows an empty state when no items are paused', async () => {
    setup({ watchItems: [] });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No items paused');
  });

  it('computes backlogItems sorted newest first', () => {
    const backlog = [
      createItem({
        id: 'a',
        title: 'A',
        status: 'not-started',
        isAdult: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
      createItem({
        id: 'b',
        title: 'B',
        status: 'not-started',
        isAdult: false,
        createdAt: '2026-03-01T00:00:00.000Z',
      }),
      createItem({
        id: 'c',
        title: 'C',
        status: 'paused',
        isAdult: false,
        createdAt: '2026-02-01T00:00:00.000Z',
      }),
    ];
    setup({ watchItems: backlog });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.backlogItems().map((i) => i.id)).toEqual(['b', 'a']);
  });

  it('computes pausedItems sorted newest first', () => {
    const paused = [
      createItem({
        id: 'p1',
        title: 'P1',
        status: 'paused',
        isAdult: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
      createItem({
        id: 'p2',
        title: 'P2',
        status: 'paused',
        isAdult: false,
        createdAt: '2026-02-01T00:00:00.000Z',
      }),
    ];
    setup({ watchItems: paused });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.pausedItems().map((i) => i.id)).toEqual(['p2', 'p1']);
  });

  it('shows backlog and paused empty states', async () => {
    setup({ watchItems: [] });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No items in backlog');
    expect(fixture.nativeElement.textContent).toContain('No items paused');
  });

  describe.each([
    ['Next Series', 'series'],
    ['Next Movie', 'movie'],
  ] as const)('%s', (section, type) => {
    beforeEach(() => {
      const next = createItem({ id: 'next', title: 'Next', type, status: 'in-progress' });
      setup(type === 'series' ? { nextSeries: next } : { nextMovie: next });
    });

    it('marks the title as watched', async () => {
      await clickButton(section, 'Mark Watched');
      const service = TestBed.inject(WatchListService);
      expect(service.markWatched).toHaveBeenCalledExactlyOnceWith('next');
      expect(service.changeStatus).not.toHaveBeenCalled();
    });

    it.each([
      ['Pause', 'paused'],
      ['Drop', 'dropped'],
    ])('"%s" changes the status', async (label, status) => {
      await clickButton(section, label);
      const service = TestBed.inject(WatchListService);
      expect(service.changeStatus).toHaveBeenCalledExactlyOnceWith('next', status);
      expect(service.markWatched).not.toHaveBeenCalled();
    });
  });

  it('renders nextSeries and nextMovie when provided', async () => {
    const series = createItem({
      id: 's1',
      title: 'Series 1',
      type: 'series',
      status: 'in-progress',
      isAdult: false,
      posterId: 'p1',
    });
    const movie = createItem({
      id: 'm1',
      title: 'Movie 1',
      type: 'movie',
      status: 'in-progress',
      isAdult: false,
    });
    setup({
      nextSeries: series,
      nextMovie: movie,
      watchItems: [series, movie],
      inProgressSeries: [series],
    });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Series 1');
    expect(fixture.nativeElement.textContent).toContain('Movie 1');
  });

  it('shows empty states for nextSeries/nextMovie', async () => {
    setup({ watchItems: [], inProgressSeries: [], nextSeries: null, nextMovie: null });
    let fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No series in your watch list');

    const seriesNotStarted = createItem({
      id: 's1',
      title: 'S',
      type: 'series',
      status: 'not-started',
      isAdult: false,
    });
    setup({
      watchItems: [seriesNotStarted],
      inProgressSeries: [],
      nextSeries: null,
      nextMovie: null,
    });
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No series currently being watched');

    const inProg = createItem({
      id: 's2',
      title: 'S2',
      type: 'series',
      status: 'in-progress',
      isAdult: false,
    });
    setup({ watchItems: [inProg], inProgressSeries: [inProg], nextSeries: null, nextMovie: null });
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No aired series episodes available');

    setup({ watchItems: [], inProgressSeries: [], nextSeries: null, nextMovie: null });
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No movies in your watch list');

    const movieNotStarted = createItem({
      id: 'm1',
      title: 'M',
      type: 'movie',
      status: 'not-started',
      isAdult: false,
    });
    setup({
      watchItems: [movieNotStarted],
      inProgressSeries: [],
      nextSeries: null,
      nextMovie: null,
    });
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No movies currently being watched');
  });

  it('distinguishes an empty watch list from one with nothing in progress', () => {
    setup({ watchItems: [createItem({ id: '1', title: 'S', type: 'series' })] });
    let fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No series currently being watched');
    expect(fixture.nativeElement.textContent).toContain('No movies in your watch list');

    setup({ watchItems: [createItem({ id: '2', title: 'M', type: 'movie' })] });
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No movies currently being watched');
    expect(fixture.nativeElement.textContent).toContain('No series in your watch list');
  });
});

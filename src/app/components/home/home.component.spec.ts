import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from '../../app.routes';
import { Item } from '../../models/item.model';
import { RoundRobinService } from '../../services/round-robin.service';
import { WatchListService } from '../../services/watch-list.service';
import { ProviderSettingsService } from '../../services/provider-settings.service';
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
        provideRouter(routes),
        {
          provide: RoundRobinService,
          useValue: {
            nextSeries: signal(nextSeries),
            nextMovie: signal(nextMovie),
            allDeferredUntil: signal(null),
            activeDeferralUntil: () => null,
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
            getUrl: (id?: string) => Promise.resolve(id ? `blob:${id}` : null),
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
    window.localStorage.clear();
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
    ['Backlog', 'Start', 'backlog-item', 'in-progress'],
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

  describe('Backlog and Paused rows', () => {
    async function open(url = '/') {
      const router = TestBed.inject(Router);
      router.setUpLocationChangeListener();
      const harness = await RouterTestingHarness.create(url);
      const root = harness.fixture.nativeElement as HTMLElement;
      const settle = () => harness.fixture.whenStable();
      await settle();
      const section = (name: string) => {
        const list = () =>
          [...root.querySelectorAll('app-title-list')].find(
            (element) => element.querySelector('h2')!.textContent === name,
          )!;
        const toggle = () => list().querySelector<HTMLButtonElement>('button[aria-expanded]');
        return {
          rows: () => [...list().querySelectorAll('app-title-row')],
          titles: () => [...list().querySelectorAll('a')].map((link) => link.textContent),
          poster: () => list().querySelector('img')!,
          toggleText: () => toggle()?.textContent.trim(),
          isExpanded: () => toggle()?.getAttribute('aria-expanded'),
          toggle: () => toggle()!.click(),
        };
      };
      return {
        router,
        location: TestBed.inject(Location),
        settle,
        root,
        backlog: section('Backlog'),
        paused: section('Paused'),
      };
    }

    function titles(status: Item['status'], count: number, overrides: Partial<Item> = {}) {
      return Array.from({ length: count }, (_, index) =>
        createItem({
          id: `${status}-${index + 1}`,
          title: `${status} ${index + 1}`,
          status,
          createdAt: new Date(2026, 0, index + 1).toISOString(),
          ...overrides,
        }),
      );
    }

    describe.each([
      ['backlog', 'not-started'],
      ['paused', 'paused'],
    ] as const)('%s', (name, status) => {
      it('shows the runtime only when it is stored', async () => {
        const details = { source: 'tmdb' as const, id: 1, genres: [], runtimeMinutes: 24 };
        setup({
          watchItems: [
            createItem({ id: 'a', title: 'Known', status, details, createdAt: '2026-02-01' }),
            createItem({ id: 'b', title: 'Unknown', status, createdAt: '2026-01-01' }),
          ],
        });
        const page = await open();
        const [known, unknown] = page[name].rows();

        expect(known.textContent).toContain('24 min per episode');
        expect(unknown.textContent).not.toContain('min');
      });

      it('shows the stored poster and one link to the title in each row', async () => {
        setup({ watchItems: titles(status, 1, { posterId: 'poster' }) });
        const page = await open();
        const links = page[name].rows()[0].querySelectorAll('a');

        expect(page[name].poster().getAttribute('src')).toBe('blob:poster');
        expect([...links].map((link) => link.getAttribute('href'))).toEqual([`/items/${status}-1`]);
      });

      it('shows the placeholder without a stored poster', async () => {
        setup({ watchItems: titles(status, 1) });
        const page = await open();

        expect(page[name].poster().src).toMatch(/^data:image\/svg/);
      });

      it('shows the placeholder when the poster cannot load', async () => {
        setup({ watchItems: titles(status, 1, { posterId: 'broken' }) });
        const page = await open();
        page[name].poster().dispatchEvent(new Event('error'));
        await page.settle();

        expect(page[name].poster().src).toMatch(/^data:image\/svg/);
      });

      it.each([
        ['blur', true, 'blur(12px)'],
        ['blur', false, ''],
        ['show', true, ''],
      ] as const)(
        'in "%s" mode, a poster with isAdult %s has filter "%s"',
        async (mode, isAdult, filter) => {
          setup({ watchItems: titles(status, 1, { posterId: 'poster', isAdult }) });
          TestBed.inject(ProviderSettingsService).setAdultDisplayMode(mode);
          const page = await open();

          expect(page[name].poster().getAttribute('src')).toBe('blob:poster');
          expect(page[name].poster().style.filter).toBe(filter);
          expect(page.root.querySelector('[aria-label="Reveal adult poster"]')).toBeNull();
        },
      );

      it('leaves adult titles out of the rows and the total in "hide" mode', async () => {
        setup({
          watchItems: [
            ...titles(status, 6),
            createItem({ id: 'adult', title: 'Adult', status, isAdult: true }),
          ],
        });
        TestBed.inject(ProviderSettingsService).setAdultDisplayMode('hide');
        const page = await open(`/?${name}=all`);

        expect(page[name].titles()).toHaveLength(6);
        expect(page[name].titles()).not.toContain('Adult');
        page[name].toggle();
        await page.settle();
        expect(page[name].toggleText()).toBe('Show all (6)');
      });

      it('has no button for five titles', async () => {
        setup({ watchItems: titles(status, 5) });
        const page = await open();

        expect(page[name].titles()).toHaveLength(5);
        expect(page[name].toggleText()).toBeUndefined();
      });

      it('expands from the five newest titles to all of them and back', async () => {
        setup({ watchItems: titles(status, 12) });
        const page = await open();
        const newest = [12, 11, 10, 9, 8].map((number) => `${status} ${number}`);
        expect(page[name].titles()).toEqual(newest);
        expect(page[name].toggleText()).toBe('Show all (12)');
        expect(page[name].isExpanded()).toBe('false');

        page[name].toggle();
        await page.settle();
        expect(page[name].titles()).toHaveLength(12);
        expect(page[name].toggleText()).toBe('Show less');
        expect(page[name].isExpanded()).toBe('true');
        expect(page.router.url).toBe(`/?${name}=all`);

        page[name].toggle();
        await page.settle();
        expect(page[name].titles()).toEqual(newest);
        expect(page.router.url).toBe('/');
      });
    });

    describe('expansion in the URL', () => {
      beforeEach(() => {
        setup({ watchItems: [...titles('not-started', 6), ...titles('paused', 7)] });
      });

      it('changes one list without changing the other', async () => {
        const page = await open();
        page.backlog.toggle();
        await page.settle();
        expect(page.paused.titles()).toHaveLength(5);

        page.paused.toggle();
        await page.settle();
        expect(page.router.url).toBe('/?backlog=all&paused=all');

        page.backlog.toggle();
        await page.settle();
        expect(page.router.url).toBe('/?paused=all');
        expect(page.backlog.titles()).toHaveLength(5);
        expect(page.paused.titles()).toHaveLength(7);
      });

      it('keeps two changes made back to back', async () => {
        const page = await open();
        page.backlog.toggle();
        page.paused.toggle();
        await page.settle();

        expect(page.router.url).toBe('/?backlog=all&paused=all');
      });

      it('is restored when going back from a title', async () => {
        const page = await open();
        page.backlog.toggle();
        await page.settle();
        await page.router.navigateByUrl('/items/not-started-1');
        await page.settle();
        expect(page.root.querySelector('app-title-list')).toBeNull();

        page.location.back();

        await vi.waitFor(() => expect(page.backlog.titles()).toHaveLength(6));
        expect(page.paused.titles()).toHaveLength(5);
      });

      it('adds no history entry', async () => {
        const page = await open('/groups');
        await page.router.navigateByUrl('/');
        await page.settle();
        page.backlog.toggle();
        await page.settle();

        page.location.back();

        await vi.waitFor(() => expect(page.router.url).toBe('/groups'));
      });

      it('collapses when navigating to Home without params', async () => {
        const page = await open('/?backlog=all&paused=all');
        expect(page.backlog.titles()).toHaveLength(6);

        await page.router.navigateByUrl('/');
        await page.settle();

        expect(page.backlog.titles()).toHaveLength(5);
        expect(page.paused.titles()).toHaveLength(5);
      });

      it('treats unknown values as collapsed', async () => {
        const page = await open('/?backlog=nope&paused=');

        expect(page.backlog.titles()).toHaveLength(5);
        expect(page.paused.titles()).toHaveLength(5);
      });
    });
  });
});

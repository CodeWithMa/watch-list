import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Item, ItemDetails, ReadonlyItem } from '../../models/item.model';
import { DetailLookupService } from '../../services/detail-lookup.service';
import {
  AdultDisplayMode,
  ProviderSettingsService,
} from '../../services/provider-settings.service';
import { ImageStorageService } from '../../services/image-storage.service';
import { PosterComparisonService } from '../../services/poster-comparison.service';
import { WatchListService } from '../../services/watch-list.service';
import { DetailLookupComponent } from './detail-lookup.component';

const POSTER_URL = 'https://s4.anilist.co/cover.jpg';

describe('DetailLookupComponent', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    TestBed.inject(DetailLookupService).stop();
    localStorage.clear();
  });

  function setup(titles: (Partial<Item> & { title: string })[]) {
    const items = signal(
      titles.map((fields, index): Item => ({
        id: `i${index}`,
        type: 'series',
        groupId: 'ungrouped',
        status: 'not-started',
        watchHistory: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        isAdult: false,
        ...fields,
      })),
    );
    const fillDetails = (lookups: { item: ReadonlyItem; details: ItemDetails }[]) => {
      items.update((current) =>
        current.map((item) => ({
          ...item,
          details: lookups.find((lookup) => lookup.item.id === item.id)?.details ?? item.details,
        })),
      );
      return Promise.resolve({
        value: lookups.map(({ item }) => item.id),
        durability: 'persistent',
      });
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WatchListService, useValue: { items, fillDetails } },
        {
          provide: ImageStorageService,
          useValue: { version: signal(0), getUrl: (id: string) => Promise.resolve(`blob:${id}`) },
        },
      ],
    });
    const fixture = TestBed.createComponent(DetailLookupComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const buttons = () => [...root.querySelectorAll('button')];
    const nameOf = (button: HTMLElement) =>
      button.getAttribute('aria-label') ?? button.textContent.trim();
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };
    return {
      root,
      settle,
      buttonNames: () => buttons().map(nameOf),
      find: (name: string) => buttons().find((button) => nameOf(button).startsWith(name)),
      async click(name: string) {
        buttons()
          .find((button) => nameOf(button).startsWith(name))!
          .click();
        await settle();
      },
      async answer(nameFor: (title: string) => string | null, fields: object = {}) {
        const request = TestBed.inject(HttpTestingController).expectOne(
          'https://graphql.anilist.co',
        );
        const { variables } = request.request.body as { variables: Record<string, string> };
        request.flush({
          data: Object.fromEntries(
            Object.values(variables).map((title, index) => {
              const name = nameFor(title);
              const media = {
                id: index + 1,
                title: { romaji: name },
                format: 'TV',
                genres: ['Drama'],
                startDate: { year: 1999 },
                coverImage: { large: POSTER_URL },
                ...fields,
              };
              return [`title${index}`, { media: name ? [media] : [] }];
            }),
          ),
        });
        await settle();
      },
      status: () => root.querySelector('[role="status"]')!.textContent,
    };
  }

  function setAdultMode(mode: AdultDisplayMode) {
    TestBed.inject(ProviderSettingsService).setAdultDisplayMode(mode);
  }

  it('says that nothing is missing', () => {
    const { root, find } = setup([
      { title: 'Done', details: { source: 'anilist', id: 1, genres: ['Drama'] } },
    ]);
    expect(root.textContent).toContain('All titles have details.');
    expect(find('Find missing details')!.disabled).toBe(true);
  });

  it('explains when no search provider can be used', () => {
    const { root, find, settle } = setup([{ title: 'Show' }]);
    expect(root.textContent).toContain('1 title without details');
    expect(root.textContent).toContain('sent to the search providers');
    TestBed.inject(ProviderSettingsService).setEnabled('anilist', false);
    return settle().then(() => {
      expect(root.textContent).toContain('cannot be looked up');
      expect(find('Find missing details')!.disabled).toBe(true);
    });
  });

  it('shows progress, stops and continues', async () => {
    const { click, buttonNames, status } = setup([{ title: 'Show' }]);
    await click('Find missing details');
    expect(status()).toContain('0 of 1 titles checked');
    await click('Stop');
    expect(buttonNames()).toEqual(['Continue']);
    await click('Continue');
    expect(buttonNames()).toEqual(['Stop']);
  });

  it('summarises the result and lists titles without one', async () => {
    const { root, click, answer, status } = setup([{ title: 'Known' }, { title: 'Unknown' }]);
    await click('Find missing details');
    await answer((title) => (title === 'Known' ? title : null));
    expect(status()).toContain('1 filled in');
    expect(root.querySelector('details')!.textContent).toContain('Unknown');
    expect(root.textContent).toContain('1 title without details');
  });

  it('fills in the picked result', async () => {
    const { root, click, answer, find } = setup([{ title: 'One Pice' }]);
    await click('Find missing details');
    await answer(() => 'One Piece');
    const choice = root.querySelector('[role="group"]')!;
    expect(choice.textContent).toContain('One Pice');
    expect(choice.textContent).toContain('1999 · Series · AniList');
    expect(choice.querySelector('img')!.getAttribute('src')).toBe(POSTER_URL);
    expect(choice.querySelector('img')!.getAttribute('loading')).toBe('lazy');
    expect(find('Use this for One Pice: One Piece')).toBeDefined();

    await click('Use this for One Pice');
    expect(root.querySelector('[role="group"]')).toBeNull();
    expect(root.textContent).toContain('All titles have details.');
  });

  it('shows the saved poster next to the title', async () => {
    const { root, click, answer, settle } = setup([{ title: 'One Pice', posterId: 'mine' }]);
    await click('Find missing details');
    await answer(() => 'One Piece');
    await settle();
    const sources = [...root.querySelectorAll('[role="group"] img')].map((image) => [
      image.getAttribute('src'),
      image.getAttribute('alt'),
    ]);
    expect(sources).toEqual([
      ['blob:mine', 'Your saved poster for One Pice'],
      [POSTER_URL, ''],
    ]);
  });

  it('names a result with the saved poster, also while adult posters are blurred', async () => {
    const { root, click, answer, buttonNames } = setup([
      { title: 'One Pice', isAdult: true, posterId: 'mine' },
      { title: 'Other' },
    ]);
    setAdultMode('blur');
    vi.spyOn(TestBed.inject(PosterComparisonService), 'findSamePoster').mockImplementation(
      (_, candidates) => of(candidates),
    );
    await click('Find missing details');
    await answer((title) => `${title} similar`);
    const [same, other] = root.querySelectorAll('[role="group"]');
    expect(same.querySelector('img')).toBeNull();
    expect(same.textContent).toContain('Same poster');
    expect(other.textContent).not.toContain('Same poster');
    expect(buttonNames().filter((name) => name.startsWith('Use this'))).toEqual([
      'Use this for One Pice: One Pice similar, 1999 · Series · AniList, Same poster',
      'Use this for Other: Other similar, 1999 · Series · AniList',
    ]);
  });

  it('removes a skipped title and keeps the focus in the list', async () => {
    const { root, click, answer, buttonNames } = setup([{ title: 'First' }, { title: 'Second' }]);
    document.body.append(root);
    await click('Find missing details');
    await answer((title) => `${title} similar`);
    await click('Skip First');
    expect(buttonNames().filter((name) => name.startsWith('Skip'))).toEqual(['Skip Second']);
    expect(document.activeElement?.textContent).toContain('Choose the right result (1)');
  });

  it.each([
    ['show', 2, 4],
    ['blur', 2, 2],
    ['hide', 1, 2],
  ] as const)('in adult mode %s lists %i titles with %i posters', async (mode, listed, posters) => {
    const { root, click, answer, settle } = setup([
      { title: 'Adult', isAdult: true, posterId: 'adult' },
      { title: 'Other', posterId: 'other' },
    ]);
    setAdultMode(mode);
    await click('Find missing details');
    await answer((title) => `${title} similar`);
    await settle();
    expect(root.querySelectorAll('[role="group"]')).toHaveLength(listed);
    expect(root.querySelectorAll('img')).toHaveLength(posters);
    expect(root.textContent.includes('hidden because adult items')).toBe(mode === 'hide');
  });

  it('reveals and conceals the posters of one adult title in blur mode', async () => {
    const { root, click, answer, settle, buttonNames } = setup([
      { title: 'First', isAdult: true, posterId: 'first' },
      { title: 'Second', isAdult: true, posterId: 'second' },
      { title: 'Regular', posterId: 'regular' },
    ]);
    setAdultMode('blur');
    await click('Find missing details');
    await answer((title) => `${title} similar`);
    await settle();
    const posterCounts = () =>
      [...root.querySelectorAll('[role="group"]')].map((row) => row.querySelectorAll('img').length);
    expect(posterCounts()).toEqual([0, 0, 2]);
    expect(buttonNames().filter((name) => name.startsWith('Show posters'))).toEqual([
      'Show posters for First',
      'Show posters for Second',
    ]);

    await click('Show posters for First');
    await settle();
    expect(posterCounts()).toEqual([2, 0, 2]);
    await click('Hide posters for First');
    expect(posterCounts()).toEqual([0, 0, 2]);
  });

  it('conceals the poster of an adult result for another title', async () => {
    const { root, click, answer } = setup([{ title: 'Other' }]);
    TestBed.inject(ProviderSettingsService).setIncludeAdult(true);
    await click('Find missing details');
    await answer(() => 'Similar', { isAdult: true });
    expect(root.querySelectorAll('[role="group"]')).toHaveLength(1);
    expect(root.querySelector('img')).toBeNull();
  });

  it('renders twenty open titles until more are requested', async () => {
    const { root, click, settle, find } = setup(
      Array.from({ length: 25 }, (_, index) => ({ title: `Title ${index}` })),
    );
    const lookup = TestBed.inject(DetailLookupService);
    const anilist = TestBed.inject(HttpTestingController);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      lookup.start();
      for (let batch = 0; batch < 5; batch++) {
        const request = anilist.expectOne('https://graphql.anilist.co');
        const { variables } = request.request.body as { variables: object };
        request.flush({
          data: Object.fromEntries(
            Object.keys(variables).map((_, index) => [
              `title${index}`,
              { media: [{ id: 1, title: { romaji: 'Similar' }, format: 'TV' }] },
            ]),
          ),
        });
        await vi.advanceTimersByTimeAsync(10_500);
      }
    } finally {
      vi.useRealTimers();
    }
    await settle();
    expect(root.querySelectorAll('[role="group"]')).toHaveLength(20);
    await click('Show more');
    expect(root.querySelectorAll('[role="group"]')).toHaveLength(25);
    expect(find('Show more')).toBeUndefined();
  });
});

import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';
import { createDefaultStorageData } from '../domain/storage-schema';
import { Item } from '../models/item.model';
import { DetailLookupService } from './detail-lookup.service';
import { ImageStorageService } from './image-storage.service';
import { ProviderSettingsService } from './provider-settings.service';
import { StorageService } from './storage.service';
import { CollectionConflictError } from './collection-store.service';
import { replaceCollection } from './storage.test-utils';
import { TmdbSettingsService } from './tmdb-settings.service';
import { WatchListService } from './watch-list.service';

const ANILIST_URL = 'https://graphql.anilist.co';
const TITLE_GAP_MS = 2100;

describe('DetailLookupService', () => {
  let lookup: DetailLookupService;
  let storage: StorageService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
  });

  afterEach(() => {
    lookup.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  async function setup(
    titles: (Partial<Item> & { title: string })[],
    { tmdb = false, anilist = true } = {},
  ) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    storage = TestBed.inject(StorageService);
    http = TestBed.inject(HttpTestingController);
    await settle(storage.initialize());
    const items = titles.map((fields, index): Item => ({
      id: `i${index}`,
      type: 'series',
      groupId: 'ungrouped',
      status: 'not-started',
      watchHistory: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      isAdult: false,
      ...fields,
    }));
    await settle(
      replaceCollection(storage, {
        ...createDefaultStorageData(),
        items: Object.fromEntries(items.map((item) => [item.id, item])),
      }),
    );
    if (tmdb) TestBed.inject(TmdbSettingsService).saveCredentials('token', '');
    TestBed.inject(ProviderSettingsService).setEnabled('anilist', anilist);
    lookup = TestBed.inject(DetailLookupService);
  }

  async function settle<T>(work: Promise<T>) {
    let settled = false;
    const finish = () => (settled = true);
    work.then(finish, finish);
    while (!settled) await flush();
    return work;
  }

  async function flush() {
    for (let turn = 0; turn < 20; turn++) {
      await vi.advanceTimersByTimeAsync(0);
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  async function advance(ms: number) {
    await vi.advanceTimersByTimeAsync(ms);
    await flush();
  }

  function titlesOf(request: TestRequest) {
    return Object.values((request.request.body as { variables: Record<string, string> }).variables);
  }

  function media(id: number, title: string, fields: object = {}) {
    return {
      id,
      title: { romaji: title },
      format: 'TV',
      duration: 24,
      genres: ['Drama'],
      ...fields,
    };
  }

  function answerAnilist(
    request: TestRequest,
    find = (title: string, id: number) => [media(id, title)],
  ) {
    request.flush({
      data: Object.fromEntries(
        titlesOf(request).map((title, index) => [
          `title${index}`,
          { media: find(title, index + 1) },
        ]),
      ),
    });
    return flush();
  }

  function anilistRequests() {
    return http.match(ANILIST_URL);
  }

  function tmdbRequests() {
    return http.match(({ url }) => url.startsWith('https://api.themoviedb.org/'));
  }

  function limit(request: TestRequest, headers: Record<string, string> = {}) {
    request.flush('', { status: 429, statusText: 'Too Many Requests', headers });
    return flush();
  }

  const detailsOf = (id: string) => storage.getData().items[id]?.details;
  const titles = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ title: `Title ${index}` }));

  it('fills exact AniList matches in batches of five and pauses for each title', async () => {
    await setup(titles(7));
    lookup.start();
    const [first, ...none] = anilistRequests();
    expect(none).toEqual([]);
    expect(titlesOf(first)).toHaveLength(5);
    await answerAnilist(first);
    expect(lookup.progress()).toEqual({ done: 5, total: 7 });

    await advance(5 * TITLE_GAP_MS - 100);
    expect(anilistRequests()).toEqual([]);
    await advance(100);
    const [second] = anilistRequests();
    expect(titlesOf(second)).toEqual(['Title 5', 'Title 6']);
    await answerAnilist(second);

    expect(lookup.phase()).toBe('finished');
    expect(lookup.filled()).toBe(7);
    expect(lookup.missing()).toEqual([]);
    expect(detailsOf('i0')).toMatchObject({
      source: 'anilist',
      id: 1,
      runtimeMinutes: 24,
      genres: ['Drama'],
    });
  });

  it('sends at most four TMDB requests at the same time and loads details of a match', async () => {
    await setup(titles(6), { tmdb: true, anilist: false });
    lookup.start();
    const searches = tmdbRequests();
    expect(searches).toHaveLength(4);
    searches[0].flush({
      results: [{ id: 5, name: 'Title 0', first_air_date: '2020-01-01' }],
    });
    await flush();
    const freed = tmdbRequests();
    expect(freed).toHaveLength(1);
    [...searches.slice(1), ...freed].forEach((request) => request.flush({ results: [] }));
    await flush();
    const rest = tmdbRequests();
    expect(rest.map(({ request }) => request.url)).toEqual(
      expect.arrayContaining(['https://api.themoviedb.org/3/tv/5']),
    );
    for (const request of rest) {
      request.flush(
        request.request.url.endsWith('/5')
          ? { episode_run_time: [45], genres: [{ name: 'Crime' }] }
          : { results: [] },
      );
    }
    await flush();
    expect(lookup.phase()).toBe('finished');
    expect(detailsOf('i0')).toMatchObject({
      source: 'tmdb',
      id: 5,
      year: 2020,
      runtimeMinutes: 45,
      genres: ['Crime'],
    });
    expect(lookup.withoutResult()).toHaveLength(5);
  });

  it('searches OVAs and ONAs only on AniList', async () => {
    await setup([{ title: 'Ova', type: 'ova' }, { title: 'Show' }], { tmdb: true });
    lookup.start();
    await answerAnilist(anilistRequests()[0], () => []);
    expect(tmdbRequests().map(({ request }) => request.params.get('query'))).toEqual(['Show']);
  });

  it('skips titles that no usable provider covers', async () => {
    await setup([{ title: 'Ova', type: 'ova' }, { title: 'Show' }], { anilist: false });
    expect(lookup.canStart()).toBe(false);
    lookup.start();
    expect(lookup.phase()).toBe('idle');

    TestBed.inject(TmdbSettingsService).saveCredentials('token', '');
    expect(lookup.unsupported().map(({ title }) => title)).toEqual(['Ova']);
    expect(lookup.canStart()).toBe(true);
  });

  it('asks for adult results only for titles marked as adult', async () => {
    await setup([{ title: 'Adult', isAdult: true }, { title: 'Other' }]);
    lookup.start();
    await answerAnilist(anilistRequests()[0], (title, id) => [media(id, title, { isAdult: true })]);
    expect(detailsOf('i0')).toBeDefined();
    expect(lookup.withoutResult().map(({ title }) => title)).toEqual(['Other']);
  });

  it.each([
    [{ 'Retry-After': '5' }, 5000],
    [{}, 60_000],
  ])('waits after a rate limit with headers %o and retries once', async (headers, waitMs) => {
    await setup(titles(1));
    lookup.start();
    await limit(anilistRequests()[0], headers);
    expect(lookup.rateLimited()).toBe(true);
    await advance(waitMs - 100);
    expect(anilistRequests()).toEqual([]);
    await advance(100);
    expect(lookup.rateLimited()).toBe(false);
    await answerAnilist(anilistRequests()[0]);
    expect(lookup.filled()).toBe(1);
  });

  it('counts a title as failed after a second rate limit and tries it again on the next start', async () => {
    await setup(titles(1));
    lookup.start();
    await limit(anilistRequests()[0], { 'Retry-After': '5' });
    await advance(5000);
    await limit(anilistRequests()[0], { 'Retry-After': '5' });
    expect(lookup.phase()).toBe('finished');
    expect(lookup.failed()).toHaveLength(1);

    lookup.start();
    expect(lookup.failed()).toEqual([]);
    expect(anilistRequests()).toEqual([]);
    await advance(5000);
    await answerAnilist(anilistRequests()[0]);
    expect(lookup.filled()).toBe(1);
  });

  it('never fills a title when one of its providers fails', async () => {
    await setup(titles(2), { tmdb: true });
    lookup.start();
    await answerAnilist(anilistRequests()[0]);
    const [broken, working] = tmdbRequests();
    broken.flush('', { status: 500, statusText: 'Error' });
    working.flush({ results: [] });
    await flush();
    expect(lookup.failed().map(({ id }) => id)).toEqual(['i0']);
    expect(detailsOf('i0')).toBeUndefined();
    expect(detailsOf('i1')).toBeDefined();
  });

  it('fails only the titles that AniList did not answer', async () => {
    await setup(titles(2));
    lookup.start();
    anilistRequests()[0].flush({
      data: { title0: null, title1: { media: [media(1, 'Title 1')] } },
    });
    await flush();
    expect(lookup.failed().map(({ id }) => id)).toEqual(['i0']);
    expect(detailsOf('i1')).toBeDefined();
  });

  it('stops requests and timers, keeps saved details and continues with the rest', async () => {
    await setup(titles(11));
    lookup.start();
    await answerAnilist(anilistRequests()[0], (title, id) => (id === 1 ? [] : [media(id, title)]));
    await advance(5 * TITLE_GAP_MS);
    const [pending] = anilistRequests();
    lookup.stop();
    expect(pending.cancelled).toBe(true);
    await advance(20_000);
    expect(anilistRequests()).toEqual([]);
    expect(lookup.phase()).toBe('stopped');
    expect(lookup.filled()).toBe(4);
    expect(detailsOf('i1')).toBeDefined();

    expect(lookup.canContinue()).toBe(true);
    lookup.start();
    expect(lookup.progress()).toEqual({ done: 0, total: 6 });
    const [next] = anilistRequests();
    expect(titlesOf(next)[0]).toBe('Title 5');
    await answerAnilist(next);
    await advance(5 * TITLE_GAP_MS);
    await answerAnilist(anilistRequests()[0]);
    expect(lookup.phase()).toBe('finished');
    expect(lookup.filled()).toBe(10);
    expect(lookup.withoutResult().map(({ id }) => id)).toEqual(['i0']);
  });

  it('keeps the pause between requests after a stop', async () => {
    await setup(titles(1));
    lookup.start();
    anilistRequests();
    lookup.stop();
    lookup.start();
    expect(anilistRequests()).toEqual([]);
    await advance(TITLE_GAP_MS);
    expect(anilistRequests()).toHaveLength(1);
  });

  it('ignores a second start while running', async () => {
    await setup(titles(1));
    lookup.start();
    lookup.start();
    expect(anilistRequests()).toHaveLength(1);
    await advance(5000);
    expect(anilistRequests()).toEqual([]);
  });

  it('does not search again for skipped titles and titles waiting for a choice', async () => {
    await setup(titles(3));
    lookup.start();
    await answerAnilist(anilistRequests()[0], (title, id) =>
      id === 3 ? [] : [media(id, `${title} similar`)],
    );
    expect(lookup.choices().map(({ item }) => item.id)).toEqual(['i0', 'i1']);
    lookup.skip(lookup.choices()[0].item);
    expect(lookup.choices().map(({ item }) => item.id)).toEqual(['i1']);

    lookup.start();
    await advance(3 * TITLE_GAP_MS);
    expect(titlesOf(anilistRequests()[0])).toEqual(['Title 2']);
  });

  it('saves a chosen AniList result without another request', async () => {
    await setup(titles(1));
    lookup.start();
    await answerAnilist(anilistRequests()[0], () => [media(9, 'Similar')]);
    const [{ item, candidates }] = lookup.choices();
    await settle(lookup.choose(item, candidates[0]));
    expect(anilistRequests()).toEqual([]);
    expect(detailsOf('i0')).toMatchObject({ source: 'anilist', id: 9, genres: ['Drama'] });
    expect(lookup.choices()).toEqual([]);
    expect(lookup.filled()).toBe(1);
  });

  it('keeps the choice and the saved provider when the chosen result is empty', async () => {
    const details = { source: 'tmdb' as const, id: 19, year: 1927, genres: [] };
    await setup([{ title: 'Metropolis', type: 'movie', details }]);
    lookup.start();
    await answerAnilist(anilistRequests()[0], () => [
      media(9, 'Similar', { format: 'MOVIE', duration: null, genres: [] }),
      media(10, 'Other', { format: 'MOVIE' }),
    ]);
    const [{ item, candidates }] = lookup.choices();
    await settle(lookup.choose(item, candidates[0]));
    expect(detailsOf('i0')).toEqual(details);
    expect(lookup.choices()[0].error).toContain('no runtime or genres');

    await settle(lookup.choose(item, candidates[1]));
    expect(detailsOf('i0')).toMatchObject({ source: 'anilist', id: 10 });
    expect(lookup.choices()).toEqual([]);
  });

  it('keeps a TMDB choice open when its details cannot be loaded', async () => {
    await setup(titles(1), { tmdb: true, anilist: false });
    lookup.start();
    tmdbRequests()[0].flush({ results: [{ id: 5, name: 'Similar' }] });
    await flush();
    const [{ item, candidates }] = lookup.choices();
    const failing = lookup.choose(item, candidates[0]);
    expect(lookup.choices()[0].saving).toBe(true);
    tmdbRequests()[0].flush('', { status: 500, statusText: 'Error' });
    await settle(failing);
    expect(lookup.choices()[0].saving).toBeFalsy();
    expect(lookup.choices()[0].error).toContain('try again');

    const retried = lookup.choose(item, candidates[0]);
    tmdbRequests()[0].flush({ genres: [{ name: 'Crime' }] });
    await settle(retried);
    expect(detailsOf('i0')).toMatchObject({ source: 'tmdb', id: 5, genres: ['Crime'] });
  });

  it('searches by title when the saved details are empty, also after a type change', async () => {
    const details = { source: 'tmdb' as const, id: 123, genres: [] };
    await setup([{ title: 'Retyped', type: 'movie', details }], { tmdb: true, anilist: false });
    lookup.start();
    const [search] = tmdbRequests();
    expect(search.request.url).toBe('https://api.themoviedb.org/3/search/movie');
    search.flush({ results: [{ id: 9, title: 'Retyped' }] });
    const [request] = tmdbRequests();
    expect(request.request.url).toBe('https://api.themoviedb.org/3/movie/9');
    request.flush({ runtime: 100, genres: [{ name: 'Drama' }] });
    await flush();
    expect(detailsOf('i0')).toMatchObject({ id: 9, runtimeMinutes: 100, genres: ['Drama'] });
  });

  it('does not save a match without runtime and genres, so another provider can fill it', async () => {
    await setup(titles(1));
    lookup.start();
    await answerAnilist(anilistRequests()[0], (title, id) => [
      media(id, title, { duration: null, genres: [] }),
    ]);
    expect(lookup.withoutResult()).toHaveLength(1);
    expect(detailsOf('i0')).toBeUndefined();

    TestBed.inject(TmdbSettingsService).saveCredentials('token', '');
    lookup.start();
    await advance(TITLE_GAP_MS);
    await answerAnilist(anilistRequests()[0], () => []);
    expect(tmdbRequests().map(({ request }) => request.params.get('query'))).toEqual(['Title 0']);
  });

  it('sends no queued TMDB search after a stop', async () => {
    await setup(titles(6), { tmdb: true, anilist: false });
    lookup.start();
    const active = tmdbRequests();
    expect(active).toHaveLength(4);
    lookup.stop();
    expect(active.every(({ cancelled }) => cancelled)).toBe(true);
    await advance(50);
    expect(tmdbRequests()).toEqual([]);

    lookup.start();
    await flush();
    expect(tmdbRequests()).toHaveLength(4);
  });

  it('searches again when the start date changed during the run', async () => {
    const progress = (firstEpisodeAirDate: string) => ({
      season: 1,
      episode: 1,
      seasons: [{ seasonNumber: 1, firstEpisodeAirDate }],
    });
    await setup([{ title: 'One Piece', progress: progress('1999-10-20') }]);
    const twoShows = () => [
      media(1, 'One Piece', { startDate: { year: 1999, month: 10, day: 20 } }),
      media(2, 'One Piece', { startDate: { year: 2023, month: 8, day: 31 } }),
    ];
    lookup.start();
    const [request] = anilistRequests();
    await settle(
      storage.mutate((draft) => {
        draft.items['i0'].progress = progress('2023-08-31');
      }),
    );
    await answerAnilist(request, twoShows);
    expect(detailsOf('i0')).toBeUndefined();

    lookup.start();
    await advance(TITLE_GAP_MS);
    await answerAnilist(anilistRequests()[0], twoShows);
    expect(detailsOf('i0')).toMatchObject({ id: 2, year: 2023 });
  });

  it('leaves titles alone that were renamed or deleted during the run', async () => {
    await setup(titles(3));
    const watchList = TestBed.inject(WatchListService);
    lookup.start();
    const [request] = anilistRequests();
    await settle(watchList.updateItem('i0', { title: 'Renamed' }));
    await settle(watchList.deleteItem('i1'));
    await answerAnilist(request);
    expect(detailsOf('i0')).toBeUndefined();
    expect(detailsOf('i1')).toBeUndefined();
    expect(lookup.filled()).toBe(1);

    lookup.start();
    await advance(3 * TITLE_GAP_MS);
    expect(titlesOf(anilistRequests()[0])).toEqual(['Renamed']);
  });

  it('does not send queued requests to a provider that was turned off', async () => {
    await setup(titles(6));
    lookup.start();
    await answerAnilist(anilistRequests()[0]);
    TestBed.inject(ProviderSettingsService).setEnabled('anilist', false);
    await advance(5 * TITLE_GAP_MS);
    expect(anilistRequests()).toEqual([]);
    expect(lookup.phase()).toBe('finished');
    expect(lookup.filled()).toBe(5);
  });

  it('stops with a message on a storage conflict and keeps the open choices', async () => {
    await setup(titles(7));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    lookup.start();
    const [request] = anilistRequests();
    const conflict = new CollectionConflictError();
    vi.spyOn(storage, 'mutate').mockRejectedValueOnce(conflict);
    await answerAnilist(request, (title, id) => [media(id, id === 1 ? 'Similar' : title)]);
    expect(lookup.phase()).toBe('stopped');
    expect(lookup.error()).toBe(conflict.message);
    expect(lookup.choices().map(({ item }) => item.id)).toEqual(['i0']);
    await advance(20_000);
    expect(anilistRequests()).toEqual([]);

    lookup.start();
    expect(lookup.error()).toBeNull();
    expect(lookup.progress().total).toBe(6);
    const [retry] = anilistRequests();
    expect(titlesOf(retry)[0]).toBe('Title 1');
    await answerAnilist(retry);
    expect(lookup.filled()).toBe(5);
  });

  describe('with a saved poster', () => {
    const FLAT = 1;
    const SAVED = 2;
    const OTHER = 3;
    const coverUrl = (id: number) => `https://s4.anilist.co/${id}.jpg`;
    const picture = (seed: number) => new Blob(['x'.repeat(seed)], { type: 'image/jpeg' });
    const closeBitmap = vi.fn();
    let savedPicture: number | undefined;

    beforeEach(() => {
      savedPicture = SAVED;
      closeBitmap.mockClear();
      vi.stubGlobal('createImageBitmap', ({ size }: Blob) =>
        Promise.resolve({ seed: size, close: closeBitmap }),
      );
      vi.stubGlobal(
        'OffscreenCanvas',
        class {
          private seed = 0;
          getContext() {
            return {
              drawImage: ({ seed }: { seed: number }) => (this.seed = seed),
              getImageData: (_x: number, _y: number, width: number, height: number) => ({
                data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, index) =>
                  this.seed === FLAT ? 128 : (Math.floor(index / 4) ** 2 * this.seed * 37) % 251,
                ),
              }),
            };
          }
        },
      );
    });

    async function setupPosters(items: (Partial<Item> & { title: string })[]) {
      await setup(items.map((item) => ({ posterId: 'mine', ...item })));
      vi.spyOn(TestBed.inject(ImageStorageService), 'get').mockImplementation((id) =>
        Promise.resolve(savedPicture ? { id, blob: picture(savedPicture) } : undefined),
      );
    }

    const covers = (count: number, fields: object) => (title: string) =>
      Array.from({ length: count }, (_, index) =>
        media(index + 1, title, { coverImage: { large: coverUrl(index + 1) }, ...fields }),
      );

    function downloads() {
      return http.match(({ url }) => url.startsWith('https://s4.anilist.co/'));
    }

    async function search(count: number, fields = {}) {
      lookup.start();
      await answerAnilist(anilistRequests()[0], covers(count, fields));
      return downloads();
    }

    it('fills in the only result of that name with the saved poster', async () => {
      await setupPosters([{ title: 'Monster' }]);
      const [first, second] = await search(2);
      first.flush(picture(OTHER));
      second.flush(picture(SAVED));
      await flush();
      expect(detailsOf('i0')).toMatchObject({ source: 'anilist', id: 2 });
      expect(lookup.filled()).toBe(1);
      expect(closeBitmap).toHaveBeenCalledTimes(3);
    });

    it('asks and marks the results when two of them have the saved poster', async () => {
      await setupPosters([{ title: 'Monster' }]);
      const [first, ...others] = await search(3);
      first.flush(picture(OTHER));
      others.forEach((request) => request.flush(picture(SAVED)));
      await flush();
      expect(lookup.choices()[0].candidates.map(({ id, samePoster }) => [id, samePoster])).toEqual([
        [2, true],
        [3, true],
        [1, undefined],
      ]);
    });

    it('asks when the result with the saved poster has no runtime and genres', async () => {
      await setupPosters([{ title: 'Monster' }]);
      lookup.start();
      await answerAnilist(anilistRequests()[0], (title) => [
        media(1, title, { coverImage: { large: coverUrl(1) } }),
        media(2, title, { coverImage: { large: coverUrl(2) }, duration: null, genres: [] }),
      ]);
      const [first, second] = downloads();
      first.flush(picture(OTHER));
      second.flush(picture(SAVED));
      await flush();
      expect(detailsOf('i0')).toBeUndefined();
      expect(lookup.withoutResult()).toEqual([]);
      const [{ item, candidates }] = lookup.choices();
      expect(candidates.map(({ id, samePoster }) => [id, samePoster])).toEqual([
        [2, true],
        [1, undefined],
      ]);
      await settle(lookup.choose(item, candidates[1]));
      expect(detailsOf('i0')).toMatchObject({ id: 1, runtimeMinutes: 24 });
    });

    it('downloads nothing for a clear match', async () => {
      await setupPosters([{ title: 'Monster' }]);
      expect(await search(1)).toEqual([]);
      expect(lookup.filled()).toBe(1);
    });

    it('downloads nothing for a title without a poster', async () => {
      await setupPosters([{ title: 'Monster', posterId: undefined }]);
      expect(await search(2)).toEqual([]);
      expect(lookup.choices()).toHaveLength(1);
    });

    it.each([
      ['missing', undefined],
      ['flat', FLAT],
    ])('downloads nothing when the saved image is %s', async (_, seed) => {
      savedPicture = seed;
      await setupPosters([{ title: 'Monster' }]);
      expect(await search(2)).toEqual([]);
      expect(lookup.choices()).toHaveLength(1);
    });

    it('downloads at most four posters at the same time across titles', async () => {
      await setupPosters([{ title: 'Monster' }, { title: 'Trigun' }]);
      const active = await search(3);
      expect(active).toHaveLength(4);
      active[0].flush(picture(OTHER));
      await flush();
      expect(downloads()).toHaveLength(1);
    });

    it.each([404, 429])('ignores a poster that fails with status %i', async (status) => {
      await setupPosters([{ title: 'Monster' }]);
      const [broken, working] = await search(2);
      broken.flush(new Blob(), { status, statusText: 'Error' });
      working.flush(picture(SAVED));
      await flush();
      expect(detailsOf('i0')).toMatchObject({ id: 2 });
      expect(lookup.failed()).toEqual([]);
    });

    it('asks when a poster does not arrive within ten seconds', async () => {
      await setupPosters([{ title: 'Monster' }]);
      const [slow, other] = await search(2);
      other.flush(picture(OTHER));
      await advance(9900);
      expect(lookup.phase()).toBe('running');
      await advance(100);
      expect(slow.cancelled).toBe(true);
      expect(lookup.phase()).toBe('finished');
      expect(lookup.choices()[0].candidates.map(({ id }) => id)).toEqual([1, 2]);
    });

    it('cancels active and queued downloads on stop', async () => {
      await setupPosters([{ title: 'Monster' }]);
      const active = await search(6);
      expect(active).toHaveLength(4);
      lookup.stop();
      expect(active.every(({ cancelled }) => cancelled)).toBe(true);
      await advance(20_000);
      expect(downloads()).toEqual([]);
      expect(lookup.canContinue()).toBe(true);
    });

    it('does not save the match when the saved poster changed during the run', async () => {
      await setupPosters([{ title: 'Monster' }]);
      const [first, second] = await search(2);
      await settle(
        storage.mutate((draft) => {
          delete draft.items['i0'].posterId;
        }),
      );
      first.flush(picture(SAVED));
      second.flush(picture(OTHER));
      await flush();
      expect(lookup.phase()).toBe('finished');
      expect(detailsOf('i0')).toBeUndefined();
      expect(lookup.canStart()).toBe(true);
    });
  });
});

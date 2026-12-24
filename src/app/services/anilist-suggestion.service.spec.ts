import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AnilistSuggestionService } from './anilist-suggestion.service';

describe('AnilistSuggestionService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('searches AniList and maps TV, TV_SHORT, movie, OVA, and ONA results', () => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let suggestions: unknown;

    service.search('cowboy bebop').subscribe((results) => {
      suggestions = results;
    });

    const request = http.expectOne((req) => req.url === 'https://graphql.anilist.co');
    expect(request.request.method).toBe('POST');
    const body = request.request.body as { query: string; variables: { search: string } };
    expect(body.variables.search).toBe('cowboy bebop');
    expect(body.query).toContain('media(search:');
    expect(body.query).toContain('isAdult: false');

    request.flush({
      data: {
        Page: {
          media: [
            {
              id: 1,
              title: {
                romaji: 'Cowboy Bebop',
                english: 'Cowboy Bebop',
                native: 'カウボーイビバップ',
              },
              format: 'TV',
              episodes: 26,
              startDate: { year: 1998, month: 4, day: 3 },
              coverImage: {
                extraLarge: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg',
              },
              description: 'Crime is timeless.<br>Space western.',
            },
            {
              id: 5,
              title: { romaji: 'Cowboy Bebop: The Movie', english: null, native: null },
              format: 'MOVIE',
              episodes: 1,
              startDate: { year: 2001, month: 9, day: 1 },
            },
            {
              id: 6,
              title: { romaji: 'OVA Title', english: null },
              format: 'OVA',
              episodes: 4,
              startDate: { year: 2020, month: 1, day: 1 },
              coverImage: {
                large: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx6.jpg',
              },
            },
            {
              id: 7,
              title: { english: 'ONA Title', romaji: '', native: '' },
              format: 'ONA',
              episodes: 12,
              startDate: { year: 2021, month: 6, day: 1 },
            },
            {
              id: 10,
              title: { romaji: 'TV Short Title' },
              format: 'TV_SHORT',
              episodes: 12,
              startDate: { year: 2022, month: 3, day: 5 },
            },
            {
              id: 8,
              title: { romaji: 'Special Title' },
              format: 'SPECIAL',
              episodes: 1,
            },
            {
              id: 9,
              title: { romaji: 'Music Title' },
              format: 'MUSIC',
              episodes: 1,
            },
          ],
        },
      },
    });

    expect(suggestions).toEqual([
      {
        id: 1,
        source: 'anilist',
        title: 'Cowboy Bebop',
        type: 'series',
        year: '1998',
        overview: 'Crime is timeless. Space western.',
        posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg',
        isAdult: false,
      },
      {
        id: 5,
        source: 'anilist',
        title: 'Cowboy Bebop: The Movie',
        type: 'movie',
        year: '2001',
        overview: undefined,
        posterUrl: undefined,
        isAdult: false,
      },
      {
        id: 6,
        source: 'anilist',
        title: 'OVA Title',
        type: 'ova',
        year: '2020',
        overview: undefined,
        posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx6.jpg',
        isAdult: false,
      },
      {
        id: 7,
        source: 'anilist',
        title: 'ONA Title',
        type: 'ona',
        year: '2021',
        overview: undefined,
        posterUrl: undefined,
        isAdult: false,
      },
      {
        id: 10,
        source: 'anilist',
        title: 'TV Short Title',
        type: 'series',
        year: '2022',
        overview: undefined,
        posterUrl: undefined,
        isAdult: false,
      },
    ]);
  });

  it('prefers romaji title then english then native', () => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let suggestions: unknown;

    service.search('test').subscribe((results) => {
      suggestions = results;
    });

    http
      .expectOne((req) => req.url === 'https://graphql.anilist.co')
      .flush({
        data: {
          Page: {
            media: [
              {
                id: 100,
                title: { romaji: '', english: 'English Title', native: 'Native Title' },
                format: 'TV',
                episodes: 12,
                startDate: { year: 2023, month: 1, day: 1 },
              },
              {
                id: 101,
                title: { romaji: '', english: '', native: 'Native Only' },
                format: 'TV',
                episodes: 12,
                startDate: { year: 2023, month: 1, day: 1 },
              },
              {
                id: 102,
                title: { romaji: '', english: '', native: '' },
                format: 'TV',
                episodes: 12,
                startDate: { year: 2023, month: 1, day: 1 },
              },
            ],
          },
        },
      });

    expect(suggestions).toEqual([
      {
        id: 100,
        source: 'anilist',
        title: 'English Title',
        type: 'series',
        year: '2023',
        overview: undefined,
        posterUrl: undefined,
        isAdult: false,
      },
      {
        id: 101,
        source: 'anilist',
        title: 'Native Only',
        type: 'series',
        year: '2023',
        overview: undefined,
        posterUrl: undefined,
        isAdult: false,
      },
    ]);
  });

  it('fetches anime details and maps to a single season entry', () => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let details: unknown;

    service.getAnimeDetails(1).subscribe((result) => {
      details = result;
    });

    const request = http.expectOne((req) => req.url === 'https://graphql.anilist.co');
    expect(request.request.method).toBe('POST');
    const body = request.request.body as { variables: { id: number } };
    expect(body.variables.id).toBe(1);

    request.flush({
      data: {
        Media: {
          id: 1,
          format: 'TV',
          episodes: 26,
          startDate: { year: 1998, month: 4, day: 3 },
        },
      },
    });

    expect(details).toEqual({
      seasons: [
        {
          seasonNumber: 1,
          totalEpisodes: 26,
          firstEpisodeAirDate: '1998-04-03',
        },
      ],
      genres: [],
    });
  });

  it('handles ongoing anime with null episodes and missing air date', () => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let details: unknown;

    service.getAnimeDetails(999).subscribe((result) => {
      details = result;
    });

    http
      .expectOne((req) => req.url === 'https://graphql.anilist.co')
      .flush({
        data: {
          Media: {
            id: 999,
            format: 'TV',
            episodes: null,
            startDate: { year: null, month: null, day: null },
          },
        },
      });

    expect(details).toEqual({ seasons: [], genres: [] });
  });

  function fetchDetails(Media: Record<string, unknown>) {
    let details: unknown;
    TestBed.inject(AnilistSuggestionService)
      .getAnimeDetails(7)
      .subscribe((result) => (details = result));
    const request = TestBed.inject(HttpTestingController).expectOne('https://graphql.anilist.co');
    const { query } = request.request.body as { query: string };
    expect(query).toMatch(/\bduration\b/);
    expect(query).toMatch(/\bgenres\b/);
    request.flush({ data: { Media } });
    return details;
  }

  it('requests and maps duration and genres', () => {
    expect(fetchDetails({ duration: 24, genres: ['Action', 'Sci-Fi'] })).toEqual({
      seasons: [],
      runtimeMinutes: 24,
      genres: ['Action', 'Sci-Fi'],
    });
  });

  it.each([undefined, null, 0, -1, 23.5, '24'])('treats the duration %j as unknown', (duration) => {
    expect(fetchDetails({ duration })).toEqual({ seasons: [], genres: [] });
  });

  it('skips malformed genres', () => {
    expect(fetchDetails({ genres: [null, 4, '', 'Drama'] })).toEqual({
      seasons: [],
      genres: ['Drama'],
    });
    expect(fetchDetails({ genres: 'Drama' })).toEqual({ seasons: [], genres: [] });
  });

  it('returns no suggestions for short queries and invalid ids', () => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let results: unknown;

    service.search('b').subscribe((suggestions) => {
      results = suggestions;
    });
    service.getAnimeDetails(0).subscribe((details) => {
      expect(details).toBeNull();
    });
    service.getAnimeDetails(1.5).subscribe((details) => {
      expect(details).toBeNull();
    });

    expect(results).toEqual([]);
    http.expectNone('https://graphql.anilist.co');
    http.verify();
  });

  it('propagates HTTP errors to callers', () => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let errorStatus: number | undefined;

    service.search('cowboy').subscribe({
      error: (error: { status?: number }) => {
        errorStatus = error.status;
      },
    });

    http
      .expectOne((req) => req.url === 'https://graphql.anilist.co')
      .flush(
        { errors: [{ message: 'Too Many Requests.', status: 429 }] },
        { status: 429, statusText: 'Too Many Requests' },
      );

    expect(errorStatus).toBe(429);
  });

  it('strips HTML tags and decodes entities in overview', () => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let suggestions: unknown;

    service.search('test').subscribe((results) => {
      suggestions = results;
    });

    http
      .expectOne((req) => req.url === 'https://graphql.anilist.co')
      .flush({
        data: {
          Page: {
            media: [
              {
                id: 200,
                title: { romaji: 'Html Anime' },
                format: 'TV',
                episodes: 12,
                startDate: { year: 2024, month: 7, day: 1 },
                description:
                  '<i>Great</i> anime &amp; more<br>Next line. &lt; &gt; &quot; &#039; &#39;',
              },
            ],
          },
        },
      });

    expect(suggestions).toEqual([
      {
        id: 200,
        source: 'anilist',
        title: 'Html Anime',
        type: 'series',
        year: '2024',
        overview: "Great anime & more Next line. < > \" ' '",
        posterUrl: undefined,
        isAdult: false,
      },
    ]);
  });

  it.each([
    ['&amp;lt;b&amp;gt;', '&lt;b&gt;'],
    ['&amp;quot;', '&quot;'],
    ['&amp;#039;', '&#039;'],
    ['&amp;#39;', '&#39;'],
    ['&amp;amp;', '&amp;'],
  ])('decodes only one entity layer in overview %s', (description, expectedOverview) => {
    const service = TestBed.inject(AnilistSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let overview: string | undefined;

    service.search('test').subscribe((results) => {
      overview = results[0]?.overview;
    });

    http
      .expectOne((req) => req.url === 'https://graphql.anilist.co')
      .flush({
        data: {
          Page: {
            media: [{ id: 200, title: { romaji: 'Html Anime' }, format: 'TV', description }],
          },
        },
      });

    expect(overview).toBe(expectedOverview);
  });

  describe('findCandidates', () => {
    const media = (id: number, fields: object = {}) => ({
      id,
      title: { romaji: `Romaji ${id}`, english: `English ${id}`, native: '日本' },
      format: 'TV',
      duration: 24,
      genres: ['Drama'],
      startDate: { year: 2020, month: 4, day: 5 },
      coverImage: { large: 'https://s4.anilist.co/cover.jpg' },
      isAdult: false,
      ...fields,
    });

    function find(queries: { title: string; includeAdult: boolean }[], response: object | null) {
      let results: unknown;
      TestBed.inject(AnilistSuggestionService)
        .findCandidates(queries)
        .subscribe((value) => (results = value));
      const request = TestBed.inject(HttpTestingController).expectOne('https://graphql.anilist.co');
      request.flush(response);
      const body = request.request.body as { query: string; variables: Record<string, string> };
      return { results, ...body };
    }

    it('looks up several titles in one request and maps complete candidates', () => {
      const { results, variables } = find(
        [
          { title: ' First ', includeAdult: false },
          { title: 'Second', includeAdult: false },
        ],
        { data: { title0: { media: [media(1)] }, title1: { media: [] } } },
      );
      expect(Object.values(variables)).toEqual(['First', 'Second']);
      expect(results).toEqual([
        [
          {
            source: 'anilist',
            id: 1,
            names: ['Romaji 1', 'English 1', '日本'],
            type: 'series',
            year: 2020,
            startDate: '2020-04-05',
            posterUrl: 'https://s4.anilist.co/cover.jpg',
            isAdult: false,
            isAnime: true,
            runtimeMinutes: 24,
            genres: ['Drama'],
          },
        ],
        [],
      ]);
    });

    it('sends titles with quotes and backslashes only as variables', () => {
      const title = 'A "quoted" \\ title }';
      const { query, variables } = find([{ title, includeAdult: false }], {
        data: { title0: { media: [] } },
      });
      expect(Object.values(variables)).toEqual([title]);
      expect(query).not.toContain('quoted');
    });

    it('returns adult results only for the titles that allow them', () => {
      const adult = { media: [media(1, { isAdult: true })] };
      const { results, query } = find(
        [
          { title: 'First', includeAdult: false },
          { title: 'Second', includeAdult: true },
        ],
        { data: { title0: adult, title1: adult } },
      );
      expect(query.match(/isAdult: false/g)).toHaveLength(1);
      expect(results).toEqual([[], [expect.objectContaining({ id: 1, isAdult: true })]]);
    });

    it('marks titles without a valid answer and drops malformed results', () => {
      const queries = ['A', 'B', 'C'].map((title) => ({ title, includeAdult: false }));
      const malformed = [null, 'text', media(0), media(2, { format: 'MUSIC' }), { id: 3 }];
      expect(
        find(queries, {
          data: { title0: null, title1: { media: 'bad' }, title2: { media: malformed } },
        }).results,
      ).toEqual([null, null, []]);
      expect(find(queries, { data: null }).results).toEqual([null, null, null]);
      expect(find(queries, null).results).toEqual([null, null, null]);
    });

    it('keeps a result with unknown runtime, genres and date', () => {
      const bare = media(4, { duration: null, genres: null, startDate: null, coverImage: null });
      expect(
        find([{ title: 'A', includeAdult: false }], { data: { title0: { media: [bare] } } })
          .results,
      ).toEqual([[expect.objectContaining({ id: 4, genres: [], year: undefined })]]);
    });
  });
});

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TmdbSettingsService } from './tmdb-settings.service';
import { TmdbSuggestionService } from './tmdb-suggestion.service';

describe('TmdbSuggestionService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: TmdbSettingsService,
          useValue: {
            getCredential: () => ({ type: 'read-token', value: 'read-token' }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('sends bearer auth and maps movie and TV results', () => {
    const service = TestBed.inject(TmdbSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let suggestions: unknown;

    service.search('breaking').subscribe((results) => {
      suggestions = results;
    });

    const request = http.expectOne(
      (req) => req.url === 'https://api.themoviedb.org/3/search/multi',
    );
    expect(request.request.headers.get('Authorization')).toBe('Bearer read-token');
    expect(request.request.params.get('api_key')).toBeNull();
    expect(request.request.params.get('query')).toBe('breaking');
    expect(request.request.params.get('include_adult')).toBe('false');

    request.flush({
      results: [
        {
          id: 1,
          media_type: 'movie',
          title: 'Breaking Movie',
          release_date: '2026-01-02',
          overview: 'Movie overview',
          poster_path: '/movie.jpg',
        },
        {
          id: 2,
          media_type: 'tv',
          name: 'Breaking Show',
          first_air_date: '2025-03-04',
        },
        {
          id: 3,
          media_type: 'person',
          name: 'Actor',
        },
      ],
    });

    expect(suggestions).toEqual([
      {
        id: 1,
        source: 'tmdb',
        title: 'Breaking Movie',
        type: 'movie',
        year: '2026',
        overview: 'Movie overview',
        posterUrl: 'https://image.tmdb.org/t/p/w342/movie.jpg',
        isAdult: false,
      },
      {
        id: 2,
        source: 'tmdb',
        title: 'Breaking Show',
        type: 'series',
        year: '2025',
        overview: undefined,
        posterUrl: undefined,
        isAdult: false,
      },
    ]);
  });

  it('uses the API key query param when no read token exists', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: TmdbSettingsService,
          useValue: {
            getCredential: () => ({ type: 'api-key', value: 'api-key-value' }),
          },
        },
      ],
    });

    const service = TestBed.inject(TmdbSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let results: unknown;

    service.search('breaking').subscribe((suggestions) => {
      results = suggestions;
    });

    const request = http.expectOne(
      (req) => req.url === 'https://api.themoviedb.org/3/search/multi',
    );
    expect(request.request.headers.get('Authorization')).toBeNull();
    expect(request.request.params.get('api_key')).toBe('api-key-value');
    request.flush({ results: [] });

    expect(results).toEqual([]);
    http.verify();
  });

  it('fetches TV details and maps season episode counts', () => {
    const service = TestBed.inject(TmdbSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let details: unknown;

    service.getSeriesDetails(1396).subscribe((result) => {
      details = result;
    });

    const request = http.expectOne((req) => req.url === 'https://api.themoviedb.org/3/tv/1396');
    expect(request.request.headers.get('Authorization')).toBe('Bearer read-token');
    expect(request.request.params.get('language')).toBe('en-US');
    expect(request.request.params.get('append_to_response')).toBe('season/1');

    request.flush({
      seasons: [
        {
          season_number: 0,
          episode_count: 5,
          air_date: '2009-02-17',
        },
        {
          season_number: 2,
          episode_count: 13,
          air_date: '2009-03-08',
        },
        {
          season_number: 1,
          episode_count: 7,
          air_date: '2008-01-20',
        },
        {
          season_number: 3,
          episode_count: 0,
          air_date: 'not-a-date',
        },
      ],
    });

    expect(details).toEqual({
      seasons: [
        {
          seasonNumber: 1,
          totalEpisodes: 7,
          firstEpisodeAirDate: '2008-01-20',
        },
        {
          seasonNumber: 2,
          totalEpisodes: 13,
          firstEpisodeAirDate: '2009-03-08',
        },
        {
          seasonNumber: 3,
          totalEpisodes: undefined,
          firstEpisodeAirDate: undefined,
        },
      ],
      genres: [],
    });
  });

  function fetchDetails(type: 'tv' | 'movie', response: Record<string, unknown>) {
    const service = TestBed.inject(TmdbSuggestionService);
    let details: unknown;
    (type === 'tv' ? service.getSeriesDetails(7) : service.getMovieDetails(7)).subscribe(
      (result) => (details = result),
    );
    const request = TestBed.inject(HttpTestingController).expectOne(
      (req) => req.url === `https://api.themoviedb.org/3/${type}/7`,
    );
    expect(request.request.headers.get('Authorization')).toBe('Bearer read-token');
    request.flush(response);
    return details;
  }

  it('fetches movie runtime and genres from the movie endpoint', () => {
    expect(
      fetchDetails('movie', {
        runtime: 121,
        genres: [
          { id: 12, name: 'Adventure' },
          { id: 878, name: 'Science Fiction' },
        ],
      }),
    ).toEqual({ seasons: [], runtimeMinutes: 121, genres: ['Adventure', 'Science Fiction'] });
  });

  it.each([undefined, null, 0, -5, 1.5, '121'])(
    'treats the movie runtime %j as unknown',
    (runtime) => {
      expect(fetchDetails('movie', { runtime })).toEqual({ seasons: [], genres: [] });
    },
  );

  it.each([undefined, null, 'Drama', { name: 'Drama' }])(
    'treats the malformed genre list %j as empty',
    (genres) => {
      expect(fetchDetails('movie', { runtime: 90, genres })).toEqual({
        seasons: [],
        runtimeMinutes: 90,
        genres: [],
      });
    },
  );

  it('skips malformed genres and keeps the valid ones', () => {
    expect(
      fetchDetails('tv', {
        genres: [null, 7, {}, { name: 5 }, { name: ' ' }, { name: 'Sci-Fi & Fantasy' }],
      }),
    ).toEqual({ seasons: [], genres: ['Sci-Fi & Fantasy'] });
  });

  it.each([
    ['the first positive typical runtime', [0, 47, 60], { runtime: 58 }, 47],
    ['the last episode when no typical runtime exists', [], { runtime: 58 }, 58],
    ['the last episode when typical runtimes are zero', [0], { runtime: 58 }, 58],
    ['the last episode when typical runtimes are malformed', 'x', { runtime: 58 }, 58],
    ['nothing when the last episode is unknown', [], null, undefined],
    ['nothing when the last episode runtime is zero', [], { runtime: 0 }, undefined],
    ['nothing when the last episode runtime is malformed', null, { runtime: '58' }, undefined],
  ])('uses %s for a series', (_, episode_run_time, last_episode_to_air, runtimeMinutes) => {
    expect(fetchDetails('tv', { episode_run_time, last_episode_to_air })).toEqual({
      seasons: [],
      runtimeMinutes,
      genres: [],
    });
  });

  it.each([
    ['the median of season 1, not a long finale', [], [50, 47, 129, 48, 51], 50],
    ['the lower middle value for an even count', [], [60, 40], 40],
    ['only known season 1 runtimes', [], [null, 0, '45', 45, 90, 44], 45],
    ['the typical runtime before season 1', [25], [40, 41, 42], 25],
    ['the last episode when season 1 has no runtimes', [], [null, 0], 63],
  ])('uses %s for a series', (_, episode_run_time, runtimes, runtimeMinutes) => {
    expect(
      fetchDetails('tv', {
        episode_run_time,
        last_episode_to_air: { runtime: 63 },
        'season/1': { episodes: runtimes.map((runtime) => ({ runtime })) },
      }),
    ).toMatchObject({ runtimeMinutes });
  });

  it.each([null, 'x', {}, { episodes: 'x' }, { episodes: [null, 'x'] }])(
    'ignores malformed season 1 data %j',
    (season) => {
      expect(
        fetchDetails('tv', { last_episode_to_air: { runtime: 63 }, 'season/1': season }),
      ).toMatchObject({ runtimeMinutes: 63 });
    },
  );

  it('returns no suggestions without credentials or searchable query', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: TmdbSettingsService,
          useValue: {
            getCredential: () => null,
          },
        },
      ],
    });

    const service = TestBed.inject(TmdbSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let results: unknown;

    service.search('breaking').subscribe((suggestions) => {
      results = suggestions;
    });
    service.search('b').subscribe();
    service.getSeriesDetails(1396).subscribe((details) => {
      expect(details).toBeNull();
    });
    service.getMovieDetails(11).subscribe((details) => {
      expect(details).toBeNull();
    });

    expect(results).toEqual([]);
    http.expectNone('https://api.themoviedb.org/3/search/multi');
    http.expectNone('https://api.themoviedb.org/3/tv/1396');
    http.expectNone('https://api.themoviedb.org/3/movie/11');
    http.verify();
  });

  it('propagates HTTP errors to callers', () => {
    const service = TestBed.inject(TmdbSuggestionService);
    const http = TestBed.inject(HttpTestingController);
    let errorStatus: number | undefined;

    service.search('breaking').subscribe({
      error: (error: { status?: number }) => {
        errorStatus = error.status;
      },
    });

    http
      .expectOne((req) => req.url === 'https://api.themoviedb.org/3/search/multi')
      .flush({ status_message: 'Invalid token' }, { status: 401, statusText: 'Unauthorized' });

    expect(errorStatus).toBe(401);
  });

  describe('findCandidates', () => {
    function find(
      query: { title: string; type: 'series' | 'movie'; includeAdult: boolean },
      response: object | null,
    ) {
      const outcome: { results?: unknown; error?: unknown } = {};
      TestBed.inject(TmdbSuggestionService)
        .findCandidates(query)
        .subscribe({
          next: (results) => (outcome.results = results),
          error: (error: unknown) => (outcome.error = error),
        });
      const request = TestBed.inject(HttpTestingController).expectOne((req) =>
        req.url.startsWith('https://api.themoviedb.org/3/search/'),
      );
      request.flush(response);
      return { ...outcome, request: request.request };
    }

    it('searches series and recognises Asian animation as anime', () => {
      const title = 'One "Piece" \\ & more';
      const { request, results } = find(
        { title, type: 'series', includeAdult: false },
        {
          results: [
            {
              id: 1,
              name: 'One Piece',
              original_name: 'ワンピース',
              first_air_date: '1999-10-20',
              poster_path: '/one.jpg',
              genre_ids: [16, 35],
              original_language: 'ja',
            },
            { id: 2, name: 'Live', genre_ids: [18], original_language: 'ja' },
            { id: 3, name: 'Cartoon', genre_ids: [16], original_language: 'en' },
          ],
        },
      );
      expect(request.url).toBe('https://api.themoviedb.org/3/search/tv');
      expect(request.params.get('query')).toBe(title);
      expect(request.params.get('include_adult')).toBe('false');
      expect(results).toEqual([
        {
          source: 'tmdb',
          id: 1,
          names: ['One Piece', 'ワンピース'],
          type: 'series',
          year: 1999,
          startDate: '1999-10-20',
          posterUrl: 'https://image.tmdb.org/t/p/w342/one.jpg',
          isAdult: false,
          isAnime: true,
        },
        expect.objectContaining({ id: 2, isAnime: false, year: undefined }),
        expect.objectContaining({ id: 3, isAnime: false }),
      ]);
    });

    it('searches movies by title and release date', () => {
      const { request, results } = find(
        { title: 'Heat', type: 'movie', includeAdult: false },
        { results: [{ id: 1, title: 'Heat', original_title: 'Heat', release_date: '1995-12-15' }] },
      );
      expect(request.url).toBe('https://api.themoviedb.org/3/search/movie');
      expect(results).toEqual([
        expect.objectContaining({ type: 'movie', year: 1995, names: ['Heat', 'Heat'] }),
      ]);
    });

    it.each([true, false])('handles adult results when they are included: %s', (includeAdult) => {
      const { request, results } = find(
        { title: 'Heat', type: 'movie', includeAdult },
        { results: [{ id: 1, title: 'Heat', adult: true }] },
      );
      expect(request.params.get('include_adult')).toBe(String(includeAdult));
      expect(results).toHaveLength(includeAdult ? 1 : 0);
    });

    it('drops malformed results and rejects a malformed response', () => {
      const query = { title: 'Heat', type: 'movie' as const, includeAdult: false };
      expect(
        find(query, { results: [null, 'text', { id: 1 }, { id: -1, title: 'Heat' }] }).results,
      ).toEqual([]);
      expect(find(query, {}).error).toBeInstanceOf(Error);
      expect(find(query, null).error).toBeInstanceOf(Error);
    });
  });
});

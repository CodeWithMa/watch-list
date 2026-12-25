import { ItemType } from '../models/item.model';
import { DetailCandidate } from '../models/suggestion.model';
import { matchByPoster, matchDetails, needsDetails, posterCandidates } from './detail-match';

let nextId = 1;

function anime(name: string, fields: Partial<DetailCandidate> = {}): DetailCandidate {
  return {
    source: 'anilist',
    id: nextId++,
    names: [name],
    type: 'series',
    isAdult: false,
    isAnime: true,
    genres: [],
    ...fields,
  };
}

function tmdb(name: string, fields: Partial<DetailCandidate> = {}): DetailCandidate {
  return {
    source: 'tmdb',
    id: nextId++,
    names: [name],
    type: 'series',
    isAdult: false,
    isAnime: false,
    ...fields,
  };
}

function saved(title: string, start?: string, type: ItemType = 'series') {
  return {
    title,
    type,
    progress: start
      ? { season: 1, episode: 1, seasons: [{ seasonNumber: 1, firstEpisodeAirDate: start }] }
      : undefined,
  };
}

describe('matchDetails', () => {
  it('reports when nothing was found', () => {
    expect(matchDetails(saved('Unknown'), [])).toEqual({ kind: 'none' });
  });

  it.each([
    ['one piece', 'One Piece'],
    ['  One   Piece ', 'One Piece'],
    ['Frieren: Beyond Journey’s End', "Frieren: Beyond Journey's End"],
    ['“Oshi no Ko”', '"Oshi No Ko"'],
  ])('treats %s as the same name as %s', (title, name) => {
    const candidate = anime(name);
    expect(matchDetails(saved(title), [anime('Other'), candidate])).toEqual({
      kind: 'match',
      candidate,
    });
  });

  it('matches a romaji title through any known name', () => {
    const candidate = anime('Attack on Titan', {
      names: ['Attack on Titan', 'Shingeki no Kyojin', '進撃の巨人'],
    });
    expect(matchDetails(saved('Shingeki no Kyojin'), [candidate])).toEqual({
      kind: 'match',
      candidate,
    });
  });

  it('asks when only the type or a part of the name fits', () => {
    const film = tmdb('Fargo', { type: 'movie' });
    const similar = tmdb('Fargo Rock City');
    expect(matchDetails(saved('Fargo'), [film, similar])).toEqual({
      kind: 'choose',
      candidates: [film, similar],
    });
  });

  it.each([
    [1999, 1999],
    [1999, 2000],
    [undefined, 1999],
    [1999, undefined],
  ])('prefers AniList (%s) over the same anime on TMDB (%s)', (anilistYear, tmdbYear) => {
    const candidate = anime('Monster', { year: anilistYear });
    const duplicate = tmdb('Monster', { year: tmdbYear, isAnime: true });
    expect(matchDetails(saved('Monster'), [candidate, duplicate])).toEqual({
      kind: 'match',
      candidate,
    });
  });

  it('keeps a TMDB anime from another year as a choice', () => {
    const original = anime('Fruits Basket', { year: 2001 });
    const remake = tmdb('Fruits Basket', { year: 2019, isAnime: true });
    expect(matchDetails(saved('Fruits Basket'), [original, remake])).toEqual({
      kind: 'choose',
      candidates: [original, remake],
    });
  });

  describe('One Piece as anime and live action', () => {
    const series = anime('One Piece', { year: 1999, startDate: '1999-10-20' });
    const duplicate = tmdb('One Piece', { year: 1999, startDate: '1999-10-20', isAnime: true });
    const liveAction = tmdb('ONE PIECE', { year: 2023, startDate: '2023-08-31' });
    const all = [series, duplicate, liveAction];

    it('asks without a saved start date', () => {
      expect(matchDetails(saved('One Piece'), all)).toEqual({
        kind: 'choose',
        candidates: [series, liveAction],
      });
    });

    it.each([
      ['1999-10-20', series],
      ['1999-10-23', series],
      ['2023-08-28', liveAction],
    ])('uses the saved start date %s', (start, candidate) => {
      expect(matchDetails(saved('One Piece', start), all)).toEqual({ kind: 'match', candidate });
    });

    it('asks when the start date is more than three days off', () => {
      expect(matchDetails(saved('One Piece', '1999-10-24'), all).kind).toBe('choose');
    });
  });

  it('asks when two results fit the saved start date', () => {
    const candidates = [
      tmdb('Ghosts', { startDate: '2021-10-07' }),
      tmdb('Ghosts', { startDate: '2021-10-08' }),
    ];
    expect(matchDetails(saved('Ghosts', '2021-10-07'), candidates)).toEqual({
      kind: 'choose',
      candidates,
    });
  });

  it('asks when the saved start year contradicts the only exact result', () => {
    const candidate = tmdb('Shogun', { year: 1980 });
    expect(matchDetails(saved('Shogun', '2024-02-27'), [candidate]).kind).toBe('choose');
    expect(matchDetails(saved('Shogun', '1981-01-01'), [candidate]).kind).toBe('match');
    expect(matchDetails(saved('Shogun', '2024-02-27'), [tmdb('Shogun')]).kind).toBe('match');
  });

  it('prefers the only result with the saved start date over an anime from a nearby year', () => {
    const other = anime('Same Name', { year: 2023, startDate: '2023-01-15' });
    const right = tmdb('Same Name', { year: 2024, startDate: '2024-09-01', isAnime: true });
    expect(matchDetails(saved('Same Name', '2024-09-01'), [other, right])).toEqual({
      kind: 'match',
      candidate: right,
    });
  });

  it('ignores the start date of a later season', () => {
    const candidate = tmdb('Stranger Things', { year: 2016 });
    const item = {
      title: 'Stranger Things',
      type: 'series' as const,
      progress: {
        season: 4,
        episode: 1,
        seasons: [{ seasonNumber: 4, firstEpisodeAirDate: '2022-05-27' }],
      },
    };
    expect(matchDetails(item, [candidate])).toEqual({ kind: 'match', candidate });
  });

  it('uses the stored provider id to settle results with the same name', () => {
    const [first, second] = [tmdb('Dune', { type: 'movie' }), tmdb('Dune', { type: 'movie' })];
    const details = { source: 'tmdb' as const, id: second.id, genres: [] };
    expect(matchDetails({ title: 'Dune', type: 'movie', details }, [first, second])).toEqual({
      kind: 'match',
      candidate: second,
    });
  });

  it('asks when the saved release year contradicts the only exact result', () => {
    const remake = anime('Metropolis', { type: 'movie', year: 2001 });
    const film = (year: number) => ({
      title: 'Metropolis',
      type: 'movie' as const,
      details: { source: 'tmdb' as const, id: 19, year, genres: [] },
    });
    expect(matchDetails(film(1927), [remake])).toEqual({ kind: 'choose', candidates: [remake] });
    expect(matchDetails(film(2002), [remake]).kind).toBe('match');
  });

  it('reads the start date from season 1', () => {
    const candidate = tmdb('Dark', { year: 2017 });
    const item = {
      title: 'Dark',
      type: 'series' as const,
      progress: {
        season: 1,
        episode: 1,
        seasons: [
          { seasonNumber: 3, firstEpisodeAirDate: '2020-06-27' },
          { seasonNumber: 1, firstEpisodeAirDate: '2017-12-01' },
        ],
      },
    };
    expect(matchDetails(item, [candidate])).toEqual({ kind: 'match', candidate });
  });

  it('asks for two films with the same name and lists them before other results', () => {
    const unrelated = anime('Dune Buggy', { type: 'movie' });
    const old = tmdb('Dune', { type: 'movie', year: 1984 });
    const other = tmdb('Dune: Part Two', { type: 'movie', year: 2024 });
    const recent = tmdb('Dune', { type: 'movie', year: 2021 });
    expect(
      matchDetails(saved('Dune', undefined, 'movie'), [unrelated, old, other, recent]),
    ).toEqual({ kind: 'choose', candidates: [old, recent, unrelated, other] });
  });

  it.each([
    ['two others per provider beside exact results', 'Monster', 2 + 2 * 2],
    ['eight results per provider without an exact one', 'Unknown', 2 * 8],
  ])('lists %s', (_, title, count) => {
    const similar = Array.from({ length: 10 }, (_, index) => `Similar ${index}`);
    const candidates = [
      ...similar.map((name) => anime(name)),
      ...similar.map((name) => tmdb(name)),
      ...(title === 'Monster' ? [anime('Monster'), tmdb('Monster')] : []),
    ];
    const match = matchDetails(saved(title), candidates);
    expect(match.kind === 'choose' && match.candidates.length).toBe(count);
  });
});

describe('matchByPoster', () => {
  const series = anime('Monster', { year: 2004 });
  const film = tmdb('Monster', { year: 2022 });
  const similar = tmdb('Monster Musume', { year: 2015 });
  const all = [series, film, similar];
  const marked = (candidate: DetailCandidate) => ({ ...candidate, samePoster: true });

  it('matches the only result of that name with the saved poster', () => {
    expect(matchByPoster(saved('Monster'), all, [film])).toMatchObject({
      kind: 'match',
      candidate: film,
    });
    expect(matchByPoster(saved('Monster'), all, [film, similar])).toMatchObject({
      kind: 'match',
      candidate: film,
    });
  });

  it('asks when two results of that name have the saved poster', () => {
    expect(matchByPoster(saved('Monster'), [similar, series, film], [series, film])).toEqual({
      kind: 'choose',
      candidates: [marked(series), marked(film), similar],
    });
  });

  it('prefers AniList when the same anime on TMDB also has the saved poster', () => {
    const duplicate = tmdb('Monster', { year: 2004, isAnime: true });
    expect(
      matchByPoster(saved('Monster'), [duplicate, series, film], [duplicate, series]),
    ).toMatchObject({ kind: 'match', candidate: series });
  });

  it('also compares the TMDB entry of an anime that the choice list leaves out', () => {
    const duplicate = tmdb('Monster', { year: 2004, isAnime: true });
    const found = [...all, duplicate];
    const match = matchDetails(saved('Monster'), found);
    const choices = match.kind === 'choose' ? match.candidates : [];
    expect(choices).toEqual(all);
    expect(posterCandidates(saved('Monster'), choices, found)).toEqual([...all, duplicate]);
    expect(matchByPoster(saved('Monster'), choices, [duplicate])).toMatchObject({
      kind: 'match',
      candidate: duplicate,
    });
  });

  it('asks when the result with the saved poster contradicts the saved start date', () => {
    expect(matchByPoster(saved('Monster', '2004-04-07'), all, [film])).toEqual({
      kind: 'choose',
      candidates: [marked(film), series, similar],
    });
    expect(matchByPoster(saved('Monster', '2021-12-30'), all, [film]).kind).toBe('match');
  });

  it('compares full start dates when the result with the saved poster has one', () => {
    const march = tmdb('Monster', { year: 2024, startDate: '2024-03-08' });
    const october = tmdb('Monster', { year: 2024, startDate: '2024-10-15' });
    const found = [march, october];
    expect(matchByPoster(saved('Monster', '2024-03-01'), found, [october])).toEqual({
      kind: 'choose',
      candidates: [marked(october), march],
    });
    expect(matchByPoster(saved('Monster', '2024-10-13'), found, [october]).kind).toBe('match');
    expect(matchByPoster(saved('Monster'), found, [october]).kind).toBe('match');
  });

  it('asks when the result with the saved poster contradicts the saved release year', () => {
    const item = (year: number) => ({
      ...saved('Monster'),
      details: { source: 'tmdb' as const, id: 0, year, genres: [] },
    });
    expect(matchByPoster(item(2004), all, [film]).kind).toBe('choose');
    expect(matchByPoster(item(2023), all, [film]).kind).toBe('match');
  });

  it.each([
    ['name', similar],
    ['type', tmdb('Monster', { type: 'movie' })],
  ])('puts a result with the saved poster but another %s first and asks', (_, other) => {
    expect(matchByPoster(saved('Monster'), [series, film, other], [other])).toEqual({
      kind: 'choose',
      candidates: [marked(other), series, film],
    });
  });

  it('keeps the choice as it was when no result has the saved poster', () => {
    expect(matchByPoster(saved('Monster'), all, [])).toEqual({ kind: 'choose', candidates: all });
  });
});

describe('needsDetails', () => {
  it.each([
    [undefined, true],
    [{ source: 'tmdb' as const, id: 1, genres: [] }, true],
    [{ source: 'tmdb' as const, id: 1, genres: ['Drama'] }, false],
    [{ source: 'tmdb' as const, id: 1, genres: [], runtimeMinutes: 24 }, false],
  ])('reads %o as %s', (details, expected) => {
    expect(needsDetails({ details })).toBe(expected);
  });
});

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable, of } from 'rxjs';
import { z } from 'zod';
import { ItemType } from '../models/item.model';
import { DetailCandidate, ProviderDetails, Suggestion } from '../models/suggestion.model';
import { ProviderSettingsService } from './provider-settings.service';
import { TmdbSettingsService } from './tmdb-settings.service';
import { isEpisodicType } from '../domain/item.constants';
import {
  GenresSchema,
  IsoDateSchema,
  listOfValid,
  optional,
  PositiveIntegerSchema,
  TextSchema,
} from '../domain/provider-schema';
import { SUGGESTION_PER_SOURCE_LIMIT } from '../domain/suggestion.constants';
import { getPosterUrl } from '../utils/tmdb-image.utils';

const ANIMATION_GENRE_ID = 16;
const ANIME_LANGUAGES = ['ja', 'zh', 'ko'];

const ResultSchema = z.object({
  id: PositiveIntegerSchema,
  media_type: optional(z.enum(['movie', 'tv'])),
  title: optional(TextSchema),
  original_title: optional(TextSchema),
  release_date: optional(IsoDateSchema),
  name: optional(TextSchema),
  original_name: optional(TextSchema),
  first_air_date: optional(IsoDateSchema),
  overview: optional(z.string()),
  poster_path: optional(z.string().transform((path) => getPosterUrl(path) ?? undefined)),
  adult: z.boolean().catch(false),
  original_language: optional(z.string()),
  genre_ids: z.array(z.unknown()).catch([]),
});
type Result = z.infer<typeof ResultSchema>;
type Endpoint = 'tv' | 'movie';

const ResultsSchema = listOfValid(ResultSchema);
const SearchResponseSchema = z.object({ results: ResultsSchema.nullish() });
const CandidatesResponseSchema = z.object({ results: ResultsSchema });

const EpisodeRuntimeSchema = z
  .object({ runtime: PositiveIntegerSchema })
  .transform(({ runtime }) => runtime);

const SeasonSchema = z
  .object({
    season_number: PositiveIntegerSchema,
    episode_count: optional(PositiveIntegerSchema),
    air_date: optional(IsoDateSchema),
  })
  .transform((season) => ({
    seasonNumber: season.season_number,
    totalEpisodes: season.episode_count,
    firstEpisodeAirDate: season.air_date,
  }));

const SeriesDetailsSchema = z
  .object({
    seasons: listOfValid(SeasonSchema).catch([]),
    episode_run_time: listOfValid(PositiveIntegerSchema).catch([]),
    'season/1': z.object({ episodes: listOfValid(EpisodeRuntimeSchema) }).catch({ episodes: [] }),
    last_episode_to_air: optional(EpisodeRuntimeSchema),
    genres: GenresSchema,
  })
  .transform((series) => ({
    seasons: series.seasons.sort((a, b) => a.seasonNumber - b.seasonNumber),
    runtimeMinutes:
      series.episode_run_time[0] ??
      lowerMedian(series['season/1'].episodes) ??
      series.last_episode_to_air,
    genres: series.genres,
  }));

const MovieDetailsSchema = z
  .object({ runtime: optional(PositiveIntegerSchema), genres: GenresSchema })
  .transform(({ runtime, genres }) => ({ seasons: [], runtimeMinutes: runtime, genres }));

@Injectable({
  providedIn: 'root',
})
export class TmdbSuggestionService {
  private readonly http = inject(HttpClient);
  private readonly settings = inject(TmdbSettingsService);
  private readonly providerSettings = inject(ProviderSettingsService);

  search(query: string): Observable<Suggestion[]> {
    return this.request(
      'search/multi',
      { query, include_adult: this.providerSettings.isAdultIncluded(), page: 1 },
      (response) =>
        (SearchResponseSchema.parse(response).results ?? [])
          .flatMap(toSuggestion)
          .slice(0, SUGGESTION_PER_SOURCE_LIMIT),
      [],
    );
  }

  findCandidates({
    title,
    type,
    includeAdult,
  }: {
    title: string;
    type: ItemType;
    includeAdult: boolean;
  }): Observable<DetailCandidate[]> {
    const endpoint = isEpisodicType(type) ? 'tv' : 'movie';
    return this.request(
      `search/${endpoint}`,
      { query: title.trim(), include_adult: includeAdult, page: 1 },
      (response) =>
        CandidatesResponseSchema.parse(response)
          .results.filter(({ adult }) => includeAdult || !adult)
          .flatMap((result) => toCandidate(result, endpoint)),
      [],
    );
  }

  getSeriesDetails(tmdbId: number): Observable<ProviderDetails | null> {
    return this.request(
      `tv/${tmdbId}`,
      { append_to_response: 'season/1' },
      (response) => SeriesDetailsSchema.safeParse(response).data ?? null,
      null,
    );
  }

  getMovieDetails(tmdbId: number): Observable<ProviderDetails | null> {
    return this.request(
      `movie/${tmdbId}`,
      {},
      (response) => MovieDetailsSchema.safeParse(response).data ?? null,
      null,
    );
  }

  private request<T>(
    path: string,
    params: Record<string, string | number | boolean>,
    parse: (response: unknown) => T,
    withoutCredential: T,
  ): Observable<T> {
    const credential = this.settings.getCredential();
    if (!credential) return of(withoutCredential);

    const { type, value } = credential;
    return this.http
      .get<unknown>(`https://api.themoviedb.org/3/${path}`, {
        headers: {
          accept: 'application/json',
          ...(type === 'read-token' && { Authorization: `Bearer ${value}` }),
        },
        params: { ...params, language: 'en-US', ...(type === 'api-key' && { api_key: value }) },
      })
      .pipe(map(parse));
  }
}

function readTitle(result: Result, endpoint: Endpoint) {
  return endpoint === 'tv'
    ? ({
        type: 'series',
        title: result.name,
        originalTitle: result.original_name,
        date: result.first_air_date,
      } as const)
    : ({
        type: 'movie',
        title: result.title,
        originalTitle: result.original_title,
        date: result.release_date,
      } as const);
}

function toSuggestion(result: Result): Suggestion[] {
  if (!result.media_type) return [];
  const { type, title, date } = readTitle(result, result.media_type);
  if (!title) return [];
  return [
    {
      id: result.id,
      source: 'tmdb',
      title,
      type,
      year: date?.slice(0, 4),
      overview: result.overview,
      posterUrl: result.poster_path,
      isAdult: result.adult,
    },
  ];
}

function toCandidate(result: Result, endpoint: Endpoint): DetailCandidate[] {
  const { type, title, originalTitle, date } = readTitle(result, endpoint);
  const names = [title, originalTitle].filter((name) => name !== undefined);
  if (!names.length) return [];
  return [
    {
      source: 'tmdb',
      id: result.id,
      names,
      type,
      year: date ? Number(date.slice(0, 4)) : undefined,
      startDate: date,
      posterUrl: result.poster_path,
      isAdult: result.adult,
      isAnime:
        result.genre_ids.includes(ANIMATION_GENRE_ID) &&
        ANIME_LANGUAGES.includes(result.original_language ?? ''),
    },
  ];
}

function lowerMedian(values: number[]) {
  return values.sort((a, b) => a - b).at(Math.floor((values.length - 1) / 2));
}

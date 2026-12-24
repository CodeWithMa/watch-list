import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable, of } from 'rxjs';
import { ItemType } from '../models/item.model';
import { DetailCandidate, ProviderDetails, Suggestion } from '../models/suggestion.model';
import { ProviderSettingsService } from './provider-settings.service';
import { TmdbSettingsService } from './tmdb-settings.service';
import { isEpisodicType } from '../domain/item.constants';
import { getPosterUrl } from '../utils/tmdb-image.utils';
import {
  SUGGESTION_MIN_QUERY_LENGTH,
  SUGGESTION_PER_SOURCE_LIMIT,
} from '../domain/suggestion.constants';
import { parseGenres, parsePositiveInteger } from '../utils/provider-details.utils';

interface TmdbSearchResponse {
  results?: unknown[];
}

interface TmdbSearchResult {
  id?: unknown;
  media_type?: unknown;
  title?: unknown;
  name?: unknown;
  release_date?: unknown;
  first_air_date?: unknown;
  overview?: unknown;
  poster_path?: unknown;
  popularity?: unknown;
  adult?: unknown;
  original_title?: unknown;
  original_name?: unknown;
  original_language?: unknown;
  genre_ids?: unknown;
}

const ANIMATION_GENRE_ID = 16;
const ANIME_LANGUAGES: unknown[] = ['ja', 'zh', 'ko'];

interface TmdbDetailsResponse {
  genres?: unknown;
}

interface TmdbTvDetailsResponse extends TmdbDetailsResponse {
  seasons?: unknown[];
  episode_run_time?: unknown;
  last_episode_to_air?: unknown;
  'season/1'?: { episodes?: unknown } | null;
}

interface TmdbMovieDetailsResponse extends TmdbDetailsResponse {
  runtime?: unknown;
}

interface TmdbTvSeason {
  season_number?: unknown;
  episode_count?: unknown;
  air_date?: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class TmdbSuggestionService {
  private readonly http = inject(HttpClient);
  private readonly settings = inject(TmdbSettingsService);
  private readonly providerSettings = inject(ProviderSettingsService);

  search(query: string): Observable<Suggestion[]> {
    const trimmedQuery = query.trim();
    const requestOptions = this.createRequestOptions();

    if (trimmedQuery.length < SUGGESTION_MIN_QUERY_LENGTH || !requestOptions) {
      return of([]);
    }

    let params = new HttpParams()
      .set('query', trimmedQuery)
      .set('include_adult', String(this.providerSettings.isAdultIncluded()))
      .set('language', 'en-US')
      .set('page', '1');

    if (requestOptions.apiKey) {
      params = params.set('api_key', requestOptions.apiKey);
    }

    return this.http
      .get<TmdbSearchResponse>('https://api.themoviedb.org/3/search/multi', {
        headers: requestOptions.headers,
        params,
      })
      .pipe(map((response) => this.mapResults(response.results ?? [])));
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
    const requestOptions = this.createRequestOptions();
    if (!requestOptions) return of([]);

    let params = new HttpParams()
      .set('query', title.trim())
      .set('include_adult', String(includeAdult))
      .set('language', 'en-US')
      .set('page', '1');
    if (requestOptions.apiKey) {
      params = params.set('api_key', requestOptions.apiKey);
    }

    const endpoint = isEpisodicType(type) ? 'tv' : 'movie';
    return this.http
      .get<TmdbSearchResponse | null>(`https://api.themoviedb.org/3/search/${endpoint}`, {
        headers: requestOptions.headers,
        params,
      })
      .pipe(
        map((response) => {
          if (!Array.isArray(response?.results)) {
            throw new Error('TMDB returned an invalid search response.');
          }
          return response.results
            .map((result) => this.mapCandidate(result, endpoint))
            .filter((candidate) => candidate !== null)
            .filter((candidate) => includeAdult || !candidate.isAdult);
        }),
      );
  }

  getSeriesDetails(tmdbId: number) {
    return this.requestDetails<TmdbTvDetailsResponse>('tv', tmdbId, (response) => ({
      seasons: this.mapSeasons(response.seasons ?? []),
      runtimeMinutes: this.extractEpisodeRuntime(response),
      genres: parseGenres(response.genres),
    }));
  }

  getMovieDetails(tmdbId: number) {
    return this.requestDetails<TmdbMovieDetailsResponse>('movie', tmdbId, (response) => ({
      seasons: [],
      runtimeMinutes: parsePositiveInteger(response.runtime),
      genres: parseGenres(response.genres),
    }));
  }

  private requestDetails<T>(
    endpoint: 'tv' | 'movie',
    tmdbId: number,
    mapDetails: (response: T) => ProviderDetails,
  ): Observable<ProviderDetails | null> {
    const requestOptions = this.createRequestOptions();

    if (!Number.isInteger(tmdbId) || tmdbId < 1 || !requestOptions) {
      return of(null);
    }

    let params = new HttpParams().set('language', 'en-US');
    if (requestOptions.apiKey) {
      params = params.set('api_key', requestOptions.apiKey);
    }
    if (endpoint === 'tv') {
      params = params.set('append_to_response', 'season/1');
    }

    return this.http
      .get<T>(`https://api.themoviedb.org/3/${endpoint}/${tmdbId}`, {
        headers: requestOptions.headers,
        params,
      })
      .pipe(map(mapDetails));
  }

  private createRequestOptions(): { headers: HttpHeaders; apiKey?: string } | null {
    const credential = this.settings.getCredential();

    if (!credential) {
      return null;
    }

    if (credential.type === 'read-token') {
      return {
        headers: new HttpHeaders({
          Authorization: `Bearer ${credential.value}`,
          accept: 'application/json',
        }),
      };
    }

    return {
      headers: new HttpHeaders({
        accept: 'application/json',
      }),
      apiKey: credential.value,
    };
  }

  private mapResults(results: unknown[]): Suggestion[] {
    return results
      .map((result) => this.mapResult(result))
      .filter((suggestion) => suggestion !== null)
      .slice(0, SUGGESTION_PER_SOURCE_LIMIT);
  }

  private mapResult(result: unknown): Suggestion | null {
    if (!result || typeof result !== 'object') {
      return null;
    }

    const candidate = result as TmdbSearchResult;
    const id = parsePositiveInteger(candidate.id);
    if (!id) {
      return null;
    }

    if (candidate.media_type === 'movie') {
      return this.createSuggestion(id, candidate, 'movie', candidate.title, candidate.release_date);
    }

    if (candidate.media_type === 'tv') {
      return this.createSuggestion(
        id,
        candidate,
        'series',
        candidate.name,
        candidate.first_air_date,
      );
    }

    return null;
  }

  private createSuggestion(
    id: number,
    result: TmdbSearchResult,
    type: Suggestion['type'],
    title: unknown,
    date: unknown,
  ): Suggestion | null {
    if (typeof title !== 'string' || !title.trim()) {
      return null;
    }

    return {
      id,
      source: 'tmdb',
      title: title.trim(),
      type,
      year: typeof date === 'string' && date.length >= 4 ? date.slice(0, 4) : undefined,
      overview: typeof result.overview === 'string' ? result.overview : undefined,
      posterUrl:
        getPosterUrl(typeof result.poster_path === 'string' ? result.poster_path : undefined) ??
        undefined,
      isAdult: result.adult === true,
    };
  }

  private mapCandidate(data: unknown, endpoint: 'tv' | 'movie'): DetailCandidate | null {
    if (!data || typeof data !== 'object') return null;

    const result = data as TmdbSearchResult;
    const [names, date] =
      endpoint === 'tv'
        ? [[result.name, result.original_name], result.first_air_date]
        : [[result.title, result.original_title], result.release_date];
    const id = parsePositiveInteger(result.id);
    const knownNames = names
      .filter((name) => typeof name === 'string')
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    if (!id || !knownNames.length) return null;

    const startDate =
      typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
    return {
      source: 'tmdb',
      id,
      names: knownNames,
      type: endpoint === 'tv' ? 'series' : 'movie',
      year: startDate ? Number(startDate.slice(0, 4)) : undefined,
      startDate,
      posterUrl:
        getPosterUrl(typeof result.poster_path === 'string' ? result.poster_path : undefined) ??
        undefined,
      isAdult: result.adult === true,
      isAnime:
        Array.isArray(result.genre_ids) &&
        result.genre_ids.includes(ANIMATION_GENRE_ID) &&
        ANIME_LANGUAGES.includes(result.original_language),
    };
  }

  private extractEpisodeRuntime(response: TmdbTvDetailsResponse) {
    const [typicalRuntime] = this.knownRuntimes(response.episode_run_time);
    const seasonRuntimes = this.knownRuntimes(response['season/1']?.episodes).sort((a, b) => a - b);
    const [lastRuntime] = this.knownRuntimes([response.last_episode_to_air]);
    return (
      typicalRuntime ??
      seasonRuntimes.at(Math.floor((seasonRuntimes.length - 1) / 2)) ??
      lastRuntime
    );
  }

  private knownRuntimes(values: unknown) {
    if (!Array.isArray(values)) return [];
    return values
      .map((value: unknown) =>
        parsePositiveInteger(
          value && typeof value === 'object' && 'runtime' in value ? value.runtime : value,
        ),
      )
      .filter((runtime) => runtime !== undefined);
  }

  private mapSeasons(seasons: unknown[]) {
    return seasons
      .map((season) => this.mapSeason(season))
      .filter((season) => season !== null)
      .sort((a, b) => a.seasonNumber - b.seasonNumber);
  }

  private mapSeason(season: unknown) {
    if (!season || typeof season !== 'object') {
      return null;
    }

    const candidate = season as TmdbTvSeason;
    if (
      typeof candidate.season_number !== 'number' ||
      candidate.season_number < 1 ||
      !Number.isInteger(candidate.season_number)
    ) {
      return null;
    }

    return {
      seasonNumber: candidate.season_number,
      totalEpisodes:
        typeof candidate.episode_count === 'number' && candidate.episode_count >= 1
          ? candidate.episode_count
          : undefined,
      firstEpisodeAirDate:
        typeof candidate.air_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(candidate.air_date)
          ? candidate.air_date
          : undefined,
    };
  }
}

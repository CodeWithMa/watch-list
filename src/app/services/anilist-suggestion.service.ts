import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable, of } from 'rxjs';
import { DetailCandidate, ProviderDetails, Suggestion } from '../models/suggestion.model';
import { ItemType } from '../models/item.model';
import { ProviderSettingsService } from './provider-settings.service';
import {
  SUGGESTION_MIN_QUERY_LENGTH,
  SUGGESTION_PER_SOURCE_LIMIT,
} from '../domain/suggestion.constants';
import { parseGenres, parsePositiveInteger } from '../utils/provider-details.utils';

interface AnilistSearchResponse {
  data?: {
    Page?: {
      media?: unknown[];
    };
  };
}

interface AnilistDetailsResponse {
  data?: {
    Media?: unknown;
  };
}

interface AnilistCandidatesResponse {
  data?: Record<string, { media?: unknown } | null | undefined> | null;
}

interface AnilistMedia {
  id?: unknown;
  title?: unknown;
  format?: unknown;
  episodes?: unknown;
  duration?: unknown;
  genres?: unknown;
  startDate?: unknown;
  coverImage?: unknown;
  description?: unknown;
  isAdult?: unknown;
}

interface AnilistTitle {
  romaji?: unknown;
  english?: unknown;
  native?: unknown;
}

interface AnilistCoverImage {
  extraLarge?: unknown;
  large?: unknown;
}

interface AnilistFuzzyDate {
  year?: unknown;
  month?: unknown;
  day?: unknown;
}

const ANILIST_FORMAT_MAP: Record<string, ItemType> = {
  TV: 'series',
  TV_SHORT: 'series',
  MOVIE: 'movie',
  OVA: 'ova',
  ONA: 'ona',
};

const ANILIST_URL = 'https://graphql.anilist.co';

const ANILIST_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
};

const searchQuery = (adultFilter: string) => `
query ($search: String) {
  Page(page: 1, perPage: ${SUGGESTION_PER_SOURCE_LIMIT}) {
    media(search: $search, type: ANIME, ${adultFilter}sort: POPULARITY_DESC) {
      id
      title { romaji english native }
      isAdult
      format
      episodes
      startDate { year month day }
      coverImage { extraLarge large }
      description
    }
  }
}
`;

const ANILIST_SEARCH_QUERY_SFW = searchQuery('isAdult: false, ');
const ANILIST_SEARCH_QUERY_ALL = searchQuery('');

const ANILIST_DETAILS_QUERY = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id
    format
    episodes
    duration
    genres
    startDate { year month day }
  }
}
`;

const candidatesQuery = (queries: { includeAdult: boolean }[]) => `
query (${queries.map((_, index) => `$search${index}: String`).join(', ')}) {
${queries
  .map(
    (
      { includeAdult },
      index,
    ) => `  title${index}: Page(page: 1, perPage: ${SUGGESTION_PER_SOURCE_LIMIT}) {
    media(search: $search${index}, type: ANIME, ${includeAdult ? '' : 'isAdult: false, '}sort: SEARCH_MATCH) {
      ...candidate
    }
  }`,
  )
  .join('\n')}
}
fragment candidate on Media {
  id
  title { romaji english native }
  isAdult
  format
  duration
  genres
  startDate { year month day }
  coverImage { large }
}
`;

@Injectable({
  providedIn: 'root',
})
export class AnilistSuggestionService {
  private readonly http = inject(HttpClient);
  private readonly providerSettings = inject(ProviderSettingsService);

  search(query: string): Observable<Suggestion[]> {
    const trimmedQuery = query.trim();
    if (trimmedQuery.length < SUGGESTION_MIN_QUERY_LENGTH) {
      return of([]);
    }

    const gqlQuery = this.providerSettings.isAdultIncluded()
      ? ANILIST_SEARCH_QUERY_ALL
      : ANILIST_SEARCH_QUERY_SFW;

    return this.http
      .post<AnilistSearchResponse>(
        ANILIST_URL,
        { query: gqlQuery, variables: { search: trimmedQuery } },
        { headers: ANILIST_HEADERS },
      )
      .pipe(map((response) => this.mapResults(response.data?.Page?.media ?? [])));
  }

  getAnimeDetails(anilistId: number): Observable<ProviderDetails | null> {
    if (!Number.isInteger(anilistId) || anilistId < 1) {
      return of(null);
    }

    return this.http
      .post<AnilistDetailsResponse>(
        ANILIST_URL,
        { query: ANILIST_DETAILS_QUERY, variables: { id: anilistId } },
        { headers: ANILIST_HEADERS },
      )
      .pipe(map((response) => this.mapDetails(response.data?.Media)));
  }

  findCandidates(
    queries: { title: string; includeAdult: boolean }[],
  ): Observable<(DetailCandidate[] | null)[]> {
    return this.http
      .post<AnilistCandidatesResponse | null>(
        ANILIST_URL,
        {
          query: candidatesQuery(queries),
          variables: Object.fromEntries(
            queries.map(({ title }, index) => [`search${index}`, title.trim()]),
          ),
        },
        { headers: ANILIST_HEADERS },
      )
      .pipe(
        map((response) =>
          queries.map(({ includeAdult }, index) => {
            const media = response?.data?.[`title${index}`]?.media;
            if (!Array.isArray(media)) return null;
            return media
              .map((entry: unknown) => this.mapCandidate(entry))
              .filter((candidate) => candidate !== null)
              .filter((candidate) => includeAdult || !candidate.isAdult);
          }),
        ),
      );
  }

  private mapCandidate(data: unknown): DetailCandidate | null {
    if (!data || typeof data !== 'object') return null;

    const media = data as AnilistMedia;
    const id = parsePositiveInteger(media.id);
    const type = this.mapType(media.format);
    const names = this.extractTitles(media.title);
    if (!id || !type || !names.length) return null;

    const year = this.extractYear(media.startDate);
    return {
      source: 'anilist',
      id,
      names,
      type,
      year: year ? Number(year) : undefined,
      startDate: this.extractDate(media.startDate),
      posterUrl: this.extractImageUrl(media.coverImage),
      isAdult: media.isAdult === true,
      isAnime: true,
      runtimeMinutes: parsePositiveInteger(media.duration),
      genres: parseGenres(media.genres),
    };
  }

  private mapResults(results: unknown[]): Suggestion[] {
    return results
      .map((result) => this.mapResult(result))
      .filter((s) => s !== null)
      .slice(0, SUGGESTION_PER_SOURCE_LIMIT);
  }

  private mapResult(result: unknown): Suggestion | null {
    if (!result || typeof result !== 'object') {
      return null;
    }

    const candidate = result as AnilistMedia;
    const id = parsePositiveInteger(candidate.id);
    if (!id) {
      return null;
    }

    const type = this.mapType(candidate.format);
    if (!type) {
      return null;
    }

    const title = this.resolveTitle(candidate.title);
    if (!title) {
      return null;
    }

    return {
      id,
      source: 'anilist',
      title,
      type,
      year: this.extractYear(candidate.startDate),
      overview: this.extractOverview(candidate.description),
      posterUrl: this.extractImageUrl(candidate.coverImage),
      isAdult: candidate.isAdult === true,
    };
  }

  private mapDetails(data: unknown): ProviderDetails | null {
    if (!data || typeof data !== 'object') {
      return null;
    }

    const candidate = data as AnilistMedia;
    const season = this.buildSeason(candidate);
    return {
      seasons: season ? [season] : [],
      runtimeMinutes: parsePositiveInteger(candidate.duration),
      genres: parseGenres(candidate.genres),
    };
  }

  private buildSeason(candidate: AnilistMedia) {
    const totalEpisodes =
      typeof candidate.episodes === 'number' && candidate.episodes >= 1
        ? candidate.episodes
        : undefined;

    const firstEpisodeAirDate = this.extractDate(candidate.startDate);

    if (totalEpisodes === undefined && !firstEpisodeAirDate) {
      return null;
    }

    return {
      seasonNumber: 1,
      totalEpisodes,
      firstEpisodeAirDate,
    };
  }

  private mapType(rawFormat: unknown): ItemType | null {
    if (typeof rawFormat !== 'string') {
      return null;
    }
    return ANILIST_FORMAT_MAP[rawFormat] ?? null;
  }

  private resolveTitle(title: unknown): string | null {
    return this.extractTitles(title)[0] ?? null;
  }

  private extractTitles(title: unknown): string[] {
    if (!title || typeof title !== 'object') {
      return [];
    }
    const candidate = title as AnilistTitle;
    return this.providerSettings
      .getTitlePreference()
      .map((lang) => candidate[lang])
      .filter((value) => typeof value === 'string')
      .map((value) => value.trim())
      .filter((value) => value.length > 0);
  }

  private extractYear(startDate: unknown): string | undefined {
    if (!startDate || typeof startDate !== 'object') {
      return undefined;
    }
    const candidate = startDate as AnilistFuzzyDate;
    if (typeof candidate.year === 'number' && candidate.year >= 1000) {
      return String(candidate.year);
    }
    const date = this.extractDate(startDate);
    return date ? date.slice(0, 4) : undefined;
  }

  private extractDate(startDate: unknown): string | undefined {
    if (!startDate || typeof startDate !== 'object') {
      return undefined;
    }
    const candidate = startDate as AnilistFuzzyDate;
    if (
      typeof candidate.year !== 'number' ||
      typeof candidate.month !== 'number' ||
      typeof candidate.day !== 'number'
    ) {
      return undefined;
    }
    if (
      !Number.isInteger(candidate.year) ||
      !Number.isInteger(candidate.month) ||
      !Number.isInteger(candidate.day)
    ) {
      return undefined;
    }
    if (candidate.month < 1 || candidate.month > 12 || candidate.day < 1 || candidate.day > 31) {
      return undefined;
    }
    const month = String(candidate.month).padStart(2, '0');
    const day = String(candidate.day).padStart(2, '0');
    return `${candidate.year}-${month}-${day}`;
  }

  private extractImageUrl(coverImage: unknown): string | undefined {
    if (!coverImage || typeof coverImage !== 'object') {
      return undefined;
    }
    const candidate = coverImage as AnilistCoverImage;
    if (typeof candidate.extraLarge === 'string' && candidate.extraLarge.trim()) {
      return candidate.extraLarge.trim();
    }
    if (typeof candidate.large === 'string' && candidate.large.trim()) {
      return candidate.large.trim();
    }
    return undefined;
  }

  private extractOverview(description: unknown): string | undefined {
    if (typeof description !== 'string' || !description.trim()) {
      return undefined;
    }
    const stripped = this.stripHtml(description).trim();
    return stripped ? stripped : undefined;
  }

  private stripHtml(html: string): string {
    return html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

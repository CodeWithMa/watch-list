import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { z } from 'zod';
import { DetailCandidate, ProviderDetails, Suggestion } from '../models/suggestion.model';
import { ProviderSettingsService } from './provider-settings.service';
import {
  firstSeason,
  GenresSchema,
  itemTypeSchema,
  listOfValid,
  optional,
  PositiveIntegerSchema,
  TextSchema,
} from '../domain/provider-schema';
import { SUGGESTION_PER_SOURCE_LIMIT } from '../domain/suggestion.constants';

const StartDateSchema = z
  .object({
    year: z.number().int().min(1000),
    month: optional(z.number().int().min(1).max(12)),
    day: optional(z.number().int().min(1).max(31)),
  })
  .transform(({ year, month, day }) => ({
    year,
    date:
      month && day
        ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
        : undefined,
  }));

const DetailsSchema = z.object({
  episodes: optional(PositiveIntegerSchema),
  duration: optional(PositiveIntegerSchema),
  genres: GenresSchema,
  startDate: optional(StartDateSchema),
});

const MediaSchema = DetailsSchema.extend({
  id: PositiveIntegerSchema,
  title: z.object({
    romaji: optional(TextSchema),
    english: optional(TextSchema),
    native: optional(TextSchema),
  }),
  format: itemTypeSchema({
    TV: 'series',
    TV_SHORT: 'series',
    MOVIE: 'movie',
    OVA: 'ova',
    ONA: 'ona',
  }),
  coverImage: optional(
    z
      .object({ extraLarge: optional(TextSchema), large: optional(TextSchema) })
      .transform(({ extraLarge, large }) => extraLarge ?? large),
  ),
  description: optional(z.string().transform(stripHtml)),
  isAdult: z.boolean().catch(false),
});
type Media = z.infer<typeof MediaSchema>;

const MediaListSchema = listOfValid(MediaSchema);
const SearchResponseSchema = z.object({
  data: z.object({ Page: z.object({ media: MediaListSchema.nullish() }).nullish() }).nullish(),
});
const DetailsResponseSchema = z.object({ data: z.object({ Media: DetailsSchema }) });
const CandidatesResponseSchema = z
  .object({ data: z.record(z.string(), optional(z.object({ media: MediaListSchema }))) })
  .catch({ data: {} });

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
    return this.request(
      this.providerSettings.isAdultIncluded() ? ANILIST_SEARCH_QUERY_ALL : ANILIST_SEARCH_QUERY_SFW,
      { search: query },
    ).pipe(
      map((response) =>
        (SearchResponseSchema.parse(response).data?.Page?.media ?? [])
          .flatMap((media) => this.toSuggestion(media))
          .slice(0, SUGGESTION_PER_SOURCE_LIMIT),
      ),
    );
  }

  getAnimeDetails(anilistId: number): Observable<ProviderDetails | null> {
    return this.request(ANILIST_DETAILS_QUERY, { id: anilistId }).pipe(
      map((response) => {
        const parsed = DetailsResponseSchema.safeParse(response);
        if (!parsed.success) return null;
        const { episodes, duration, genres, startDate } = parsed.data.data.Media;
        return {
          seasons: firstSeason({ totalEpisodes: episodes, firstEpisodeAirDate: startDate?.date }),
          runtimeMinutes: duration,
          genres,
        };
      }),
    );
  }

  findCandidates(
    queries: { title: string; includeAdult: boolean }[],
  ): Observable<(DetailCandidate[] | null)[]> {
    const variables = Object.fromEntries(
      queries.map(({ title }, index) => [`search${index}`, title.trim()]),
    );
    return this.request(candidatesQuery(queries), variables).pipe(
      map((response) => {
        const { data } = CandidatesResponseSchema.parse(response);
        return queries.map(
          ({ includeAdult }, index) =>
            data[`title${index}`]?.media
              .filter(({ isAdult }) => includeAdult || !isAdult)
              .flatMap((media) => this.toCandidate(media)) ?? null,
        );
      }),
    );
  }

  private request(query: string, variables: Record<string, string | number>) {
    return this.http.post<unknown>(ANILIST_URL, { query, variables }, { headers: ANILIST_HEADERS });
  }

  private toSuggestion(media: Media): Suggestion[] {
    const [title] = this.providerSettings.preferredTitles(media.title);
    if (!title) return [];
    return [
      {
        id: media.id,
        source: 'anilist',
        title,
        type: media.format,
        year: media.startDate && String(media.startDate.year),
        overview: media.description,
        posterUrl: media.coverImage,
        isAdult: media.isAdult,
      },
    ];
  }

  private toCandidate(media: Media): DetailCandidate[] {
    const names = this.providerSettings.preferredTitles(media.title);
    if (!names.length) return [];
    return [
      {
        source: 'anilist',
        id: media.id,
        names,
        type: media.format,
        year: media.startDate?.year,
        startDate: media.startDate?.date,
        posterUrl: media.coverImage,
        isAdult: media.isAdult,
        isAnime: true,
        runtimeMinutes: media.duration,
        genres: media.genres,
      },
    ];
  }
}

function stripHtml(html: string) {
  return (
    html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim() || undefined
  );
}

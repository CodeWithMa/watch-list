import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { z } from 'zod';
import { ProviderDetails, Suggestion } from '../models/suggestion.model';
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

const JIKAN_URL = 'https://api.jikan.moe/v4/anime';

const DetailsSchema = z.object({
  episodes: optional(PositiveIntegerSchema),
  duration: optional(z.string().transform(toMinutes).pipe(PositiveIntegerSchema)),
  genres: GenresSchema,
  aired: optional(
    z
      .object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}/) })
      .transform(({ from }) => from.slice(0, 10)),
  ),
});

const AnimeSchema = DetailsSchema.extend({
  mal_id: PositiveIntegerSchema,
  title: optional(TextSchema),
  title_english: optional(TextSchema),
  title_japanese: optional(TextSchema),
  type: itemTypeSchema({ TV: 'series', Movie: 'movie', OVA: 'ova', ONA: 'ona' }),
  images: optional(
    z
      .object({
        jpg: z.object({ large_image_url: optional(TextSchema), image_url: optional(TextSchema) }),
      })
      .transform(({ jpg }) => jpg.large_image_url ?? jpg.image_url),
  ),
  synopsis: optional(z.string()),
  rating: optional(TextSchema),
});

const SearchResponseSchema = z.object({ data: listOfValid(AnimeSchema).nullish() });
const DetailsResponseSchema = z.object({ data: DetailsSchema });

@Injectable({
  providedIn: 'root',
})
export class JikanSuggestionService {
  private readonly http = inject(HttpClient);
  private readonly providerSettings = inject(ProviderSettingsService);

  search(query: string): Observable<Suggestion[]> {
    const params = {
      q: query,
      limit: SUGGESTION_PER_SOURCE_LIMIT,
      sfw: !this.providerSettings.isAdultIncluded(),
      order_by: 'popularity',
      sort: 'asc',
    };
    return this.http
      .get<unknown>(JIKAN_URL, { params })
      .pipe(
        map((response) =>
          (SearchResponseSchema.parse(response).data ?? [])
            .flatMap((anime) => this.toSuggestion(anime))
            .slice(0, SUGGESTION_PER_SOURCE_LIMIT),
        ),
      );
  }

  getAnimeDetails(malId: number): Observable<ProviderDetails | null> {
    return this.http.get<unknown>(`${JIKAN_URL}/${malId}`).pipe(
      map((response) => {
        const parsed = DetailsResponseSchema.safeParse(response);
        if (!parsed.success) return null;
        const { episodes, duration, genres, aired } = parsed.data.data;
        return {
          seasons: firstSeason({ totalEpisodes: episodes, firstEpisodeAirDate: aired }),
          runtimeMinutes: duration,
          genres,
        };
      }),
    );
  }

  private toSuggestion(anime: z.infer<typeof AnimeSchema>): Suggestion[] {
    const [title] = this.providerSettings.preferredTitles({
      romaji: anime.title,
      english: anime.title_english,
      native: anime.title_japanese,
    });
    if (!title) return [];
    return [
      {
        id: anime.mal_id,
        source: 'jikan',
        title,
        type: anime.type,
        year: anime.aired?.slice(0, 4),
        overview: anime.synopsis,
        posterUrl: anime.images,
        isAdult: anime.rating?.startsWith('Rx') ?? false,
      },
    ];
  }
}

function toMinutes(duration: string) {
  const [, hours = 0, minutes = 0] =
    /^(?:(\d+) hr\b)?\s*(?:(\d+) min\b)?/.exec(duration.trim()) ?? [];
  return Number(hours) * 60 + Number(minutes);
}

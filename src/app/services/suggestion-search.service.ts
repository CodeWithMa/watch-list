import { Injectable, computed, inject } from '@angular/core';
import { catchError, Observable, of } from 'rxjs';
import { ProviderDetails, Suggestion } from '../models/suggestion.model';
import { AnilistSuggestionService } from './anilist-suggestion.service';
import { JikanSuggestionService } from './jikan-suggestion.service';
import { ProviderSettingsService } from './provider-settings.service';
import { TmdbSuggestionService } from './tmdb-suggestion.service';
import { isEpisodicType } from '../domain/item.constants';
import { SUGGESTION_MIN_QUERY_LENGTH } from '../domain/suggestion.constants';
import { createSearchStream } from '../utils/search-stream.utils';

@Injectable({
  providedIn: 'root',
})
export class SuggestionSearchService {
  private readonly tmdb = inject(TmdbSuggestionService);
  private readonly jikan = inject(JikanSuggestionService);
  private readonly anilist = inject(AnilistSuggestionService);
  private readonly providers = inject(ProviderSettingsService);

  createSession(errorMessage: string) {
    return createSearchStream(
      (query, source) => this.search(query, source),
      computed(() => this.providers.getEnabledSources()),
      errorMessage,
    );
  }

  search(query: string, source = this.providers.getEnabledSources()[0]): Observable<Suggestion[]> {
    const trimmed = query.trim();
    if (trimmed.length < SUGGESTION_MIN_QUERY_LENGTH) {
      return of([]);
    }

    if (!source || !this.providers.isEnabled(source)) {
      return of([]);
    }

    const provider = { tmdb: this.tmdb, jikan: this.jikan, anilist: this.anilist }[source];
    return provider.search(trimmed);
  }

  getDetails(ref: Pick<Suggestion, 'source' | 'id' | 'type'>): Observable<ProviderDetails | null> {
    if (!Number.isInteger(ref.id) || ref.id < 1) {
      return of(null);
    }

    if (!this.providers.isEnabled(ref.source)) {
      return of(null);
    }

    let details$: Observable<ProviderDetails | null>;
    switch (ref.source) {
      case 'jikan':
        details$ = this.jikan.getAnimeDetails(ref.id);
        break;
      case 'anilist':
        details$ = this.anilist.getAnimeDetails(ref.id);
        break;
      case 'tmdb':
        details$ = isEpisodicType(ref.type)
          ? this.tmdb.getSeriesDetails(ref.id)
          : this.tmdb.getMovieDetails(ref.id);
        break;
      default:
        return of(null);
    }

    return details$.pipe(catchError(() => of(null)));
  }
}

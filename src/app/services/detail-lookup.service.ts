import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Observable,
  Subscription,
  catchError,
  concatMap,
  defer,
  firstValueFrom,
  forkJoin,
  from,
  map,
  merge,
  of,
  switchMap,
  throwError,
} from 'rxjs';
import { ItemDetails, ReadonlyItem } from '../models/item.model';
import { DetailCandidate, ProviderDetails } from '../models/suggestion.model';
import {
  DetailChoice,
  lookupKey,
  matchByPoster,
  matchDetails,
  needsDetails,
  posterCandidates,
} from '../domain/detail-match';
import { AnilistSuggestionService } from './anilist-suggestion.service';
import { PosterComparisonService } from './poster-comparison.service';
import { ProviderSettingsService } from './provider-settings.service';
import { RequestLane } from './request-lane';
import { SuggestionSearchService } from './suggestion-search.service';
import { TmdbSettingsService } from './tmdb-settings.service';
import { TmdbSuggestionService } from './tmdb-suggestion.service';
import { WatchListService } from './watch-list.service';

const ANILIST_BATCH_SIZE = 5;
const ANILIST_TITLE_GAP_MS = 2100;
const TMDB_MAX_CONCURRENT = 4;

type Outcome =
  | { kind: 'choose'; candidates: DetailChoice[]; saving?: boolean; error?: string }
  | { kind: 'none' }
  | { kind: 'failed' }
  | { kind: 'skipped' };

interface LookupResult {
  item: ReadonlyItem;
  result: Outcome | { kind: 'found'; details: ItemDetails };
}

@Injectable({
  providedIn: 'root',
})
export class DetailLookupService {
  private readonly watchList = inject(WatchListService);
  private readonly providers = inject(ProviderSettingsService);
  private readonly tmdbSettings = inject(TmdbSettingsService);
  private readonly anilist = inject(AnilistSuggestionService);
  private readonly tmdb = inject(TmdbSuggestionService);
  private readonly suggestions = inject(SuggestionSearchService);
  private readonly posters = inject(PosterComparisonService);

  private readonly lanes: Record<DetailCandidate['source'], RequestLane> = {
    anilist: new RequestLane(1, ANILIST_TITLE_GAP_MS),
    tmdb: new RequestLane(TMDB_MAX_CONCURRENT),
  };
  private readonly outcomes = signal<ReadonlyMap<string, Outcome>>(new Map());
  private readonly currentPhase = signal<'idle' | 'running' | 'stopped' | 'finished'>('idle');
  private readonly currentProgress = signal({ done: 0, total: 0 });
  private readonly filledCount = signal(0);
  private readonly storageError = signal<string | null>(null);
  private run: Subscription | undefined;

  readonly phase = this.currentPhase.asReadonly();
  readonly progress = this.currentProgress.asReadonly();
  readonly filled = this.filledCount.asReadonly();
  readonly error = this.storageError.asReadonly();

  readonly missing = computed(() => this.watchList.items().filter(needsDetails));
  readonly unsupported = computed(() => this.missing().filter((item) => !this.canLookUp(item)));
  readonly choices = computed(() => {
    const items = new Map(this.missing().map((item) => [lookupKey(item), item]));
    return [...this.outcomes()].flatMap(([key, outcome]) => {
      const item = items.get(key);
      return item && outcome.kind === 'choose' ? [{ ...outcome, key, item }] : [];
    });
  });
  readonly withoutResult = computed(() => this.missingWith('none'));
  readonly failed = computed(() => this.missingWith('failed'));

  private readonly unresolved = computed(() =>
    this.missing().filter((item) => {
      const kind = this.outcomeOf(item)?.kind;
      return kind !== 'choose' && kind !== 'skipped' && this.canLookUp(item);
    }),
  );
  private readonly unfinished = computed(() =>
    this.unresolved().filter((item) => this.outcomeOf(item)?.kind !== 'none'),
  );
  readonly canStart = computed(() => this.unresolved().length > 0);
  readonly canContinue = computed(
    () => this.currentPhase() === 'stopped' && this.unfinished().length > 0,
  );
  readonly rateLimited = computed(
    () =>
      (this.currentPhase() === 'running' || this.choices().some(({ saving }) => saving)) &&
      Object.values(this.lanes).some((lane) => lane.rateLimited()),
  );

  start() {
    if (this.currentPhase() === 'running' || !this.canStart()) return;
    const continuing = this.canContinue();
    const queue = continuing ? this.unfinished() : this.unresolved();
    if (!continuing) this.filledCount.set(0);
    this.outcomes.update((outcomes) => {
      const queued = new Set(queue.map(lookupKey));
      return new Map([...outcomes].filter(([key]) => !queued.has(key)));
    });
    this.storageError.set(null);
    this.currentProgress.set({ done: 0, total: queue.length });
    this.currentPhase.set('running');

    const batches = Array.from({ length: Math.ceil(queue.length / ANILIST_BATCH_SIZE) }, (_, i) =>
      queue.slice(i * ANILIST_BATCH_SIZE, (i + 1) * ANILIST_BATCH_SIZE),
    );
    this.run = merge(...batches.map((batch) => this.search(batch)))
      .pipe(concatMap((results) => from(this.save(results)).pipe(map(() => results.length))))
      .subscribe({
        next: (count) =>
          this.currentProgress.update(({ done, total }) => ({ done: done + count, total })),
        error: (error: unknown) => {
          this.storageError.set(describeError(error));
          this.currentPhase.set('stopped');
        },
        complete: () => this.currentPhase.set('finished'),
      });
  }

  stop() {
    if (this.currentPhase() !== 'running') return;
    this.run?.unsubscribe();
    this.currentPhase.set('stopped');
  }

  async choose(item: ReadonlyItem, candidate: DetailCandidate) {
    const choice = this.outcomeOf(item);
    if (choice?.kind !== 'choose' || choice.saving) return;
    const { candidates } = choice;
    this.record(item, { kind: 'choose', candidates, saving: true });
    try {
      const details = await firstValueFrom(this.loadDetails(candidate));
      if (needsDetails({ details })) {
        throw new Error(
          'This result has no runtime or genres. Choose another one or skip the title.',
        );
      }
      await this.save([{ item, result: { kind: 'found', details } }]);
      if (this.outcomeOf(item)?.kind === 'choose')
        this.record(item, { kind: 'choose', candidates });
    } catch (error) {
      this.record(item, { kind: 'choose', candidates, error: describeError(error) });
    }
  }

  skip(item: ReadonlyItem) {
    this.record(item, { kind: 'skipped' });
  }

  private search(batch: ReadonlyItem[]): Observable<LookupResult[]> {
    const queries = batch.map((item) => this.toQuery(item));
    const anime$: Observable<(DetailCandidate[] | null)[]> = this.isUsable('anilist')
      ? this.send('anilist', () => this.anilist.findCandidates(queries), queries.length).pipe(
          catchError(() => of(batch.map(() => null))),
        )
      : of(batch.map(() => []));
    return anime$.pipe(
      switchMap((anime) => forkJoin(batch.map((item, index) => this.resolve(item, anime[index])))),
    );
  }

  private resolve(item: ReadonlyItem, anime: DetailCandidate[] | null): Observable<LookupResult> {
    if (!anime) return of({ item, result: { kind: 'failed' } });
    const others$ =
      this.isOnTmdb(item) && this.isUsable('tmdb')
        ? this.send('tmdb', () => this.tmdb.findCandidates(this.toQuery(item)))
        : of([]);
    return others$.pipe(
      switchMap((others) => {
        const candidates = [...anime, ...others];
        const match = matchDetails(item, candidates);
        return match.kind === 'choose' && item.posterId
          ? this.posters
              .findSamePoster(item.posterId, posterCandidates(item, match.candidates, candidates))
              .pipe(map((samePoster) => matchByPoster(item, match.candidates, samePoster)))
          : of(match);
      }),
      switchMap((match): Observable<LookupResult['result']> =>
        match.kind === 'match'
          ? this.loadDetails(match.candidate).pipe(
              map((details) => {
                if (!needsDetails({ details })) return { kind: 'found' as const, details };
                return match.choices
                  ? { kind: 'choose' as const, candidates: match.choices }
                  : { kind: 'none' as const };
              }),
            )
          : of(match),
      ),
      catchError(() => of({ kind: 'failed' as const })),
      map((result) => ({ item, result })),
    );
  }

  private loadDetails(candidate: DetailCandidate): Observable<ItemDetails> {
    const { source, genres, runtimeMinutes } = candidate;
    if (genres) return of(toItemDetails(candidate, { genres, runtimeMinutes }));
    return this.send(source, () => this.suggestions.loadDetails(candidate)).pipe(
      map((loaded) => {
        if (!loaded) throw new Error('The search provider returned no details.');
        return toItemDetails(candidate, loaded);
      }),
    );
  }

  private send<T>(source: DetailCandidate['source'], request: () => Observable<T>, cost = 1) {
    return this.lanes[source].run(
      defer(() =>
        this.isUsable(source)
          ? request()
          : throwError(() => new Error('The search provider is turned off.')),
      ),
      cost,
    );
  }

  private async save(results: LookupResult[]) {
    const found = [];
    for (const { item, result } of results) {
      if (result.kind === 'found') found.push({ item, details: result.details });
      else this.record(item, result);
    }
    if (!found.length) return;
    const { value: savedIds } = await this.watchList.fillDetails(found);
    this.filledCount.update((count) => count + savedIds.length);
  }

  private record(item: ReadonlyItem, outcome: Outcome) {
    this.outcomes.update((outcomes) => new Map(outcomes).set(lookupKey(item), outcome));
  }

  private outcomeOf(item: ReadonlyItem) {
    return this.outcomes().get(lookupKey(item));
  }

  private missingWith(kind: Outcome['kind']) {
    return this.missing().filter((item) => this.outcomeOf(item)?.kind === kind);
  }

  private toQuery({ title, type, isAdult }: ReadonlyItem) {
    return { title, type, includeAdult: isAdult || this.providers.isAdultIncluded() };
  }

  private canLookUp(item: ReadonlyItem) {
    return this.isUsable('anilist') || (this.isOnTmdb(item) && this.isUsable('tmdb'));
  }

  private isOnTmdb({ type }: ReadonlyItem) {
    return type === 'series' || type === 'movie';
  }

  private isUsable(source: DetailCandidate['source']) {
    return (
      this.providers.isEnabled(source) &&
      (source !== 'tmdb' || this.tmdbSettings.getCredential() !== null)
    );
  }
}

function toItemDetails(
  { source, id, year }: Pick<ItemDetails, 'source' | 'id' | 'year'>,
  loaded: Omit<ProviderDetails, 'seasons'> | null,
): ItemDetails {
  return {
    source,
    id,
    year,
    runtimeMinutes: loaded?.runtimeMinutes,
    genres: loaded?.genres ?? [],
  };
}

function describeError(error: unknown) {
  if (error instanceof HttpErrorResponse) {
    return 'The search provider could not be reached. Please try again.';
  }
  return error instanceof Error ? error.message : 'The details could not be saved.';
}

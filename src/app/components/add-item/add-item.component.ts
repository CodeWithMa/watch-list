import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import {
  BehaviorSubject,
  EMPTY,
  Observable,
  filter,
  firstValueFrom,
  of,
  shareReplay,
  switchMap,
  timeout,
} from 'rxjs';
import { WatchListService } from '../../services/watch-list.service';
import { GroupService } from '../../services/group.service';
import { SuggestionSearchService } from '../../services/suggestion-search.service';
import { ItemFormAutofillPatch, ItemFormComponent } from '../item-form/item-form.component';
import {
  buildItemMutationInput,
  createDefaultItemFormValue,
  ItemFormValue,
} from '../../domain/item-form';
import { ProviderDetails, Suggestion } from '../../models/suggestion.model';
import { SuggestionSource } from '../../models/item.model';
import { isEpisodicType } from '../../domain/item.constants';
import { SearchProviderSelectComponent } from '../search-provider-select/search-provider-select.component';
import { itemMutationFailure } from '../item-mutation-feedback';
import { MutationFeedback } from '../mutation-feedback';
import { ConflictRecoveryComponent } from '../conflict-recovery/conflict-recovery.component';

const DETAILS_TIMEOUT_MS = 3000;

interface SelectedSuggestion {
  suggestion: Suggestion;
  details: Observable<ProviderDetails | null>;
}

@Component({
  selector: 'app-add-item',
  imports: [ItemFormComponent, SearchProviderSelectComponent, ConflictRecoveryComponent],
  template: `
    <div>
      <h1 class="page-title mb-6">Add New Item</h1>
      <app-conflict-recovery [disabled]="mutation.busy()" (recovered)="mutation.error.set(null)" />

      <app-item-form
        [groups]="groups()"
        [initialValue]="initialValue"
        [focusTitleOnOpen]="true"
        submitLabel="Add Item"
        [busy]="mutation.busy()"
        [error]="mutation.error()"
        [showStartImmediately]="true"
        [showStatusPicker]="false"
        [detailsCollapsible]="true"
        [duplicateTitleHint]="duplicateTitleHint()"
        [suggestions]="suggestions()"
        [suggestionsLoading]="suggestionsLoading()"
        [suggestionsError]="suggestionsError()"
        [autofillPatch]="autofillPatch()"
        (titleChanged)="onTitleChanged($event)"
        (suggestionSelected)="onSuggestionSelected($event)"
        (submitted)="onSubmit($event)"
        (cancelled)="cancel()"
      >
        <app-search-provider-select
          title-search-provider
          [sources]="enabledSources()"
          [value]="selectedSource()"
          label="Title search provider"
          (valueChange)="onSearchProviderChanged($event)"
        />
      </app-item-form>
    </div>
  `,
})
export class AddItemComponent {
  private watchListService = inject(WatchListService);
  private groupService = inject(GroupService);
  private suggestionSearchService = inject(SuggestionSearchService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private readonly search = this.suggestionSearchService.createSession(
    'Suggestions are unavailable.',
  );
  private selected = new BehaviorSubject<SelectedSuggestion | null>(null);

  readonly groups = this.groupService.groups;
  readonly mutation = new MutationFeedback(itemMutationFailure);
  readonly enabledSources = this.search.enabledSources;
  readonly selectedSource = this.search.selectedSource;
  readonly initialValue = createDefaultItemFormValue();
  readonly title = signal('');
  readonly suggestions = this.search.results;
  readonly suggestionsLoading = this.search.loading;
  readonly suggestionsError = this.search.error;
  readonly autofillPatch = signal<ItemFormAutofillPatch | null>(null);
  private autofillPatchId = 0;
  readonly duplicateTitleHint = computed(() => {
    const normalizedTitle = this.normalizeTitle(this.title());
    if (!normalizedTitle) {
      return '';
    }

    const duplicate = this.watchListService
      .items()
      .find((item) => this.normalizeTitle(item.title) === normalizedTitle);

    return duplicate ? `An item named "${duplicate.title}" already exists.` : '';
  });

  constructor() {
    this.selected
      .pipe(
        switchMap((selected) =>
          selected
            ? selected.details.pipe(filter(() => isEpisodicType(selected.suggestion.type)))
            : EMPTY,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((details) => {
        if (!details) {
          return;
        }

        this.autofillPatch.set({ id: ++this.autofillPatchId, value: { seasons: details.seasons } });
      });
  }

  onTitleChanged(title: string): void {
    this.title.set(title);
    this.search.setQuery(title);
    if (this.selected.value?.suggestion.title.trim() === title.trim()) return;
    this.autofillPatch.set(null);
    this.selected.next(null);
  }

  onSearchProviderChanged(source: SuggestionSource): void {
    this.search.setSource(source);
  }

  onSuggestionSelected(suggestion: Suggestion): void {
    this.title.set(suggestion.title);
    this.search.dismiss(suggestion.title);
    this.autofillPatch.set({
      id: ++this.autofillPatchId,
      value: { season: 1, episode: 1, seasons: [] },
    });
    this.selected.next({
      suggestion,
      details: this.suggestionSearchService
        .getDetails(suggestion)
        .pipe(shareReplay({ bufferSize: 1, refCount: true })),
    });
  }

  async onSubmit(formValue: ItemFormValue): Promise<void> {
    const result = await this.mutation.run(
      async () =>
        this.watchListService.addItem({
          ...buildItemMutationInput(formValue),
          details: await this.resolveItemDetails(),
        }),
      'Unable to add this item.',
    );
    if (result) {
      this.router.navigate(['/items']);
    }
  }

  cancel(): void {
    if (this.mutation.busy()) return;
    this.router.navigate(['/items']);
  }

  private async resolveItemDetails() {
    const selected = this.selected.value;
    if (!selected) return undefined;

    const { source, id, year } = selected.suggestion;
    const details = await firstValueFrom(
      selected.details.pipe(timeout({ first: DETAILS_TIMEOUT_MS, with: () => of(null) })),
    );
    return {
      source,
      id,
      year: year && /^\d{4}$/.test(year) ? Number(year) : undefined,
      runtimeMinutes: details?.runtimeMinutes,
      genres: details?.genres ?? [],
    };
  }

  private normalizeTitle(title: string): string {
    return title.trim().toLocaleLowerCase();
  }
}

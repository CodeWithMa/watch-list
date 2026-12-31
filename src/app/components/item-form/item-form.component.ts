import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Group } from '../../models/group.model';
import { SeasonInfo } from '../../models/item.model';
import { Suggestion } from '../../models/suggestion.model';
import {
  createDefaultItemFormValue,
  ItemFormValue,
  normalizeFormValueForType,
  prepareSubmittedItemFormValue,
} from '../../domain/item-form';
import {
  ITEM_STATUSES,
  ITEM_STATUS_LABELS,
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
  isEpisodicType,
} from '../../domain/item.constants';
import { ProviderSettingsService } from '../../services/provider-settings.service';
import { SeasonEditorComponent } from '../season-editor/season-editor.component';
import { PosterPickerComponent } from '../poster-picker/poster-picker.component';
import { statusButtonClass } from '../../utils/status.utils';
import { toPositiveNumber } from '../../utils/form.utils';

export interface ItemFormAutofillPatch {
  id: number;
  value: Partial<ItemFormValue>;
}

@Component({
  selector: 'app-item-form',
  imports: [CommonModule, FormsModule, SeasonEditorComponent, PosterPickerComponent],
  template: `
    <form (ngSubmit)="submit()" #itemForm="ngForm" class="card p-5">
      <fieldset [disabled]="busy()" class="border-0 p-0 m-0 min-w-0">
        <div class="mb-4">
          <label
            for="title"
            class="block mb-1.5 text-sm font-medium text-light-font dark:text-dark-font"
            >Title *</label
          >
          <div class="search-input-group">
            <ng-content select="[title-search-provider]" />
            <input
              #titleInput
              type="text"
              id="title"
              [ngModel]="formValue().title"
              (ngModelChange)="updateTitle($event)"
              name="title"
              required
              class="form-control flex-1 min-w-0"
            />
          </div>
          @if (itemForm.controls['title']?.invalid && itemForm.controls['title']?.touched) {
            <div class="text-accent-danger text-sm mt-1">Title is required</div>
          }
          @if (duplicateTitleHint()) {
            <div class="text-light-font-secondary dark:text-dark-font-secondary text-sm mt-1">
              {{ duplicateTitleHint() }}
            </div>
          }
          @if (showSuggestions()) {
            <div
              class="mt-2 border border-light-border dark:border-dark-border rounded-lg bg-light-bg-secondary dark:bg-dark-bg-secondary overflow-hidden"
            >
              @if (suggestionsLoading()) {
                <div
                  class="px-3 py-2 text-sm text-light-font-secondary dark:text-dark-font-secondary"
                >
                  Searching...
                </div>
              } @else if (suggestionsError()) {
                <div
                  class="px-3 py-2 text-sm text-light-font-secondary dark:text-dark-font-secondary"
                >
                  {{ suggestionsError() }}
                </div>
              } @else if (suggestions().length > 0) {
                @for (suggestion of suggestions(); track suggestion.source + '-' + suggestion.id) {
                  <button
                    type="button"
                    (click)="selectSuggestion(suggestion)"
                    class="flex w-full items-start gap-3 text-left px-3 py-2 border-0 border-b border-light-border dark:border-dark-border last:border-b-0 bg-transparent hover:bg-light-hover dark:hover:bg-dark-hover cursor-pointer"
                  >
                    @if (suggestion.posterUrl) {
                      <span class="w-10 shrink-0 overflow-hidden rounded">
                        <img
                          [src]="suggestion.posterUrl"
                          alt=""
                          loading="lazy"
                          class="block w-10 aspect-[2/3] object-cover"
                          [style.filter]="
                            suggestion.isAdult && blursAdultPosters() ? 'blur(12px)' : null
                          "
                        />
                      </span>
                    }
                    <span class="min-w-0 flex-1">
                      <span class="block text-light-font dark:text-dark-font font-medium">
                        {{ suggestion.title }}
                        @if (suggestion.year) {
                          <span class="text-light-font-muted dark:text-dark-font-muted font-normal"
                            >({{ suggestion.year }})</span
                          >
                        }
                      </span>
                      <span
                        class="block text-sm text-light-font-secondary dark:text-dark-font-secondary"
                        >{{ itemTypeLabels[suggestion.type] }} ·
                        {{
                          suggestion.source === 'jikan'
                            ? 'Jikan'
                            : suggestion.source === 'anilist'
                              ? 'AniList'
                              : 'TMDB'
                        }}</span
                      >
                      @if (suggestion.overview) {
                        <span
                          class="text-sm text-light-font-muted dark:text-dark-font-muted mt-1 line-clamp-2"
                          >{{ suggestion.overview }}</span
                        >
                      }
                    </span>
                  </button>
                }
              }
            </div>
          }
        </div>

        @if (showStartImmediately()) {
          <div class="mb-4">
            <label class="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                [ngModel]="formValue().startImmediately"
                (ngModelChange)="updateStartImmediately($event)"
                name="startImmediately"
                class="w-4 h-4 accent-accent-primary"
              />
              <span class="text-light-font dark:text-dark-font">Start watching immediately</span>
            </label>
          </div>
        }

        @if (detailsCollapsible()) {
          <details #details [open]="detailsOpen()" (toggle)="detailsOpen.set(details.open)">
            <summary class="cursor-pointer text-sm font-medium text-light-font dark:text-dark-font">
              Details
            </summary>
            <div class="mt-4">
              <ng-container [ngTemplateOutlet]="detailFields" />
            </div>
          </details>
        } @else {
          <ng-container [ngTemplateOutlet]="detailFields" />
        }

        <ng-template #detailFields>
          <div class="mb-4">
            <span class="block mb-1.5 text-sm font-medium text-light-font dark:text-dark-font"
              >Poster</span
            >
            <app-poster-picker
              [posterId]="formValue().posterId"
              [searchSeed]="formValue().title"
              (posterIdChange)="updatePosterId($event)"
              (loadingChange)="posterLoading.set($event)"
              #posterPicker
            />
          </div>

          <div class="mb-4">
            <label
              for="type"
              class="block mb-1.5 text-sm font-medium text-light-font dark:text-dark-font"
              >Type *</label
            >
            <select
              id="type"
              [ngModel]="formValue().type"
              (ngModelChange)="setType($event)"
              name="type"
              class="form-control"
            >
              @for (itemType of itemTypes; track itemType) {
                <option [value]="itemType">{{ itemTypeLabels[itemType] }}</option>
              }
            </select>
          </div>

          <div class="mb-4">
            <label
              for="groupId"
              class="block mb-1.5 text-sm font-medium text-light-font dark:text-dark-font"
              >Group *</label
            >
            <select
              id="groupId"
              [ngModel]="formValue().groupId"
              (ngModelChange)="updateGroupId($event)"
              name="groupId"
              required
              class="form-control"
            >
              @for (group of groups(); track group.id) {
                <option [value]="group.id">{{ group.name }}</option>
              }
            </select>
          </div>

          <div class="mb-4">
            <label class="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                id="isAdult"
                [ngModel]="formValue().isAdult"
                (ngModelChange)="updateIsAdult($event)"
                name="isAdult"
                class="w-4 h-4 accent-accent-primary"
              />
              <span class="text-light-font dark:text-dark-font">Adult content</span>
            </label>
          </div>

          @if (showStatusPicker()) {
            <div class="mb-4">
              <span class="block mb-1.5 text-sm font-medium text-light-font dark:text-dark-font"
                >Status:</span
              >
              <div class="chip-group flex flex-wrap gap-2">
                @for (status of itemStatuses; track status) {
                  <button
                    type="button"
                    (click)="updateStatus(status)"
                    [class]="statusButtonClass(status)"
                  >
                    {{ itemStatusLabels[status] }}
                  </button>
                }
              </div>
            </div>
          }

          @if (isEpisodic(formValue().type)) {
            <div class="border-t border-light-border dark:border-dark-border pt-4 mt-4">
              <div class="mb-4">
                <label
                  for="season"
                  class="block mb-1.5 text-sm font-medium text-light-font dark:text-dark-font"
                  >Season</label
                >
                <input
                  type="number"
                  id="season"
                  [ngModel]="formValue().season"
                  (ngModelChange)="updateSeason($event)"
                  name="season"
                  min="1"
                  class="form-control"
                />
              </div>
              <div class="mb-4">
                <label
                  for="episode"
                  class="block mb-1.5 text-sm font-medium text-light-font dark:text-dark-font"
                  >Episode</label
                >
                <input
                  type="number"
                  id="episode"
                  [ngModel]="formValue().episode"
                  (ngModelChange)="updateEpisode($event)"
                  name="episode"
                  min="1"
                  class="form-control"
                />
              </div>
              <app-season-editor
                [seasons]="formValue().seasons"
                (seasonsChange)="updateSeasons($event)"
              />
              @if (hasInvalidProgress()) {
                <div role="alert" class="text-accent-danger text-sm mt-2">
                  Season and episode values must be positive whole numbers within the supported
                  range.
                </div>
              }
            </div>
          }
        </ng-template>

        @if (showDirtyState() && isDirty()) {
          <div
            class="mb-4 px-3 py-2 rounded-md bg-light-bg-secondary dark:bg-dark-bg-secondary border border-accent-secondary text-light-font-secondary dark:text-dark-font-secondary text-sm"
          >
            You have unsaved changes
          </div>
        }

        @if (error()) {
          <div role="alert" class="text-accent-danger mt-4">{{ error() }}</div>
        }
        <div class="flex gap-2 mt-6">
          <button type="submit" class="btn btn-primary" [disabled]="isSubmitDisabled()">
            {{ submitLabel() }}
          </button>
          <button type="button" (click)="handleCancel()" class="btn">
            {{ cancelLabel() }}
          </button>
          @if (detailsCollapsible() && !detailsOpen() && posterLoading()) {
            <div
              role="status"
              class="self-center text-sm text-light-font-secondary dark:text-dark-font-secondary"
            >
              Saving poster...
            </div>
          }
        </div>
      </fieldset>
    </form>
  `,
})
export class ItemFormComponent {
  private readonly providerSettings = inject(ProviderSettingsService);
  private readonly posterPicker = viewChild<PosterPickerComponent>('posterPicker');
  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');

  readonly groups = input.required<readonly Readonly<Group>[]>();
  readonly initialValue = input<ItemFormValue>(createDefaultItemFormValue());
  readonly focusTitleOnOpen = input(false);
  readonly submitLabel = input('Save');
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly cancelLabel = input('Cancel');
  readonly showStartImmediately = input(false);
  readonly showStatusPicker = input(true);
  readonly showDirtyState = input(false);
  readonly detailsCollapsible = input(false);
  readonly resetOnCancel = input(false);
  readonly disableSubmitWhenPristine = input(false);
  readonly duplicateTitleHint = input('');
  readonly suggestions = input<Suggestion[]>([]);
  readonly suggestionsLoading = input(false);
  readonly suggestionsError = input('');
  readonly autofillPatch = input<ItemFormAutofillPatch | null>(null);

  readonly submitted = output<ItemFormValue>();
  readonly cancelled = output<void>();
  readonly titleChanged = output<string>();
  readonly suggestionSelected = output<Suggestion>();

  readonly itemTypes = ITEM_TYPES;
  readonly itemStatuses = ITEM_STATUSES;
  readonly itemTypeLabels = ITEM_TYPE_LABELS;
  readonly itemStatusLabels = ITEM_STATUS_LABELS;

  readonly posterLoading = signal(false);
  readonly isEpisodic = isEpisodicType;

  readonly formValue = linkedSignal(() => normalizeFormValueForType(this.initialValue()));

  updateSeasons(value: SeasonInfo[]): void {
    this.formValue.update((v) => ({ ...v, seasons: value }));
  }

  readonly isDirty = computed(() => {
    const current = this.formValue();
    const initial = normalizeFormValueForType(this.initialValue());
    return JSON.stringify(current) !== JSON.stringify(initial);
  });

  readonly hasInvalidProgress = computed(() => {
    const value = this.formValue();
    if (!isEpisodicType(value.type)) return false;
    const numbers = [value.season, value.episode];
    for (const season of value.seasons) {
      numbers.push(season.seasonNumber);
      if (season.totalEpisodes !== undefined) numbers.push(season.totalEpisodes);
    }
    return numbers.some((number) => !Number.isSafeInteger(number) || number < 1);
  });

  readonly detailsOpen = linkedSignal<boolean, boolean>({
    source: () => this.hasInvalidProgress() || !!this.posterPicker()?.posterError(),
    computation: (hasError, previous) => hasError || (previous?.value ?? false),
  });

  readonly isSubmitDisabled = computed(() => {
    if (
      this.busy() ||
      !this.formValue().title.trim() ||
      this.posterLoading() ||
      this.hasInvalidProgress()
    ) {
      return true;
    }

    return this.disableSubmitWhenPristine() && !this.isDirty();
  });

  readonly blursAdultPosters = computed(
    () => this.providerSettings.settings().adultDisplayMode !== 'show',
  );

  readonly showSuggestions = computed(
    () => this.suggestionsLoading() || !!this.suggestionsError() || this.suggestions().length > 0,
  );

  private lastAppliedAutofillPatchId: number | null = null;

  constructor() {
    afterNextRender(() => {
      if (this.focusTitleOnOpen()) {
        this.titleInput().nativeElement.focus();
      }
    });

    effect(() => {
      const patch = this.autofillPatch();
      if (!patch || patch.id === this.lastAppliedAutofillPatchId) {
        return;
      }

      this.lastAppliedAutofillPatchId = patch.id;
      this.updateFormValue(patch.value);
    });
  }

  setType(type: ItemFormValue['type']): void {
    this.updateFormValue({ type });
  }

  submit(): void {
    if (this.isSubmitDisabled()) {
      return;
    }

    const submittedValue = prepareSubmittedItemFormValue(
      this.formValue(),
      this.showStartImmediately(),
    );

    this.submitted.emit({
      ...submittedValue,
      title: submittedValue.title.trim(),
    });
  }

  clearDrafts(): void {
    this.posterPicker()?.clearDrafts();
  }

  handleCancel(): void {
    if (this.busy()) return;
    this.posterPicker()?.clearDrafts();
    if (this.resetOnCancel()) {
      this.formValue.set(normalizeFormValueForType(this.initialValue()));
    }
    this.cancelled.emit();
  }

  updateTitle(title: string): void {
    this.updateFormValue({ title });
    this.titleChanged.emit(title);
  }

  selectSuggestion(suggestion: Suggestion): void {
    this.formValue.update((value) =>
      normalizeFormValueForType({
        ...value,
        title: suggestion.title,
        type: suggestion.type,
        isAdult: suggestion.isAdult,
      }),
    );
    this.posterPicker()?.storeFromUrl(suggestion.posterUrl);
    this.suggestionSelected.emit(suggestion);
  }

  updatePosterId(posterId: string | undefined): void {
    this.updateFormValue({ posterId });
  }

  updateGroupId(groupId: string): void {
    this.updateFormValue({ groupId });
  }

  updateStatus(status: ItemFormValue['status']): void {
    this.updateFormValue({ status });
  }

  updateSeason(season: string | number | null | undefined): void {
    this.updateFormValue({ season: toPositiveNumber(season, 1) });
  }

  updateEpisode(episode: string | number | null | undefined): void {
    this.updateFormValue({ episode: toPositiveNumber(episode, 1) });
  }

  updateStartImmediately(startImmediately: boolean): void {
    this.updateFormValue({ startImmediately });
  }

  updateIsAdult(isAdult: boolean): void {
    this.updateFormValue({ isAdult: !!isAdult });
  }

  statusButtonClass(status: ItemFormValue['status']): string {
    return statusButtonClass(this.formValue().status === status, status);
  }

  private updateFormValue(patch: Partial<ItemFormValue>): void {
    this.formValue.update((value) => normalizeFormValueForType({ ...value, ...patch }));
  }
}

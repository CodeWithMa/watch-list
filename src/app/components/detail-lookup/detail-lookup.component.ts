import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { ITEM_TYPE_LABELS } from '../../domain/item.constants';
import { ReadonlyItem } from '../../models/item.model';
import { DetailCandidate } from '../../models/suggestion.model';
import { DetailLookupService } from '../../services/detail-lookup.service';
import { ProviderSettingsService } from '../../services/provider-settings.service';
import { SavedPosterComponent } from './saved-poster.component';

const CHOICES_PER_PAGE = 20;
const PROVIDER_LABELS: Record<DetailCandidate['source'], string> = {
  anilist: 'AniList',
  tmdb: 'TMDB',
};

type Choice = ReturnType<DetailLookupService['choices']>[number];

@Component({
  selector: 'app-detail-lookup',
  imports: [SavedPosterComponent],
  template: `
    <section>
      <h2 class="settings-heading">Title details</h2>
      <div class="settings-card">
        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div class="grow basis-52">
            <p class="m-0 text-light-font dark:text-dark-font">
              @if (lookup.missing().length; as count) {
                {{ countTitles(count) }} without details
              } @else {
                All titles have details.
              }
            </p>
            <p class="mt-0.5 mb-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
              Looks up runtime and genres for your stats. The titles are sent to the search
              providers AniList and TMDB if they are turned on. AniList allows about 30 titles a
              minute, so a long list takes a few minutes.
            </p>
          </div>
          @if (lookup.phase() === 'running') {
            <button type="button" (click)="lookup.stop()" class="btn">Stop</button>
          } @else {
            <button
              type="button"
              (click)="lookup.start()"
              [disabled]="!lookup.canStart()"
              class="btn btn-primary"
            >
              {{ lookup.canContinue() ? 'Continue' : 'Find missing details' }}
            </button>
          }
        </div>

        @if (lookup.unsupported().length; as count) {
          <p class="m-0 px-4 py-3 text-sm text-light-font-secondary dark:text-dark-font-secondary">
            {{ countTitles(count) }} cannot be looked up with the current search providers. Turn on
            AniList, or turn on TMDB and save its credentials. OVAs and ONAs need AniList.
          </p>
        }

        <div
          role="status"
          class="px-4 py-3 text-sm text-light-font-secondary dark:text-dark-font-secondary empty:hidden"
        >
          @if (lookup.phase() === 'running') {
            <p class="m-0">
              {{ lookup.progress().done }} of {{ lookup.progress().total }} titles checked
            </p>
          }
          @if (lookup.rateLimited()) {
            <p class="m-0">Waiting because a search provider limits requests…</p>
          }
          @if (lookup.phase() !== 'idle') {
            <p class="m-0">{{ summary() }}</p>
          }
        </div>

        @if (lookup.error(); as error) {
          <p role="alert" class="m-0 px-4 py-3 text-sm text-accent-danger">
            The lookup stopped. {{ error }}
          </p>
        }

        @for (group of unresolvedGroups(); track group.label) {
          <details
            class="px-4 py-3 text-sm text-light-font-secondary dark:text-dark-font-secondary"
          >
            <summary class="cursor-pointer">{{ group.label }} ({{ group.items.length }})</summary>
            <ul class="mt-2 mb-0 max-h-48 overflow-y-auto pl-5">
              @for (item of group.items; track item.id) {
                <li class="wrap-anywhere">{{ item.title }}</li>
              }
            </ul>
          </details>
        }

        @if (hiddenChoiceCount(); as count) {
          <p class="m-0 px-4 py-3 text-sm text-light-font-secondary dark:text-dark-font-secondary">
            {{ countTitles(count) }} to choose for, hidden because adult items are set to hide.
          </p>
        }

        @if (choices().length) {
          <div class="px-4 py-3">
            <h3
              #choicesHeading
              tabindex="-1"
              class="m-0 text-sm font-medium text-light-font dark:text-dark-font"
            >
              Choose the right result ({{ choices().length }})
            </h3>
          </div>
          @for (choice of visibleChoices(); track choice.key) {
            <div role="group" [attr.aria-label]="choice.item.title" class="px-4 py-3">
              <div class="flex items-start gap-3">
                @if (choice.item.posterId; as posterId) {
                  @if (showsPoster(choice)) {
                    <app-saved-poster
                      class="shrink-0"
                      [posterId]="posterId"
                      [title]="choice.item.title"
                    />
                  }
                }
                <div class="min-w-0 flex-1">
                  <p class="m-0 wrap-anywhere text-light-font dark:text-dark-font">
                    {{ choice.item.title }}
                    <span class="text-sm text-light-font-muted dark:text-dark-font-muted">
                      {{ typeLabels[choice.item.type] }}
                    </span>
                  </p>
                  @if (hasBlurredPosters(choice)) {
                    <button
                      type="button"
                      (click)="togglePosters(choice.key)"
                      [attr.aria-label]="
                        (revealed().has(choice.key) ? 'Hide' : 'Show') +
                        ' posters for ' +
                        choice.item.title
                      "
                      class="btn btn-sm mt-1"
                    >
                      {{ revealed().has(choice.key) ? 'Hide posters' : 'Show posters' }}
                    </button>
                  }
                </div>
                <button
                  type="button"
                  (click)="skip(choice.item)"
                  [disabled]="choice.saving"
                  [attr.aria-label]="'Skip ' + choice.item.title"
                  class="btn btn-sm shrink-0"
                >
                  Skip
                </button>
              </div>
              <ul class="m-0 mt-2 p-0 list-none flex flex-col gap-2">
                @for (candidate of choice.candidates; track candidate.source + '-' + candidate.id) {
                  <li class="flex items-center gap-3">
                    <div
                      class="w-14 aspect-[2/3] shrink-0 overflow-hidden rounded bg-light-bg-tertiary dark:bg-dark-bg-tertiary"
                    >
                      @if (candidate.posterUrl && showsPoster(choice, candidate)) {
                        <img
                          [src]="candidate.posterUrl"
                          alt=""
                          loading="lazy"
                          class="size-full object-cover"
                        />
                      }
                    </div>
                    <div class="min-w-0 flex-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div class="min-w-0 grow basis-32 text-sm">
                        <p class="m-0 wrap-anywhere text-light-font dark:text-dark-font">
                          {{ candidate.names[0] }}
                        </p>
                        <p class="m-0 text-light-font-secondary dark:text-dark-font-secondary">
                          {{ describe(candidate) }}
                        </p>
                        @if (candidate.samePoster) {
                          <span
                            class="text-xs bg-accent-primary/10 text-accent-primary px-2 py-0.5 rounded-full font-medium"
                          >
                            Same poster
                          </span>
                        }
                      </div>
                      <button
                        type="button"
                        (click)="choose(choice.item, candidate)"
                        [disabled]="choice.saving"
                        [attr.aria-label]="
                          'Use this for ' +
                          choice.item.title +
                          ': ' +
                          candidate.names[0] +
                          ', ' +
                          describe(candidate) +
                          (candidate.samePoster ? ', Same poster' : '')
                        "
                        class="btn btn-sm shrink-0"
                      >
                        Use this
                      </button>
                    </div>
                  </li>
                }
              </ul>
              @if (choice.error) {
                <p role="alert" class="mt-2 mb-0 text-sm text-accent-danger">{{ choice.error }}</p>
              }
            </div>
          }
          @if (choices().length > visibleChoices().length) {
            <div class="px-4 py-3">
              <button type="button" (click)="showMore()" class="btn">Show more</button>
            </div>
          }
        }
      </div>
    </section>
  `,
})
export class DetailLookupComponent {
  readonly lookup = inject(DetailLookupService);
  private readonly providerSettings = inject(ProviderSettingsService);
  private readonly choicesHeading = viewChild<ElementRef<HTMLElement>>('choicesHeading');
  private readonly adultMode = computed(() => this.providerSettings.settings().adultDisplayMode);
  private readonly choiceLimit = signal(CHOICES_PER_PAGE);

  readonly revealed = signal<ReadonlySet<string>>(new Set());
  readonly typeLabels = ITEM_TYPE_LABELS;
  readonly choices = computed(() =>
    this.lookup.choices().filter(({ item }) => this.isListed(item)),
  );
  readonly visibleChoices = computed(() => this.choices().slice(0, this.choiceLimit()));
  readonly hiddenChoiceCount = computed(() => this.lookup.choices().length - this.choices().length);
  readonly unresolvedGroups = computed(() =>
    [
      { label: 'No details found', items: this.lookup.withoutResult() },
      { label: 'Lookup failed', items: this.lookup.failed() },
    ]
      .map(({ label, items }) => ({ label, items: items.filter((item) => this.isListed(item)) }))
      .filter(({ items }) => items.length > 0),
  );
  readonly summary = computed(() => {
    const failed = this.lookup.failed().length;
    return [
      `${this.lookup.filled()} filled in`,
      `${this.lookup.choices().length} to choose`,
      `${this.lookup.withoutResult().length} without details`,
      failed ? `${failed} failed and will be tried again next time` : '0 failed',
    ].join(' · ');
  });

  choose(item: ReadonlyItem, candidate: DetailCandidate) {
    this.focusChoices();
    void this.lookup.choose(item, candidate);
  }

  skip(item: ReadonlyItem) {
    this.focusChoices();
    this.lookup.skip(item);
  }

  showMore() {
    this.choiceLimit.update((limit) => limit + CHOICES_PER_PAGE);
  }

  showsPoster(choice: Choice, candidate?: DetailCandidate) {
    const mode = this.adultMode();
    return (
      mode === 'show' ||
      !(choice.item.isAdult || candidate?.isAdult) ||
      (mode === 'blur' && this.revealed().has(choice.key))
    );
  }

  hasBlurredPosters({ item, candidates }: Choice) {
    return (
      this.adultMode() === 'blur' &&
      ((item.isAdult && item.posterId !== undefined) ||
        candidates.some(({ isAdult, posterUrl }) => posterUrl && (item.isAdult || isAdult)))
    );
  }

  togglePosters(key: string) {
    this.revealed.update((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  describe({ year, type, source }: DetailCandidate) {
    return [year, ITEM_TYPE_LABELS[type], PROVIDER_LABELS[source]].filter(Boolean).join(' · ');
  }

  countTitles(count: number) {
    return count === 1 ? '1 title' : `${count} titles`;
  }

  private isListed(item: ReadonlyItem) {
    return this.adultMode() !== 'hide' || !item.isAdult;
  }

  private focusChoices() {
    this.choicesHeading()?.nativeElement.focus({ preventScroll: true });
  }
}

import { Component, inject } from '@angular/core';
import {
  AdultDisplayMode,
  DEFAULT_TITLE_PREFERENCE,
  ProviderSettingsService,
  TitleLanguage,
} from '../../services/provider-settings.service';
import { SuggestionSource } from '../../models/item.model';

@Component({
  selector: 'app-provider-preferences',
  template: `
    <h2 class="settings-heading">Suggestion Providers</h2>
    <p class="-mt-1 mb-3 text-sm text-light-font-secondary dark:text-dark-font-secondary">
      Choose which sources are used for title and poster suggestions. Disabled providers are not
      queried.
    </p>
    <div class="settings-card">
      @for (provider of providers; track provider.source) {
        <label class="settings-row cursor-pointer">
          <span class="text-light-font dark:text-dark-font">{{ provider.label }}</span>
          <input
            #enabled
            [id]="provider.inputId"
            type="checkbox"
            [checked]="settings()[provider.source]"
            (change)="service.setEnabled(provider.source, enabled.checked)"
            class="w-4 h-4 accent-accent-primary"
          />
        </label>
      }
    </div>

    <h3 class="settings-heading">Adult content</h3>
    <div class="settings-card">
      <label class="settings-row cursor-pointer">
        <span class="text-light-font dark:text-dark-font"
          >Include adult / NSFW results (TMDB, Jikan, AniList)</span
        >
        <input
          #includeAdult
          id="includeAdultToggle"
          type="checkbox"
          [checked]="settings().includeAdult"
          (change)="service.setIncludeAdult(includeAdult.checked)"
          class="w-4 h-4 accent-accent-primary"
        />
      </label>
      <fieldset class="settings-row m-0 border-0">
        <legend class="float-left text-light-font dark:text-dark-font">
          Display adult items in your collection
        </legend>
        <div class="flex flex-col gap-1.5">
          @for (mode of adultDisplayModes; track mode.value) {
            <label class="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="adultDisplayMode"
                [value]="mode.value"
                [checked]="settings().adultDisplayMode === mode.value"
                (change)="service.setAdultDisplayMode(mode.value)"
                class="w-3.5 h-3.5 accent-accent-primary"
              />
              <span class="text-sm text-light-font-secondary dark:text-dark-font-secondary">{{
                mode.label
              }}</span>
            </label>
          }
        </div>
      </fieldset>
    </div>

    <h3 class="settings-heading">Anime title language order</h3>
    <div class="settings-card">
      <div class="settings-row">
        <p class="m-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
          Top is tried first. Reorder with up/down. Applies to AniList &amp; Jikan suggestions.
        </p>
        <button
          type="button"
          (click)="resetTitles()"
          class="h-7 px-2.5 shrink-0 rounded-md cursor-pointer text-sm border border-light-border dark:border-dark-border text-light-font dark:text-dark-font hover:bg-light-hover dark:hover:bg-dark-hover"
          aria-label="Reset title language order to default"
        >
          Reset
        </button>
      </div>
      <ol class="m-0 p-0 list-none" aria-label="Title language preference order">
        @for (lang of settings().titlePreference; track lang; let i = $index) {
          <li
            class="settings-row border-t border-light-border dark:border-dark-border-light first:border-t-0"
          >
            <div class="flex items-center gap-3">
              <span class="text-sm text-light-font-muted dark:text-dark-font-muted w-4"
                >{{ i + 1 }}.</span
              >
              <span class="text-light-font dark:text-dark-font">{{
                titleLanguageLabels[lang]
              }}</span>
              <span class="text-sm text-light-font-secondary dark:text-dark-font-secondary"
                >({{ lang }})</span
              >
            </div>
            <div class="flex items-center gap-1">
              <button
                type="button"
                (click)="swapTitles(i, i - 1)"
                [disabled]="i === 0"
                class="h-7 w-7 rounded-md border border-light-border dark:border-dark-border text-light-font dark:text-dark-font disabled:opacity-40 disabled:cursor-not-allowed hover:bg-light-hover dark:hover:bg-dark-hover"
                [attr.aria-label]="'Move ' + titleLanguageLabels[lang] + ' up'"
              >
                ↑
              </button>
              <button
                type="button"
                (click)="swapTitles(i, i + 1)"
                [disabled]="i === settings().titlePreference.length - 1"
                class="h-7 w-7 rounded-md border border-light-border dark:border-dark-border text-light-font dark:text-dark-font disabled:opacity-40 disabled:cursor-not-allowed hover:bg-light-hover dark:hover:bg-dark-hover"
                [attr.aria-label]="'Move ' + titleLanguageLabels[lang] + ' down'"
              >
                ↓
              </button>
            </div>
          </li>
        }
      </ol>
    </div>
  `,
})
export class ProviderPreferencesComponent {
  protected readonly service = inject(ProviderSettingsService);
  protected readonly settings = this.service.settings;

  protected readonly providers: { source: SuggestionSource; inputId: string; label: string }[] = [
    { source: 'tmdb', inputId: 'providerToggleTmdb', label: 'TMDB — Movies & Series' },
    {
      source: 'jikan',
      inputId: 'providerToggleJikan',
      label: 'Jikan (MyAnimeList) — TV / Movie / OVA / ONA',
    },
    { source: 'anilist', inputId: 'providerToggleAnilist', label: 'AniList — Anime' },
  ];
  protected readonly adultDisplayModes: { value: AdultDisplayMode; label: string }[] = [
    { value: 'show', label: 'Show — no filtering or blur' },
    { value: 'blur', label: 'Blur posters — click to reveal' },
    { value: 'hide', label: 'Hide — remove adult items from lists' },
  ];
  protected readonly titleLanguageLabels: Record<TitleLanguage, string> = {
    romaji: 'Romaji',
    english: 'English',
    native: 'Native',
  };

  protected swapTitles(from: number, to: number) {
    const order = [...this.settings().titlePreference];
    [order[from], order[to]] = [order[to], order[from]];
    this.service.setTitlePreference(order);
  }

  protected resetTitles() {
    this.service.setTitlePreference([...DEFAULT_TITLE_PREFERENCE]);
  }
}

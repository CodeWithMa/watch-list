import { Component } from '@angular/core';
import { DetailLookupComponent } from '../detail-lookup/detail-lookup.component';
import { DiscussionSettingsComponent } from '../discussion-settings/discussion-settings.component';
import { AboutComponent } from './about.component';
import { DataManagementComponent } from './data-management.component';
import { ProviderPreferencesComponent } from './provider-preferences.component';
import { TmdbCredentialsComponent } from './tmdb-credentials.component';

@Component({
  selector: 'app-settings',
  imports: [
    AboutComponent,
    DataManagementComponent,
    DetailLookupComponent,
    DiscussionSettingsComponent,
    ProviderPreferencesComponent,
    TmdbCredentialsComponent,
  ],
  template: `
    <div class="max-w-3xl mx-auto">
      <h1 class="text-xl font-semibold mb-2 text-light-font dark:text-dark-font">Settings</h1>
      <app-tmdb-credentials />
      <app-provider-preferences />
      <app-detail-lookup />

      <h2 class="settings-heading">Anime Suggestions</h2>
      <div class="settings-card">
        <div class="px-4 py-3 text-sm text-light-font-secondary dark:text-dark-font-secondary">
          <p class="m-0">
            <a
              href="https://anilist.co"
              target="_blank"
              rel="noopener noreferrer"
              class="text-light-font dark:text-dark-font underline underline-offset-2 hover:no-underline"
              >AniList</a
            >
            &amp;
            <a
              href="https://jikan.moe"
              target="_blank"
              rel="noopener noreferrer"
              class="text-light-font dark:text-dark-font underline underline-offset-2 hover:no-underline"
              >Jikan</a
            >
            (<a
              href="https://myanimelist.net"
              target="_blank"
              rel="noopener noreferrer"
              class="underline underline-offset-2 hover:no-underline"
              >MyAnimeList</a
            >) — public APIs, no setup required.
          </p>
          <p class="mt-1.5 mb-0">
            TV / Movie / OVA / ONA · SFW by default (toggle in Suggestion Providers) ·
            <a
              href="https://anilist.gitbook.io/anilist-apiv2-docs/docs/guide/rate-limiting"
              target="_blank"
              rel="noopener noreferrer"
              class="underline underline-offset-2 hover:no-underline"
              >AniList limits</a
            >
            ·
            <a
              href="https://docs.api.jikan.moe/"
              target="_blank"
              rel="noopener noreferrer"
              class="underline underline-offset-2 hover:no-underline"
              >Jikan docs</a
            >
            (3 req/s)
          </p>
          <p class="mt-1.5 mb-0 text-xs text-light-font-muted dark:text-dark-font-muted">
            Not endorsed by AniList or MyAnimeList / Jikan.
          </p>
        </div>
      </div>

      <app-discussion-settings />
      <app-data-management />
      <app-about />
    </div>
  `,
})
export class SettingsComponent {}

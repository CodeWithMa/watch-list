import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TmdbSettingsService } from '../../services/tmdb-settings.service';

@Component({
  selector: 'app-tmdb-credentials',
  imports: [FormsModule],
  template: `
    <h2 class="settings-heading">TMDB</h2>
    <div class="settings-card">
      <div class="settings-row">
        <p class="m-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
          This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
        <a
          href="https://www.themoviedb.org"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-block shrink-0"
        >
          <img
            src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg"
            alt="TMDB"
            class="h-8 w-auto"
          />
        </a>
      </div>
      <div class="settings-row">
        <div>
          <label for="tmdbToken" class="block text-light-font dark:text-dark-font"
            >API Read Access Token</label
          >
          <p class="mt-0.5 mb-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
            Preferred for movie &amp; series suggestions.
          </p>
        </div>
        <input
          id="tmdbToken"
          type="password"
          [ngModel]="token()"
          (ngModelChange)="token.set($event)"
          autocomplete="off"
          class="form-control-sm max-w-72"
        />
      </div>
      <div class="settings-row">
        <div>
          <label for="tmdbApiKey" class="block text-light-font dark:text-dark-font">API Key</label>
          <p class="mt-0.5 mb-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
            Fallback if no token is set.
          </p>
        </div>
        <input
          id="tmdbApiKey"
          type="password"
          [ngModel]="apiKey()"
          (ngModelChange)="apiKey.set($event)"
          autocomplete="off"
          class="form-control-sm max-w-72"
        />
      </div>
      <div class="settings-row">
        <div class="text-sm text-light-font-secondary dark:text-dark-font-secondary">
          {{ message() }}
        </div>
        <div class="flex gap-2 shrink-0">
          <button
            (click)="save()"
            class="h-8 px-3 border-none rounded-md cursor-pointer text-sm font-medium bg-accent-primary text-white hover:bg-accent-primary-hover"
          >
            Save Credentials
          </button>
          <button
            (click)="clear()"
            class="h-8 px-3 rounded-md cursor-pointer text-sm font-medium border border-light-border dark:border-dark-border text-light-font dark:text-dark-font hover:bg-light-hover dark:hover:bg-dark-hover"
          >
            Clear Credentials
          </button>
        </div>
      </div>
    </div>
  `,
})
export class TmdbCredentialsComponent {
  private readonly settings = inject(TmdbSettingsService);
  readonly token = signal(this.settings.token());
  readonly apiKey = signal(this.settings.key());
  readonly message = signal<string | null>(null);

  save() {
    const saved = this.settings.saveCredentials(this.token(), this.apiKey());
    this.token.set(this.settings.token());
    this.apiKey.set(this.settings.key());
    this.message.set(
      saved
        ? this.describeCredential()
        : 'TMDB credentials apply to this session but could not be saved completely. Retry saving when browser storage is available.',
    );
  }

  clear() {
    const cleared = this.settings.clearCredentials();
    this.token.set('');
    this.apiKey.set('');
    this.message.set(
      cleared
        ? 'TMDB credentials cleared.'
        : 'TMDB credentials cleared for this session only. Stored credentials could not all be removed and may return on reload. Retry clearing when browser storage is available.',
    );
  }

  private describeCredential() {
    switch (this.settings.getCredential()?.type) {
      case 'read-token':
        return 'TMDB read access token saved and will be used first.';
      case 'api-key':
        return 'TMDB API key saved and will be used as fallback.';
      default:
        return 'TMDB credentials cleared.';
    }
  }
}

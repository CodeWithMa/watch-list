import { Component, computed, effect, inject, signal } from '@angular/core';
import { DiscussionSettingsService } from '../../services/discussion-settings.service';
import {
  buildDiscussionUrl,
  DEFAULT_DISCUSSION_URL_TEMPLATE,
  validateDiscussionTemplate,
} from '../../utils/discussion-link.utils';

@Component({
  selector: 'app-discussion-settings',
  template: `
    <section>
      <h2 class="settings-heading">Discussion links</h2>
      <div class="settings-card">
        <label class="settings-row cursor-pointer">
          <span class="text-light-font dark:text-dark-font">Enable discussion links</span>
          <input
            #enabled
            id="discussionLinksEnabled"
            type="checkbox"
            [checked]="settings.settings().enabled"
            (change)="toggle(enabled.checked)"
            class="w-4 h-4 accent-accent-primary"
          />
        </label>
        <div class="px-4 py-3">
          <label for="discussionUrlTemplate" class="block mb-2 text-light-font dark:text-dark-font"
            >URL template</label
          >
          <input
            #urlInput
            id="discussionUrlTemplate"
            type="text"
            [value]="template()"
            (input)="template.set(urlInput.value); message.set(null)"
            [attr.aria-invalid]="error() ? 'true' : null"
            aria-describedby="discussionTemplateHelp discussionTemplateError"
            class="form-control-sm"
          />
          <p
            id="discussionTemplateHelp"
            class="mt-2 mb-0 text-sm text-light-font-secondary dark:text-dark-font-secondary"
          >
            Use {{ '{title}, {season}, {episode}, or {episodeCode}' }} (for example, s02e01).
            Episode placeholders are empty for movies or missing history details. Placeholders can
            appear in the path, query, or fragment of an HTTP/HTTPS URL.
          </p>
          <p id="discussionTemplateError" class="m-0 text-sm text-accent-danger" aria-live="polite">
            {{ error() }}
          </p>
          @if (preview(); as url) {
            <p
              class="mt-1 mb-0 text-sm break-all text-light-font-secondary dark:text-dark-font-secondary"
            >
              Example — Dexter Resurrection, S2E1:
              <a
                [href]="url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-light-font dark:text-dark-font underline underline-offset-2 hover:no-underline"
                >{{ url }}</a
              >
            </p>
          }
        </div>
        <div class="settings-row">
          <div>
            @if (message()) {
              <p
                role="status"
                class="m-0 text-sm text-light-font-secondary dark:text-dark-font-secondary"
              >
                {{ message() }}
              </p>
            }
          </div>
          <div class="flex gap-2 shrink-0">
            <button
              type="button"
              (click)="save()"
              [disabled]="!!error()"
              class="h-8 px-3 rounded-md cursor-pointer text-sm font-medium bg-accent-primary text-white hover:bg-accent-primary-hover disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save template
            </button>
            <button
              type="button"
              (click)="reset()"
              class="h-8 px-3 rounded-md cursor-pointer text-sm font-medium border border-light-border dark:border-dark-border text-light-font dark:text-dark-font hover:bg-light-hover dark:hover:bg-dark-hover"
            >
              Reset to default
            </button>
          </div>
        </div>
      </div>
    </section>
  `,
})
export class DiscussionSettingsComponent {
  readonly settings = inject(DiscussionSettingsService);
  private readonly savedTemplate = computed(() => this.settings.settings().urlTemplate);
  readonly template = signal(this.savedTemplate());
  readonly error = computed(() => validateDiscussionTemplate(this.template().trim()));
  readonly preview = computed(() =>
    buildDiscussionUrl(this.template().trim(), {
      title: 'Dexter Resurrection',
      season: 2,
      episode: 1,
    }),
  );
  readonly message = signal<string | null>(null);

  constructor() {
    effect(() => this.template.set(this.savedTemplate()));
  }

  toggle(enabled: boolean) {
    this.showResult(this.settings.setEnabled(enabled));
  }

  save() {
    if (this.error()) return;
    this.showResult(this.settings.saveTemplate(this.template()));
    this.template.set(this.savedTemplate());
  }

  reset() {
    this.template.set(DEFAULT_DISCUSSION_URL_TEMPLATE);
    this.save();
  }

  private showResult(saved: boolean) {
    this.message.set(
      saved
        ? 'Discussion settings saved.'
        : 'Discussion settings apply to this session only; could not save to browser storage.',
    );
  }
}

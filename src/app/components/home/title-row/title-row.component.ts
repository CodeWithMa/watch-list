import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ITEM_TYPE_LABELS } from '../../../domain/item.constants';
import { ReadonlyItem } from '../../../models/item.model';
import { injectPosterUrl } from '../../../services/poster-reader';
import { ProviderSettingsService } from '../../../services/provider-settings.service';
import { runtimeLabel } from '../../../utils/runtime.utils';
import { getPlaceholderUrl } from '../../../utils/tmdb-image.utils';

@Component({
  selector: 'app-title-row',
  imports: [RouterLink],
  host: {
    class:
      'flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-light-border dark:border-dark-border last:border-b-0',
  },
  template: `
    <div class="relative min-w-0 flex items-center gap-3">
      <div class="w-10 shrink-0 overflow-hidden rounded">
        @if (showsPoster()) {
          <img
            [src]="posterUrl()"
            (error)="posterFailed.set(true)"
            alt=""
            class="block w-full aspect-[2/3] object-cover"
            [style.filter]="isBlurred() ? 'blur(12px)' : null"
          />
        } @else {
          <img
            [src]="placeholderUrl"
            alt=""
            class="block w-full aspect-[2/3] object-cover poster-placeholder"
          />
        }
      </div>
      <div class="min-w-0">
        <a
          [routerLink]="['/items', item().id]"
          class="block truncate no-underline text-sm font-medium text-light-font dark:text-dark-font hover:text-accent-primary after:absolute after:inset-0"
          >{{ item().title }}</a
        >
        <div
          class="mt-1 flex items-center gap-2 text-xs text-light-font-secondary dark:text-dark-font-secondary"
        >
          <span class="shrink-0 rounded-md bg-light-hover dark:bg-dark-hover px-1.5 py-0.5">{{
            typeLabels[item().type]
          }}</span>
          @if (runtime(); as text) {
            <span>{{ text }}</span>
          }
        </div>
      </div>
    </div>
    <div class="flex shrink-0 gap-2">
      <button type="button" (click)="startTitle.emit()" [disabled]="disabled()" class="btn btn-sm">
        {{ startLabel() }}
      </button>
      <button type="button" (click)="dropTitle.emit()" [disabled]="disabled()" class="btn btn-sm">
        Drop
      </button>
    </div>
  `,
})
export class TitleRowComponent {
  private readonly providerSettings = inject(ProviderSettingsService);
  readonly item = input.required<ReadonlyItem>();
  readonly startLabel = input.required<string>();
  readonly disabled = input.required<boolean>();
  readonly startTitle = output();
  readonly dropTitle = output();

  protected readonly typeLabels = ITEM_TYPE_LABELS;
  protected readonly placeholderUrl = getPlaceholderUrl();
  protected readonly posterUrl = injectPosterUrl(() => this.item().posterId);
  protected readonly posterFailed = linkedSignal({
    source: this.posterUrl,
    computation: () => false,
  });
  protected readonly showsPoster = computed(() => !!this.posterUrl() && !this.posterFailed());
  protected readonly isBlurred = computed(
    () => this.item().isAdult && this.providerSettings.settings().adultDisplayMode !== 'show',
  );
  protected readonly runtime = computed(() => runtimeLabel(this.item()));
}

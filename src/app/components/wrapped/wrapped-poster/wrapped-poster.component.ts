import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { ReadonlyItem } from '../../../models/item.model';
import { injectPosterUrl } from '../../../services/poster-reader';
import { ProviderSettingsService } from '../../../services/provider-settings.service';
import { RevealPosterButtonComponent } from '../../reveal-poster-button/reveal-poster-button.component';

@Component({
  selector: 'app-wrapped-poster',
  imports: [RevealPosterButtonComponent],
  host: { class: 'empty:hidden' },
  template: `
    @if (posterUrl(); as url) {
      <div class="relative w-[clamp(120px,40cqi,170px)] overflow-hidden rounded-lg shadow-xl">
        <img
          [src]="url"
          [alt]="item().title + ' poster'"
          class="block aspect-[2/3] w-full object-cover"
          [style.filter]="isBlurred() ? 'blur(12px)' : null"
        />
        @if (isBlurred()) {
          <app-reveal-poster-button (reveal)="revealed.set(true)" />
        }
      </div>
    }
  `,
})
export class WrappedPosterComponent {
  private readonly providerSettings = inject(ProviderSettingsService);
  readonly item = input.required<ReadonlyItem>();

  protected readonly posterUrl = injectPosterUrl(() => this.item().posterId);
  protected readonly revealed = linkedSignal({
    source: () => this.item().id,
    computation: () => false,
  });
  protected readonly isBlurred = computed(
    () =>
      this.item().isAdult &&
      this.providerSettings.settings().adultDisplayMode !== 'show' &&
      !this.revealed(),
  );
}

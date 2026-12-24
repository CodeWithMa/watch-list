import { Component, input } from '@angular/core';
import { injectPosterUrl } from '../../services/poster-reader';

@Component({
  selector: 'app-saved-poster',
  template: `
    @if (url(); as src) {
      <img
        [src]="src"
        [alt]="'Your saved poster for ' + title()"
        class="block w-14 aspect-[2/3] rounded object-cover"
      />
    }
  `,
})
export class SavedPosterComponent {
  readonly posterId = input.required<string>();
  readonly title = input.required<string>();
  readonly url = injectPosterUrl(() => this.posterId());
}

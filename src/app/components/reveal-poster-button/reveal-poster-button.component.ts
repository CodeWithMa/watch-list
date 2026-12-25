import { Component, output } from '@angular/core';

@Component({
  selector: 'app-reveal-poster-button',
  template: `
    <button
      type="button"
      (click)="reveal.emit()"
      class="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-sm font-medium backdrop-blur-[2px] cursor-pointer border-0"
      aria-label="Reveal adult poster"
    >
      Adult — click to reveal
    </button>
  `,
})
export class RevealPosterButtonComponent {
  readonly reveal = output();
}

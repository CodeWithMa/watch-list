import { DecimalPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { WrappedCard } from '../wrapped-cards';
import { WrappedMonthsComponent } from '../wrapped-months/wrapped-months.component';
import { WrappedPosterComponent } from '../wrapped-poster/wrapped-poster.component';

@Component({
  selector: 'app-wrapped-card',
  imports: [DecimalPipe, WrappedMonthsComponent, WrappedPosterComponent],
  host: { class: '@container flex flex-col gap-4 wrap-anywhere' },
  template: `
    @for (block of card().blocks; track $index) {
      @switch (block.kind) {
        @case ('lead') {
          <p class="m-0 text-lg font-semibold">{{ block.text }}</p>
        }
        @case ('big') {
          <p
            class="m-0 text-[clamp(52px,26cqi,104px)] leading-[0.95] font-extrabold tracking-tighter"
          >
            {{ block.text }}
          </p>
        }
        @case ('title') {
          <p class="m-0 text-[clamp(26px,10cqi,42px)] leading-[1.05] font-extrabold tracking-tight">
            {{ block.text }}
          </p>
        }
        @case ('note') {
          <p class="m-0 text-base">{{ block.text }}</p>
        }
        @case ('poster') {
          <app-wrapped-poster [item]="block.item" />
        }
        @case ('months') {
          <app-wrapped-months [counts]="block.counts" />
        }
        @case ('genres') {
          <ul class="m-0 grid list-none gap-3 p-0">
            @for (genre of block.hours; track genre.name) {
              <li>
                <div class="flex justify-between gap-3 text-base font-semibold">
                  <span>{{ genre.name }}</span>
                  <span class="shrink-0">{{ genre.hours | number: '1.0-1' }} h</span>
                </div>
                <div
                  class="mt-1 h-3 rounded-md bg-current"
                  [style.width.%]="(genre.hours / block.hours[0].hours) * 100"
                ></div>
              </li>
            }
          </ul>
        }
      }
    }
  `,
})
export class WrappedCardComponent {
  readonly card = input.required<WrappedCard>();
}

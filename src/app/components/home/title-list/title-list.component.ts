import { Component, computed, input, output } from '@angular/core';
import { ReadonlyItem } from '../../../models/item.model';
import { TitleRowComponent } from '../title-row/title-row.component';

const COLLAPSED_COUNT = 5;

@Component({
  selector: 'app-title-list',
  imports: [TitleRowComponent],
  host: { class: 'block border-t border-light-border dark:border-dark-border pt-6 mt-6' },
  template: `
    <h2 class="section-title">{{ heading() }}</h2>
    @if (items().length > 0) {
      <div class="card overflow-hidden">
        @for (item of shownItems(); track item.id) {
          <app-title-row
            [item]="item"
            [startLabel]="startLabel()"
            [disabled]="disabled()"
            (startTitle)="startTitle.emit(item.id)"
            (dropTitle)="dropTitle.emit(item.id)"
          />
        }
      </div>
      @if (canExpand()) {
        <button
          type="button"
          (click)="expandedChange.emit(!expanded())"
          [attr.aria-expanded]="expanded()"
          class="btn btn-sm mt-3"
        >
          {{ expanded() ? 'Show less' : 'Show all (' + items().length + ')' }}
        </button>
      }
    } @else {
      <p
        class="card p-6 text-center text-sm text-light-font-secondary dark:text-dark-font-secondary"
      >
        {{ emptyText() }}
      </p>
    }
  `,
})
export class TitleListComponent {
  readonly heading = input.required<string>();
  readonly emptyText = input.required<string>();
  readonly startLabel = input.required<string>();
  readonly items = input.required<readonly ReadonlyItem[]>();
  readonly expanded = input.required<boolean>();
  readonly disabled = input.required<boolean>();
  readonly expandedChange = output<boolean>();
  readonly startTitle = output<string>();
  readonly dropTitle = output<string>();

  protected readonly canExpand = computed(() => this.items().length > COLLAPSED_COUNT);
  protected readonly shownItems = computed(() =>
    this.expanded() ? this.items() : this.items().slice(0, COLLAPSED_COUNT),
  );
}

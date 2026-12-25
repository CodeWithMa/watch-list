import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-wrapped-months',
  template: `
    <div role="img" [attr.aria-label]="description()">
      <div class="flex h-36 items-end gap-1">
        @for (month of months(); track month.name) {
          <div
            class="min-w-0 flex-1 rounded-t bg-current"
            [class.opacity-35]="month.count < highest()"
            [style.height.%]="(month.count / highest()) * 100"
          ></div>
        }
      </div>
      <div class="flex gap-1 text-xs">
        @for (month of months(); track month.name) {
          <span class="min-w-0 flex-1 text-center">{{ month.name[0] }}</span>
        }
      </div>
    </div>
  `,
})
export class WrappedMonthsComponent {
  readonly counts = input.required<number[]>();

  protected readonly months = computed(() =>
    this.counts().map((count, month) => ({
      name: new Date(2000, month).toLocaleDateString('en-US', { month: 'long' }),
      count,
    })),
  );
  protected readonly highest = computed(() => Math.max(...this.counts()));
  protected readonly description = computed(() => {
    const watched = this.months().filter(({ count }) => count > 0);
    return `Watches per month: ${watched.map(({ name, count }) => `${name} ${count}`).join(', ')}`;
  });
}

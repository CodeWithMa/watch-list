import { Component, computed, input } from '@angular/core';
import { VIEWER_TYPE_DAYS, ViewerType } from '../../../domain/viewer-type';
import { describeViewerType } from './viewer-type-text';

@Component({
  selector: 'app-stats-viewer-type',
  template: `
    <div class="card p-5 text-center break-words">
      <p class="m-0 text-2xl font-semibold text-accent-primary">{{ text().name }}</p>
      <p class="m-0 mt-1 text-sm text-light-font-secondary dark:text-dark-font-secondary">
        {{ text().sentence }}
      </p>
      <p class="m-0 mt-3 text-sm font-medium text-light-font dark:text-dark-font">
        {{ text().numbers }}
      </p>
      <p class="m-0 mt-1 text-xs text-light-font-muted dark:text-dark-font-muted">
        Covers the last {{ periodDays }} days
      </p>
    </div>
  `,
})
export class StatsViewerTypeComponent {
  readonly viewerType = input.required<ViewerType>();
  readonly periodDays = VIEWER_TYPE_DAYS;
  readonly text = computed(() => describeViewerType(this.viewerType()));
}

import { DatePipe } from '@angular/common';
import { Component } from '@angular/core';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-about',
  imports: [DatePipe],
  template: `
    <h2 class="settings-heading">About</h2>
    <div class="settings-card">
      <p class="settings-row m-0 text-sm text-light-font-secondary dark:text-dark-font-secondary">
        <span>
          Watch List v{{ environment.appVersion }}
          @if (hasCommit) {
            (<a
              [href]="'https://github.com/CodeWithMa/watch-list/commit/' + environment.commitHash"
              target="_blank"
              rel="noopener noreferrer"
              class="underline hover:no-underline"
              >{{ shortHash }}</a
            >)
          } @else {
            ({{ shortHash }})
          }
          — Built
          @if (environment.buildDate !== 'unknown') {
            {{ environment.buildDate | date: 'medium' }}
          } @else {
            unknown
          }
        </span>
      </p>
    </div>
  `,
})
export class AboutComponent {
  protected readonly environment = environment;
  protected readonly hasCommit = !!environment.commitHash && environment.commitHash !== 'unknown';
  protected readonly shortHash = environment.commitHash?.substring(0, 7) ?? 'unknown';
}

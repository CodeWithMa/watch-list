import { Component, computed, input } from '@angular/core';
import { VIEWER_TYPE_DAYS, ViewerType } from '../../../domain/viewer-type';

type FoundType = Extract<ViewerType, { kind: 'type' }>;
type When = NonNullable<FoundType['when']>;

const WHEN_LABELS: Record<When['name'], string> = {
  Nocturnal: 'between 22:00 and 05:00',
  'Early Bird': 'between 05:00 and 12:00',
  Weekend: 'on weekends',
};

const SENTENCES: Record<FoundType['how']['name'], string> = {
  Binger: '"Just one more episode" is never just one.',
  Juggler: 'You keep more plots in the air than a soap opera.',
  Loyalist: 'One series at a time, and it gets your full attention.',
  Explorer: 'The next pilot is always calling your name.',
  Regular: 'A bit of everything, and no label sticks.',
};

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function describeHow(how: FoundType['how']) {
  switch (how.name) {
    case 'Binger':
      return `${how.binges} of ${plural(how.sittings, 'sitting', 'sittings')} had 3 or more episodes of one title`;
    case 'Explorer':
      return `${how.discoveries} of ${how.watches} watches were a movie or a first episode`;
    case 'Regular':
      return `${how.watches} episodes or movies on ${how.days} days`;
    default:
      return `${how.seriesPerWeek} series in a typical week`;
  }
}

function describe(viewerType: ViewerType) {
  if (viewerType.kind === 'type') {
    const { when, how } = viewerType;
    return {
      name: when ? `${when.name} ${how.name}` : how.name,
      sentence: SENTENCES[how.name],
      numbers: [
        ...(when ? [`${Math.round(when.percent)}% ${WHEN_LABELS[when.name]}`] : []),
        describeHow(how),
      ].join(' · '),
    };
  }
  const watches = viewerType.watches.needed - viewerType.watches.count;
  const days = viewerType.days.needed - viewerType.days.count;
  return {
    name: 'Still a mystery',
    sentence: 'Keep watching to find out your viewer type.',
    numbers: `Still missing: ${[
      ...(watches > 0 ? [plural(watches, 'more episode or movie', 'more episodes or movies')] : []),
      ...(days > 0 ? [plural(days, 'more day of watching', 'more days of watching')] : []),
    ].join(' and ')}`,
  };
}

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
  readonly text = computed(() => describe(this.viewerType()));
}

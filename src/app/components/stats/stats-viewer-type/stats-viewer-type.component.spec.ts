import { TestBed } from '@angular/core/testing';
import { ViewerType } from '../../../domain/viewer-type';
import { StatsViewerTypeComponent } from './stats-viewer-type.component';

type FoundType = Extract<ViewerType, { kind: 'type' }>;

function lines(viewerType: ViewerType) {
  const fixture = TestBed.createComponent(StatsViewerTypeComponent);
  fixture.componentRef.setInput('viewerType', viewerType);
  fixture.detectChanges();
  const card = fixture.nativeElement as HTMLElement;
  return [...card.querySelectorAll('p')].map((line) => line.textContent?.trim());
}

describe('StatsViewerTypeComponent', () => {
  it('shows the name, a sentence, the numbers and the period', () => {
    expect(
      lines({
        kind: 'type',
        when: { name: 'Nocturnal', percent: 52.4, score: 1.31 },
        how: { name: 'Juggler', seriesPerWeek: 5, score: 1.25 },
      }),
    ).toEqual([
      'Nocturnal Juggler',
      'You keep more plots in the air than a soap opera.',
      '52% between 22:00 and 05:00 · 5 series in a typical week',
      'Covers the last 90 days',
    ]);
  });

  it.each<[FoundType['when'], FoundType['how'], string, string]>([
    [
      { name: 'Early Bird', percent: 40, score: 1 },
      { name: 'Juggler', seriesPerWeek: 4.5, score: 1.125 },
      'Early Bird Juggler',
      '40% between 05:00 and 12:00 · 4.5 series in a typical week',
    ],
    [
      { name: 'Weekend', percent: 60, score: 1 },
      { name: 'Binger', binges: 4, sittings: 12, score: 1 },
      'Weekend Binger',
      '60% on weekends · 4 of 12 sittings had 3 or more episodes of one title',
    ],
    [
      undefined,
      { name: 'Binger', binges: 1, sittings: 1, score: 3 },
      'Binger',
      '1 of 1 sitting had 3 or more episodes of one title',
    ],
    [
      undefined,
      { name: 'Explorer', discoveries: 8, watches: 24, score: 1 },
      'Explorer',
      '8 of 24 watches were a movie or a first episode',
    ],
    [undefined, { name: 'Loyalist', seriesPerWeek: 1 }, 'Loyalist', '1 series in a typical week'],
    [
      undefined,
      { name: 'Regular', watches: 24, days: 9 },
      'Regular',
      '24 episodes or movies on 9 days',
    ],
  ])('explains the type %#', (when, how, name, numbers) => {
    const text = lines({ kind: 'type', when, how });

    expect([text[0], text[2]]).toEqual([name, numbers]);
  });

  it.each([
    [8, 4, 'Still missing: 12 more episodes or movies and 3 more days of watching'],
    [19, 7, 'Still missing: 1 more episode or movie'],
    [25, 6, 'Still missing: 1 more day of watching'],
  ])('says what is missing after %i watches on %i days', (watches, days, missing) => {
    expect(
      lines({
        kind: 'not-enough-data',
        watches: { count: watches, needed: 20 },
        days: { count: days, needed: 7 },
      }),
    ).toEqual([
      'Still a mystery',
      'Keep watching to find out your viewer type.',
      missing,
      'Covers the last 90 days',
    ]);
  });
});

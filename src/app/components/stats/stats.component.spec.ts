import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Item } from '../../models/item.model';
import { WatchListService } from '../../services/watch-list.service';
import { StatsComponent } from './stats.component';

describe('StatsComponent recommendations', () => {
  function recommendationSection(watchHistory: Item['watchHistory']) {
    const item: Item = {
      id: 'a',
      type: 'series',
      status: 'paused',
      title: 'A',
      groupId: 'ungrouped',
      createdAt: '2026-01-01',
      isAdult: false,
      watchHistory,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: WatchListService, useValue: { items: signal([item]), history: signal([]) } },
      ],
    });
    const fixture = TestBed.createComponent(StatsComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    return [...page.querySelectorAll('section')].find(
      (section) => section.querySelector('h2')?.textContent?.trim() === 'Recommendations',
    );
  }

  it('shows the hit rate and the outcome counts', () => {
    const section = recommendationSection([
      { date: '2026-01-02', recommendedId: 'a' },
      { date: '2026-01-03', recommendedId: 'a' },
      { date: '2026-01-04', recommendedId: 'b' },
    ]);
    const tiles = [...section!.querySelectorAll('.card')].map((tile) =>
      [...tile.children].map((line) => line.textContent?.trim()),
    );

    expect(tiles).toEqual([
      ['67%', 'Hit Rate'],
      ['2', 'Followed'],
      ['1', 'Dodged'],
      ['0', 'Rejected'],
    ]);
  });

  it('hides the section while no recommendation was followed, dodged or rejected', () => {
    expect(recommendationSection([{ date: '2026-01-02', recommendedId: 'b' }])).toBeUndefined();
  });
});

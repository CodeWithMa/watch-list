import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { of } from 'rxjs';
import { createDefaultStorageData } from '../domain/storage-schema';
import { Item } from '../models/item.model';
import { StorageService } from '../services/storage.service';
import { replaceCollection } from '../services/storage.test-utils';
import { HomeComponent } from './home/home.component';
import { ItemViewComponent } from './item-view/item-view.component';
import { StatsComponent } from './stats/stats.component';
import { WatchHistoryComponent } from './watch-history/watch-history.component';

describe('Type labels across screens', () => {
  async function render(component: Type<unknown>, type: Item['type'], status: Item['status']) {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'item' })),
            queryParamMap: of(convertToParamMap({})),
          },
        },
      ],
    });
    const storage = TestBed.inject(StorageService);
    await storage.initialize();
    await replaceCollection(storage, {
      ...createDefaultStorageData(),
      items: {
        item: {
          id: 'item',
          title: 'Quiet Meridian',
          type,
          status,
          groupId: 'ungrouped',
          createdAt: '2026-01-01',
          isAdult: false,
          watchHistory: [{ date: '2026-01-02' }],
        },
      },
    });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  describe.each([
    { type: 'series', label: 'Series' },
    { type: 'movie', label: 'Movie' },
    { type: 'ova', label: 'OVA' },
    { type: 'ona', label: 'ONA' },
  ] as const)('$type', ({ type, label }) => {
    it.each([
      { name: 'the Home backlog', component: HomeComponent, status: 'not-started' },
      { name: 'the paused titles on Home', component: HomeComponent, status: 'paused' },
      { name: 'History', component: WatchHistoryComponent, status: 'paused' },
      { name: 'Stats', component: StatsComponent, status: 'paused' },
    ] as const)(`is written "${label}" in $name`, async ({ component, status }) => {
      const root = await render(component, type, status);
      const link = root.querySelector('a[href="/items/item"]')!;

      expect(link.nextElementSibling!.textContent).toBe(label);
    });

    it(`is written "${label}" on the item page`, async () => {
      const root = await render(ItemViewComponent, type, 'paused');
      const term = [...root.querySelectorAll('dt')].find((dt) => dt.textContent === 'Type')!;

      expect(term.nextElementSibling!.textContent).toBe(label);
    });
  });
});

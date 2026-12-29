import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { IDBFactory } from 'fake-indexeddb';
import { appConfig } from './app.config';
import { createDefaultStorageData } from './domain/storage-schema';
import { Item } from './models/item.model';
import { ProviderSettingsService } from './services/provider-settings.service';
import { StorageService } from './services/storage.service';
import { replaceCollection } from './services/storage.test-utils';

describe('Page titles', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
    localStorage.removeItem('suggestionProviders');
  });
  afterEach(() => localStorage.removeItem('suggestionProviders'));

  function createItem(id: string, title: string, isAdult: boolean): Item {
    return {
      id,
      title,
      type: 'movie',
      groupId: 'ungrouped',
      status: 'not-started',
      isAdult,
      createdAt: '2026-01-01',
      watchHistory: [],
    };
  }

  async function startApp() {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    await TestBed.inject(ApplicationInitStatus).donePromise;
  }

  async function setup() {
    await startApp();
    await replaceCollection(TestBed.inject(StorageService), {
      ...createDefaultStorageData(),
      items: {
        regular: createItem('regular', 'Quiet Meridian', false),
        adult: createItem('adult', 'Velvet Static', true),
      },
    });
    return RouterTestingHarness.create();
  }

  it.each([
    ['/items', 'Items · Watch List'],
    ['/items/add', 'Add Item · Watch List'],
    ['/items/regular', 'Quiet Meridian · Watch List'],
    ['/items/regular/edit', 'Quiet Meridian · Watch List'],
    ['/items/missing', 'Item · Watch List'],
    ['/groups', 'Groups · Watch List'],
    ['/history', 'History · Watch List'],
    ['/stats', 'Stats · Watch List'],
    ['/stats/wrapped/2026', 'Wrapped · Watch List'],
    ['/settings', 'Settings · Watch List'],
  ])('names %s "%s" and Home "Watch List"', async (path, title) => {
    const harness = await setup();

    await harness.navigateByUrl(path);
    expect(document.title).toBe(title);

    await harness.navigateByUrl('/');
    expect(document.title).toBe('Watch List');
  });

  it.each([
    { mode: 'blur', title: 'Item · Watch List' },
    { mode: 'hide', title: 'Item · Watch List' },
    { mode: 'show', title: 'Velvet Static · Watch List' },
  ] as const)('names an adult title "$title" under "$mode"', async ({ mode, title }) => {
    const harness = await setup();
    TestBed.inject(ProviderSettingsService).setAdultDisplayMode(mode);

    await harness.navigateByUrl('/items/adult');
    expect(document.title).toBe(title);

    await harness.navigateByUrl('/items/adult/edit');
    expect(document.title).toBe(title);
  });

  it('opens an item link as "Item" while the collection cannot be read', async () => {
    const newerDatabase = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('watch-list', 99);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    newerDatabase.close();
    await startApp();
    expect(TestBed.inject(StorageService).getDatabaseErrorSignal()()).not.toBeNull();

    await RouterTestingHarness.create('/items/regular');

    expect(TestBed.inject(Router).url).toBe('/items/regular');
    expect(document.title).toBe('Item · Watch List');
  });
});

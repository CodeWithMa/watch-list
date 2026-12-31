import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { Subject, firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, vi } from 'vitest';
import { createDefaultStorageData } from '../../domain/storage-schema';
import { StorageService } from '../../services/storage.service';
import { removeBrowserStorage, stubBrowserStorage } from '../../services/storage.test-utils';
import { DataManagementComponent } from './data-management.component';

const PROTECTED = 'Your data is protected from automatic deletion';
const NOT_PROTECTED = 'Your data is not protected from automatic deletion';
const PROTECTION_UNKNOWN = 'It is not known whether your data is protected';
const USAGE_UNKNOWN = 'It is not known how much space Watch List uses';

describe('storage status in Data Management', () => {
  beforeEach(async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
    await TestBed.inject(StorageService).initialize();
  });

  afterEach(() => {
    removeBrowserStorage();
    vi.restoreAllMocks();
  });

  function openDataManagement() {
    const fixture = TestBed.createComponent(DataManagementComponent);
    const root = fixture.nativeElement as HTMLElement;
    const expectText = (...expected: string[]) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        const text = root.textContent.replace(/\s+/g, ' ');
        for (const part of expected) expect(text).toContain(part);
      });
    return { fixture, expectText };
  }

  it.each([
    [true, PROTECTED],
    [false, NOT_PROTECTED],
  ])('shows the reported protection (%s) and space used', async (persisted, protection) => {
    stubBrowserStorage({
      persisted: async () => persisted,
      estimate: async () => ({ usage: 12_300_000 }),
    });

    await openDataManagement().expectText(
      protection,
      'uses about 12 MB',
      'does not replace an export',
    );
  });

  it('shows small and empty storage as less than 1 MB', async () => {
    stubBrowserStorage({ estimate: async () => ({ usage: 0 }) });

    await openDataManagement().expectText('uses less than 1 MB');
  });

  it.each([
    ['navigator.storage is missing', removeBrowserStorage],
    [
      'the browser rejects or leaves out the values',
      () =>
        stubBrowserStorage({
          persisted: () => Promise.reject(new Error('Unavailable')),
          estimate: async () => ({}),
        }),
    ],
  ])('says that the values are not known when %s', async (_case, stub) => {
    stub();
    const { fixture, expectText } = openDataManagement();
    fixture.detectChanges();
    await fixture.whenStable();

    await expectText(PROTECTION_UNKNOWN, USAGE_UNKNOWN, 'does not replace an export');
  });

  it('says that changes are only in memory instead of protected when storage cannot be opened', async () => {
    stubBrowserStorage({
      persisted: async () => true,
      estimate: async () => ({ usage: 12_300_000 }),
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('Unavailable');
    });
    TestBed.resetTestingModule();
    await TestBed.inject(StorageService).initialize();
    const { fixture, expectText } = openDataManagement();

    await expectText('uses about 12 MB', 'only kept in memory and will be lost on reload');
    expect(fixture.nativeElement.textContent).not.toContain(PROTECTED);
  });

  it('updates once the request started by a save is granted', async () => {
    const answer = new Subject<boolean>();
    let usage = 2_000_000;
    stubBrowserStorage({
      persist: () => firstValueFrom(answer),
      persisted: async () => false,
      estimate: async () => ({ usage }),
    });
    const { expectText } = openDataManagement();
    await expectText(NOT_PROTECTED, 'uses about 2 MB');

    await TestBed.inject(StorageService).mutate(() => undefined);
    await expectText(NOT_PROTECTED);
    usage = 3_000_000;
    answer.next(true);

    await expectText(PROTECTED, 'uses about 3 MB');
  });

  it('shows a refused request as not protected even when the browser reports persisted data', async () => {
    stubBrowserStorage({
      persist: async () => false,
      persisted: async () => true,
      estimate: async () => ({ usage: 0 }),
    });
    const { expectText } = openDataManagement();
    await expectText(PROTECTED);

    await TestBed.inject(StorageService).mutate(() => undefined);

    await expectText(NOT_PROTECTED);
  });

  it('updates the space used after an import while the request is unanswered', async () => {
    let usage = 2_000_000;
    stubBrowserStorage({
      persist: () => new Promise(() => undefined),
      persisted: async () => false,
      estimate: async () => ({ usage }),
    });
    const { fixture, expectText } = openDataManagement();
    await expectText('uses about 2 MB');
    const file = new File([], 'collection.json');
    Object.defineProperty(file, 'text', {
      value: async () => JSON.stringify(createDefaultStorageData()),
    });
    fixture.componentInstance.pendingImportFile.set(file);

    usage = 40_000_000;
    await fixture.componentInstance.confirmImport();

    await expectText('Data imported successfully', 'uses about 40 MB');
  });
});

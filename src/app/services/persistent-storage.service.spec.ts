import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, vi } from 'vitest';
import { createDefaultStorageData } from '../domain/storage-schema';
import { CollectionStore } from './collection-store.service';
import { StorageService } from './storage.service';
import { openTab, removeBrowserStorage, stubBrowserStorage } from './storage.test-utils';

describe('persistent storage request', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() });
  });

  afterEach(() => {
    removeBrowserStorage();
    vi.restoreAllMocks();
  });

  async function openSession() {
    const tab = openTab();
    const storage = tab.get(StorageService);
    await storage.initialize();
    return { tab, storage };
  }

  function stubPersist(persist = vi.fn(async () => true)) {
    stubBrowserStorage({
      persist,
      persisted: async () => true,
      estimate: async () => ({ usage: 0 }),
    });
    return persist;
  }

  function addGroup(storage: StorageService, id: string) {
    return storage.mutate((draft) => {
      draft.groups[id] = { id, name: id, order: 1 };
    });
  }

  it('asks after the first save of a session, not on opening, and not again', async () => {
    const persist = stubPersist();
    const { storage } = await openSession();
    expect(persist).not.toHaveBeenCalled();

    await addGroup(storage, 'first');
    expect(persist).toHaveBeenCalledTimes(1);

    await addGroup(storage, 'second');
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('asks again after the first save of the next session when refused', async () => {
    const persist = stubPersist(vi.fn(async () => false));
    await addGroup((await openSession()).storage, 'first');

    const { storage } = await openSession();
    expect(persist).toHaveBeenCalledTimes(1);
    await addGroup(storage, 'second');
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('asks after an import', async () => {
    const persist = stubPersist();
    const { storage } = await openSession();

    await storage.importDataWithImages(createDefaultStorageData(), []);

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('asks after saving a poster', async () => {
    const persist = stubPersist();
    const { storage } = await openSession();
    storage.stageImage({ id: 'poster', blob: new Blob(['poster'], { type: 'image/png' }) });
    expect(persist).not.toHaveBeenCalled();

    await storage.mutateWithPoster(() => undefined, 'poster');

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('asks only once a save succeeds after a failed one', async () => {
    const persist = stubPersist();
    const { tab, storage } = await openSession();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(tab.get(CollectionStore), 'write').mockRejectedValueOnce(new Error('Disk full'));

    await expect(addGroup(storage, 'failed')).rejects.toThrow('Disk full');
    expect(persist).not.toHaveBeenCalled();

    await addGroup(storage, 'saved');
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('does not ask after a session-only save', async () => {
    const persist = stubPersist();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('Unavailable');
    });
    const { storage } = await openSession();

    await expect(addGroup(storage, 'temporary')).resolves.toMatchObject({
      durability: 'session-only',
    });

    expect(persist).not.toHaveBeenCalled();
  });

  it.each([
    ['refuses', () => stubPersist(vi.fn(async () => false))],
    ['rejects', () => stubPersist(vi.fn(() => Promise.reject(new Error('Denied'))))],
    ['never answers', () => stubPersist(vi.fn(() => new Promise<boolean>(() => undefined)))],
    ['has no persist()', () => stubBrowserStorage({})],
    ['has no navigator.storage', removeBrowserStorage],
  ])('saves the same when the browser %s', async (_case, stub) => {
    stub();
    const { storage } = await openSession();

    await expect(addGroup(storage, 'first')).resolves.toMatchObject({ durability: 'persistent' });
    await addGroup(storage, 'second');

    expect(storage.getSaveErrorSignal()()).toBeNull();
    const reopened = await openSession();
    expect(Object.keys(reopened.storage.getData().groups)).toEqual([
      'ungrouped',
      'first',
      'second',
    ]);
  });
});

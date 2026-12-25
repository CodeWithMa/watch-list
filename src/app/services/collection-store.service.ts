import { Injectable, inject } from '@angular/core';
import { StorageData } from '../models/storage.model';
import { StoredImage } from '../models/stored-image.model';
import { assertSupportedStorageVersion } from '../domain/storage-schema';
import {
  IMAGE_STORE_NAME,
  STORAGE_STORE_NAME,
  WatchListDatabase,
} from './watch-list-database.service';

const DATA_KEY = 'watch-list-data';
const REVISION_KEY = 'watch-list-revision';
const BACKUP_PREFIX = 'watch-list-data-backup-';
const BACKUP_LIMIT = 10;

export type PosterChange =
  | { kind: 'save'; image: StoredImage }
  | { kind: 'require'; id: string }
  | { kind: 'replace-all'; images: StoredImage[] };

export class CollectionConflictError extends Error {
  constructor(
    message = 'The collection changed in another tab or window. Refresh the collection, review the latest changes, and retry. Your changes were not saved.',
  ) {
    super(message);
    this.name = 'CollectionConflictError';
  }
}

@Injectable({ providedIn: 'root' })
export class CollectionStore {
  private readonly database = inject(WatchListDatabase);

  async load() {
    const { raw, revision } = await this.read(
      (store) => ({
        raw: store.get(DATA_KEY) as IDBRequest<unknown>,
        revision: store.get(REVISION_KEY) as IDBRequest<unknown>,
      }),
      'Failed to read collection',
    );
    return { raw: raw.result, revision: revision.result };
  }

  async write(data: StorageData, expectedRevision: unknown, posters?: PosterChange) {
    const writeData = () =>
      this.commit(
        [STORAGE_STORE_NAME],
        expectedRevision,
        (transaction) => putData(transaction, data),
        'Failed to write to IndexedDB',
      );
    if (!posters) return { revision: await writeData(), posterCleanupSkipped: false };
    try {
      const revision = await this.commit(
        [STORAGE_STORE_NAME, IMAGE_STORE_NAME],
        expectedRevision,
        (transaction, abort) =>
          changePosters(transaction, posters, abort, () => putData(transaction, data)),
        posters.kind === 'replace-all'
          ? 'Failed to import watch-list data'
          : 'Failed to save item and poster',
      );
      return { revision, posterCleanupSkipped: false };
    } catch (error) {
      const onlyCleanupFailed =
        error instanceof PosterStorageError &&
        posters.kind === 'replace-all' &&
        !posters.images.length;
      if (!onlyCleanupFailed) throw error;
      return { revision: await writeData(), posterCleanupSkipped: true };
    }
  }

  deletePosters(ids: string[], expectedRevision: unknown) {
    return this.commit(
      [STORAGE_STORE_NAME, IMAGE_STORE_NAME],
      expectedRevision,
      (transaction) => {
        for (const id of ids) transaction.objectStore(IMAGE_STORE_NAME).delete(id);
      },
      'Failed to remove unused poster',
    );
  }

  async backUp(raw: unknown) {
    const database = await this.database.open();
    const transaction = database.transaction(STORAGE_STORE_NAME, 'readwrite');
    transaction.objectStore(STORAGE_STORE_NAME).put(raw, `${BACKUP_PREFIX}${Date.now()}`);
    await completed(transaction, 'Failed to back up corrupted data');
    await this.pruneBackups();
  }

  async listBackups() {
    const keys = await this.read((store) => store.getAllKeys(), 'Failed to list backup keys');
    return keys.result
      .filter((key) => typeof key === 'string')
      .filter((key) => key.startsWith(BACKUP_PREFIX))
      .map((key) => ({ key, timestamp: new Date(Number(key.slice(BACKUP_PREFIX.length))) }))
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  async loadBackup(key: string) {
    if (!key.startsWith(BACKUP_PREFIX)) throw new Error('Invalid backup key');
    const backup = await this.read(
      (store) => store.get(key) as IDBRequest<unknown>,
      'IndexedDB read transaction aborted',
    );
    return backup.result;
  }

  private async read<T>(request: (store: IDBObjectStore) => T, abortMessage: string) {
    const database = await this.database.open();
    const transaction = database.transaction(STORAGE_STORE_NAME, 'readonly');
    const requested = request(transaction.objectStore(STORAGE_STORE_NAME));
    return new Promise<T>((resolve, reject) => {
      transaction.oncomplete = () => resolve(requested);
      transaction.onabort = () => reject(transaction.error ?? new Error(abortMessage));
    });
  }

  private async pruneBackups() {
    const outdated = (await this.listBackups()).slice(BACKUP_LIMIT);
    if (!outdated.length) return;
    const database = await this.database.open();
    const transaction = database.transaction(STORAGE_STORE_NAME, 'readwrite');
    for (const { key } of outdated) transaction.objectStore(STORAGE_STORE_NAME).delete(key);
    await completed(transaction, 'Failed to prune old backups');
  }

  private async commit(
    stores: string[],
    expectedRevision: unknown,
    change: (transaction: IDBTransaction, abort: (error: unknown) => void) => void,
    message: string,
  ) {
    const database = await this.database.open();
    let transaction: IDBTransaction;
    try {
      transaction = database.transaction(stores, 'readwrite');
    } catch (error) {
      throw stores.includes(IMAGE_STORE_NAME) ? new PosterStorageError(error) : error;
    }
    const nextRevision = crypto.randomUUID();
    let failure: unknown;
    const abort = (error: unknown) => {
      failure = error;
      transaction.abort();
    };
    const store = transaction.objectStore(STORAGE_STORE_NAME);
    const stored = store.get(DATA_KEY) as IDBRequest<unknown>;
    const revision = store.get(REVISION_KEY) as IDBRequest<unknown>;
    revision.onsuccess = () => {
      try {
        const accessError = this.database.getAccessErrorSignal()();
        if (accessError) throw accessError;
        assertSupportedStorageVersion(stored.result);
        if (revision.result !== expectedRevision) throw new CollectionConflictError();
        change(transaction, abort);
        store.put(nextRevision, REVISION_KEY);
      } catch (error) {
        abort(error);
      }
    };
    await completed(transaction, message, () => failure);
    return nextRevision;
  }
}

class PosterStorageError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : 'Poster cleanup unavailable', { cause });
    this.name = 'PosterStorageError';
  }
}

function putData(transaction: IDBTransaction, data: StorageData) {
  transaction.objectStore(STORAGE_STORE_NAME).put(data, DATA_KEY);
}

function changePosters(
  transaction: IDBTransaction,
  change: PosterChange,
  abort: (error: unknown) => void,
  save: () => void,
) {
  if (change.kind === 'replace-all') {
    save();
    let store: IDBObjectStore;
    try {
      store = transaction.objectStore(IMAGE_STORE_NAME);
      const clear = store.clear();
      clear.onerror = (event) => {
        event.preventDefault();
        abort(new PosterStorageError(clear.error));
      };
    } catch (error) {
      throw new PosterStorageError(error);
    }
    for (const image of change.images) store.put(image);
    return;
  }
  const store = transaction.objectStore(IMAGE_STORE_NAME);
  if (change.kind === 'save') {
    store.put(change.image);
    save();
    return;
  }
  const existing = store.get(change.id) as IDBRequest<unknown>;
  existing.onsuccess = () => {
    try {
      if (!existing.result)
        throw new Error('The selected poster is no longer available. Choose it again and retry.');
      save();
    } catch (error) {
      abort(error);
    }
  };
}

function completed(
  transaction: IDBTransaction,
  message: string,
  failure: () => unknown = () => undefined,
) {
  return new Promise<void>((resolve, reject) => {
    const fail = () => reject(failure() ?? transaction.error ?? new Error(message));
    transaction.oncomplete = () => resolve();
    transaction.onerror = fail;
    transaction.onabort = fail;
  });
}

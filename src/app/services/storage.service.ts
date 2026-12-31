import { Injectable, computed, inject, signal } from '@angular/core';
import { StorageData } from '../models/storage.model';
import { DeepReadonly, freezeReadModel } from '../models/readonly';
import {
  createDefaultStorageData,
  normalizeStorageData,
  UnsupportedSchemaVersionError,
} from '../domain/storage-schema';
import type { NormalizationReport } from '../domain/storage-schema';
import { StoredImage } from '../models/stored-image.model';
import { deleteUnavailablePosterIds } from '../domain/poster-references';
import { imagesInvalidated } from './image-invalidation';
import { WatchListDatabase, DatabaseAccessError } from './watch-list-database.service';
import { CollectionConflictError, CollectionStore, PosterChange } from './collection-store.service';
import { PersistentStorageService } from './persistent-storage.service';

type Persistence = 'unopened' | 'persistent' | 'session-only';

export interface MutationResult<T> {
  value: T;
  durability: Exclude<Persistence, 'unopened'>;
}

@Injectable({
  providedIn: 'root',
})
export class StorageService {
  private readonly databaseOwner = inject(WatchListDatabase);
  private readonly store = inject(CollectionStore);
  private readonly persistentStorage = inject(PersistentStorageService);
  private readonly initializationError = signal<DatabaseAccessError | null>(null);
  private readonly databaseError = computed(
    () => this.databaseOwner.getAccessErrorSignal()() ?? this.initializationError(),
  );
  private readonly data = signal<DeepReadonly<StorageData> | null>(null);
  private readonly accessibleData = computed(() =>
    this.loading() || this.databaseError() ? null : this.data(),
  );
  private readonly loading = signal(false);
  private readonly saveError = signal<string | null>(null);
  private readonly visibleSaveError = computed(() =>
    this.databaseError() ? null : this.saveError(),
  );
  private readonly persistence = signal<Persistence>('unopened');
  private readonly inMemorySession = computed(() => this.persistence() === 'session-only');
  private readonly conflict = signal(false);
  private readonly compatibilityError = signal<UnsupportedSchemaVersionError | null>(null);
  private revision: unknown;
  private sessionEdited = false;
  private readonly refreshing = signal(false);
  private importContext = Symbol();
  private initialization: Promise<void> | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private readonly provisionalImages = new Map<string, StoredImage>();

  initialize(): Promise<void> {
    const retryingAccess = this.databaseError()?.recovery === 'retry';
    if (retryingAccess && !this.loading()) this.initialization = null;
    if (!this.initialization) {
      this.loading.set(true);
      this.initializationError.set(null);
      const preserveSession =
        this.inMemorySession() && this.data() && (retryingAccess || this.sessionEdited);
      const initialization = preserveSession
        ? this.databaseOwner.open().then(() => undefined)
        : this.loadData();
      this.initialization = initialization
        .catch((error: unknown) => {
          if (this.compatibilityError()) return;
          this.initialization = null;
          const accessError = error instanceof DatabaseAccessError ? error : this.databaseError();
          if (accessError) {
            this.initializationError.set(accessError);
            return;
          }
          this.useInMemorySession();
          console.error('Storage initialization failed, falling back to in-memory session:', error);
          if (preserveSession) return;
          this.publish(createDefaultStorageData());
        })
        .finally(() => this.loading.set(false));
    }
    return this.initialization;
  }

  getDatabaseErrorSignal() {
    return this.databaseError;
  }

  getLoadingSignal() {
    return this.loading.asReadonly();
  }

  async mutate<T>(intent: (draft: StorageData) => T): Promise<MutationResult<T>> {
    return this.enqueueMutation(intent);
  }

  stageImage(image: StoredImage) {
    this.assertMutationReady();
    this.assertWritable();
    this.provisionalImages.set(image.id, image);
  }

  getProvisionalImage(id: string) {
    return this.provisionalImages.get(id);
  }

  discardProvisionalImage(id: string) {
    return this.provisionalImages.delete(id);
  }

  mutateWithPoster<T>(intent: (draft: StorageData) => T, posterId?: string) {
    if (!posterId) return this.enqueueMutation(intent);
    const image = this.provisionalImages.get(posterId);
    return this.enqueueMutation(intent, {
      posters: image ? { kind: 'save', image } : { kind: 'require', id: posterId },
    });
  }

  private async enqueueMutation<T>(
    intent: (draft: StorageData) => T,
    { posters, replacement }: { posters?: PosterChange; replacement?: StorageData } = {},
  ): Promise<MutationResult<T> & { posterCleanupSkipped?: boolean }> {
    this.assertMutationReady();
    let unusedPosters: string[] = [];
    const mutation = this.enqueue(async () => {
      if (this.conflict()) throw new CollectionConflictError();
      this.assertWritable();
      if (this.loading() || !this.data()) await this.initialize();
      this.assertWritable();
      const previous = this.data() ?? this.getReadModel();
      const draft = cloneStorageData(replacement ?? previous);
      const value = intent(draft);
      const updated = { ...validateSaveData(draft), lastModifiedAt: new Date().toISOString() };
      if (posters?.kind !== 'replace-all') unusedPosters = removedPosterIds(previous, updated);
      const posterCleanupSkipped = await this.save(updated, posters);
      if (
        posters?.kind === 'save' &&
        this.provisionalImages.get(posters.image.id) === posters.image
      )
        this.provisionalImages.delete(posters.image.id);
      if (posters && posters.kind !== 'require') imagesInvalidated.next();
      return {
        value,
        durability: this.inMemorySession() ? 'session-only' : 'persistent',
        ...(posterCleanupSkipped ? { posterCleanupSkipped } : {}),
      } as const;
    });
    const result = await mutation;
    if (result.durability === 'persistent') void this.persistentStorage.requestOnce();
    if (unusedPosters.length && !this.inMemorySession()) {
      await this.cleanupPosters(unusedPosters).catch((error: unknown) =>
        console.error('Failed to remove unused poster:', error),
      );
    }
    return result;
  }

  private enqueue<T>(task: () => Promise<T>, failureMessage?: string) {
    const result = this.writeQueue.then(task);
    this.writeQueue = result.then(
      () => undefined,
      (error: unknown) => this.reportSaveFailure(error, failureMessage),
    );
    return result;
  }

  private async save(data: StorageData, posters?: PosterChange) {
    if (this.inMemorySession()) {
      assertNoPosters(posters);
      this.publish(data);
      this.sessionEdited = true;
      this.saveError.set(null);
      return false;
    }
    const { revision, posterCleanupSkipped } = await this.lockIfUnsupported(
      this.store.write(data, this.revision, posters),
    );
    this.publish(data, revision);
    this.saveError.set(null);
    return posterCleanupSkipped;
  }

  private async lockIfUnsupported<T>(write: Promise<T>) {
    try {
      return await write;
    } catch (error) {
      if (error instanceof UnsupportedSchemaVersionError) this.lock(error);
      throw error;
    }
  }

  captureImportContext() {
    this.assertMutationReady();
    return this.importContext;
  }

  async importDataWithImages(
    data: unknown,
    images: StoredImage[],
    expectedContext = this.importContext,
  ) {
    if (expectedContext !== this.importContext) {
      throw new CollectionConflictError(
        'The collection was refreshed while preparing this import. Review the latest collection and confirm the import again. No data was imported.',
      );
    }
    const normalized = normalizeStorageData(data);
    const availableIds = new Set(images.map((image) => image.id));
    const omittedPosterIds = deleteUnavailablePosterIds(normalized.data.items, availableIds);
    const result = await this.enqueueMutation(() => undefined, {
      replacement: normalized.data,
      posters: { kind: 'replace-all', images: images.map((image) => ({ ...image })) },
    });
    return {
      ...normalized,
      data: this.getData(),
      durability: result.durability,
      omittedPosterIds,
      ...(result.posterCleanupSkipped ? { posterCleanupSkipped: true } : {}),
    };
  }

  private cleanupPosters(ids: string[]) {
    const cleanup = this.writeQueue.then(async () => {
      if (this.conflict()) throw new CollectionConflictError();
      this.assertWritable();
      const owned = posterIds(this.data() ?? this.getReadModel());
      const unowned = ids.filter((id) => !owned.has(id));
      if (!unowned.length || this.inMemorySession()) return;
      this.revision = await this.lockIfUnsupported(
        this.store.deletePosters(unowned, this.revision),
      );
      for (const id of unowned) imagesInvalidated.next(id);
    });
    this.writeQueue = cleanup.catch(() => undefined);
    return cleanup;
  }

  getSaveErrorSignal() {
    return this.visibleSaveError;
  }

  getInMemorySessionSignal() {
    return this.inMemorySession;
  }

  getConflictSignal() {
    return this.conflict.asReadonly();
  }

  getRefreshingSignal() {
    return this.refreshing.asReadonly();
  }

  refresh(): Promise<void> {
    if (this.refreshing())
      return Promise.reject(new Error('The collection is already refreshing.'));
    this.refreshing.set(true);
    this.importContext = Symbol();
    return this.enqueue(async () => {
      try {
        this.assertWritable();
        if (this.persistence() !== 'persistent') {
          throw new Error('Session-only changes cannot be refreshed from shared storage.');
        }
        await this.loadData(false);
        this.assertWritable();
        this.conflict.set(false);
        this.saveError.set(null);
        imagesInvalidated.next();
      } finally {
        this.refreshing.set(false);
      }
    }, 'Failed to refresh collection:');
  }

  private assertMutationReady() {
    if (this.refreshing())
      throw new Error(
        'The collection is refreshing. Review the latest changes and retry when it finishes.',
      );
    if (this.conflict()) throw new CollectionConflictError();
  }

  getCompatibilityErrorSignal() {
    return this.compatibilityError.asReadonly();
  }

  getUnsupportedData() {
    const error = this.compatibilityError();
    if (!error) throw new Error('No incompatible collection is loaded');
    return structuredClone(error.data);
  }

  assertWritable() {
    const error = this.compatibilityError() ?? this.databaseError();
    if (error) throw error;
  }

  async getRecoveryBackups() {
    return this.persistence() === 'persistent' ? this.store.listBackups() : [];
  }

  async getRecoveryBackupByKey(key: string) {
    const backup =
      this.persistence() === 'persistent' ? await this.store.loadBackup(key) : undefined;
    if (backup === undefined) throw new Error('Recovery backup not found');
    return backup;
  }

  getData(): StorageData {
    return cloneStorageData(this.getReadModel());
  }

  private publish(data: StorageData, revision?: unknown) {
    this.revision = revision;
    this.data.set(freezeReadModel(data));
  }

  private reportSaveFailure(error: unknown, message = 'Failed to save watch-list data:') {
    if (error instanceof CollectionConflictError && this.data()) this.conflict.set(true);
    this.saveError.set(
      this.compatibilityError() ? null : error instanceof Error ? error.message : String(error),
    );
    console.error(message, error);
  }

  getDataSignal() {
    return this.accessibleData;
  }

  getItems() {
    return freezeReadModel(Object.values(this.getReadModel().items));
  }

  private getReadModel() {
    this.assertWritable();
    const data = this.accessibleData();
    if (!data) throw new Error('The collection is still opening. Please try again.');
    return data;
  }

  private async loadData(allowSessionFallback = true): Promise<void> {
    await this.databaseOwner.open();
    this.persistence.set('persistent');
    let data = createDefaultStorageData();
    try {
      const { raw, revision } = await this.store.load();
      const recovered = this.recover(raw);
      data = recovered.data;
      if (revision !== undefined && storageDataEqual(data, raw)) {
        this.publish(data, revision);
        return;
      }
      if (recovered.backup !== undefined) await this.store.backUp(recovered.backup);
      this.publish(data, (await this.store.write(data, revision)).revision);
    } catch (error) {
      if (error instanceof UnsupportedSchemaVersionError) {
        this.lock(error);
        return;
      }
      if (error instanceof CollectionConflictError) return this.loadData(allowSessionFallback);
      if (!allowSessionFallback || this.databaseError()) throw error;
      this.useInMemorySession();
      this.publish(data);
    }
  }

  private recover(raw: unknown) {
    if (raw === undefined) return { data: createDefaultStorageData() };
    try {
      const normalized = normalizeStorageData(raw);
      return { data: normalized.data, backup: requiresRecovery(normalized) ? raw : undefined };
    } catch (error) {
      if (error instanceof UnsupportedSchemaVersionError) throw error;
      console.error('Failed to load stored watch-list data:', error);
      return { data: createDefaultStorageData(), backup: raw };
    }
  }

  private useInMemorySession() {
    this.databaseOwner.close();
    this.persistence.set('session-only');
  }

  private lock(error: UnsupportedSchemaVersionError) {
    this.compatibilityError.set(error);
    this.data.set(null);
  }
}

function cloneStorageData(data: DeepReadonly<StorageData>): StorageData {
  return structuredClone(data) as StorageData;
}

function posterIds(data: DeepReadonly<StorageData>) {
  return new Set(Object.values(data.items).flatMap((item) => item.posterId || []));
}

function removedPosterIds(previous: DeepReadonly<StorageData>, updated: DeepReadonly<StorageData>) {
  const owned = posterIds(updated);
  return [...posterIds(previous)].filter((id) => !owned.has(id));
}

function assertNoPosters(posters?: PosterChange) {
  if (posters?.kind === 'replace-all') {
    if (posters.images.length)
      throw new Error(
        'Cannot import posters while persistent storage is unavailable. No data was imported.',
      );
  } else if (posters) {
    throw new Error('Cannot save a poster while persistent storage is unavailable. Please retry.');
  }
}

function validateSaveData(data: StorageData) {
  const normalized = normalizeStorageData(data);
  if (requiresRecovery(normalized)) {
    throw new Error('Invalid collection data. No changes were saved.');
  }
  return normalized.data;
}

function requiresRecovery(report: NormalizationReport) {
  const { groups, items } = report.dropped;
  return groups + items + report.repairedGroupReferences > 0;
}

function storageDataEqual(
  left: unknown,
  right: unknown,
  seen = new WeakMap<object, object>(),
): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') {
    return false;
  }
  if (left.constructor !== right.constructor) {
    return false;
  }

  const previousRight = seen.get(left);
  if (previousRight) {
    return previousRight === right;
  }
  seen.set(left, right);

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(rightRecord, key) &&
      storageDataEqual(leftRecord[key], rightRecord[key], seen),
  );
}

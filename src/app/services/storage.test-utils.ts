import { Injector } from '@angular/core';
import { StorageData } from '../models/storage.model';
import { BrowserSettingsStorage } from './browser-settings-storage.service';
import { CollectionStore } from './collection-store.service';
import { DiscussionSettingsService } from './discussion-settings.service';
import { ImageStorageService } from './image-storage.service';
import { ImportExportService } from './import-export.service';
import { PersistentStorageService } from './persistent-storage.service';
import { ProviderSettingsService } from './provider-settings.service';
import { StorageService } from './storage.service';
import { WatchListDatabase } from './watch-list-database.service';
import { WatchListService } from './watch-list.service';

export function openTab() {
  return Injector.create({
    providers: [
      StorageService,
      WatchListDatabase,
      CollectionStore,
      PersistentStorageService,
      ImageStorageService,
      WatchListService,
      ImportExportService,
      ProviderSettingsService,
      DiscussionSettingsService,
      BrowserSettingsStorage,
    ],
  });
}

export function replaceCollection(storage: StorageService, data: StorageData) {
  return storage.mutate((draft) => {
    Object.assign(draft, data);
  });
}

export function groupsOf(storage: StorageService) {
  return Object.values(storage.getData().groups).sort((a, b) => a.order - b.order);
}

export function stubBrowserStorage(storage: Partial<StorageManager>) {
  Object.defineProperty(navigator, 'storage', { configurable: true, value: storage });
}

export function removeBrowserStorage() {
  Reflect.deleteProperty(navigator, 'storage');
}

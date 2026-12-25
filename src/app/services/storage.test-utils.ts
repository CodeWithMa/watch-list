import { StorageData } from '../models/storage.model';
import { StorageService } from './storage.service';

export function replaceCollection(storage: StorageService, data: StorageData) {
  return storage.mutate((draft) => {
    Object.assign(draft, data);
  });
}

export function groupsOf(storage: StorageService) {
  return Object.values(storage.getData().groups).sort((a, b) => a.order - b.order);
}

import { Item, ItemType, WatchHistoryEntry } from './item.model';
import { Group } from './group.model';

export interface HistoryEntry extends WatchHistoryEntry {
  itemId: string;
  itemTitle: string;
  itemType: ItemType;
}

export interface StorageData {
  schemaVersion: number;
  lastModifiedAt: string;
  groups: Record<string, Group>;
  items: Record<string, Item>;
}

export const CURRENT_SCHEMA_VERSION = 13;

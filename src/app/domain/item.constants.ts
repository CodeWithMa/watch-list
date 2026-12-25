import { ItemStatus, ItemType } from '../models/item.model';
import { ItemStatusSchema, ItemTypeSchema } from './item-schema';

export const ITEM_TYPES = ItemTypeSchema.options;
export const ITEM_STATUSES = ItemStatusSchema.options;

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  series: 'Series',
  movie: 'Movie',
  ova: 'OVA',
  ona: 'ONA',
};

export function isEpisodicType(type: ItemType) {
  return type !== 'movie';
}

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  'not-started': 'Not Started',
  'in-progress': 'In Progress',
  paused: 'Paused',
  completed: 'Completed',
  dropped: 'Dropped',
};

export const DEFAULT_GROUP_ID = 'ungrouped';

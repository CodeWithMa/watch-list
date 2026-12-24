import { Item, ItemStatus } from '../models/item.model';

export function recordStatusChange(item: Item, previousStatus: ItemStatus, date: string) {
  if (item.status === previousStatus) return;
  item.statusHistory = [...(item.statusHistory ?? []), { status: item.status, date }];
}

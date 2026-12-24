import { Item, ItemStatus } from '../models/item.model';

export function recordStatusChange(
  item: Item,
  previousStatus: ItemStatus,
  date: string,
  wasRecommended: boolean,
) {
  const { status } = item;
  if (status === previousStatus) return;
  const rejected = wasRecommended && (status === 'paused' || status === 'dropped');
  item.statusHistory = [
    ...(item.statusHistory ?? []),
    { status, date, ...(rejected && { recommended: true }) },
  ];
}

import { isEpisodicType } from '../domain/item.constants';
import { ReadonlyItem } from '../models/item.model';

export function runtimeLabel({ type, details }: Pick<ReadonlyItem, 'type' | 'details'>) {
  if (!details?.runtimeMinutes) return null;
  const hours = Math.floor(details.runtimeMinutes / 60);
  const minutes = details.runtimeMinutes % 60;
  const duration = [hours && `${hours} h`, minutes && `${minutes} min`].filter(Boolean).join(' ');
  return isEpisodicType(type) ? `${duration} per episode` : duration;
}

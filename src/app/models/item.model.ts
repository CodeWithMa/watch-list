import type { z } from 'zod';
import type * as schema from '../domain/item-schema';
import { DeepReadonly } from './readonly';

export type ItemType = z.infer<typeof schema.ItemTypeSchema>;
export type ItemStatus = z.infer<typeof schema.ItemStatusSchema>;
export type SuggestionSource = z.infer<typeof schema.SuggestionSourceSchema>;
export type SeasonInfo = z.infer<typeof schema.SeasonInfoSchema>;
export type SeriesProgress = z.infer<typeof schema.SeriesProgressSchema>;
export type WatchHistoryEntry = z.infer<typeof schema.WatchHistoryEntrySchema>;
export type ItemDetails = z.infer<typeof schema.ItemDetailsSchema>;
export type Item = z.infer<typeof schema.ItemSchema>;
export type ReadonlyItem = DeepReadonly<Item>;

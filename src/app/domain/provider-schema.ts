import { z } from 'zod';
import { ItemType } from '../models/item.model';
import { ITEM_TYPES } from './item.constants';

export const PositiveIntegerSchema = z.number().int().positive();
export const TextSchema = z.string().trim().min(1);
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function optional<T extends z.ZodType>(schema: T) {
  return schema.optional().catch(undefined);
}

export function listOfValid<T extends z.ZodType>(schema: T) {
  return z.array(z.unknown()).transform((values) =>
    values.flatMap((value) => {
      const parsed = schema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }),
  );
}

export const GenresSchema = listOfValid(
  z.union([TextSchema, z.object({ name: TextSchema }).transform(({ name }) => name)]),
).catch([]);

export function itemTypeSchema(types: Record<string, ItemType>) {
  return z
    .string()
    .transform((type) => types[type])
    .pipe(z.enum(ITEM_TYPES));
}

export function singleSeasonDetails({
  episodes,
  airDate,
  runtimeMinutes,
  genres,
}: {
  episodes?: number;
  airDate?: string;
  runtimeMinutes?: number;
  genres: string[];
}) {
  const season = { seasonNumber: 1, totalEpisodes: episodes, firstEpisodeAirDate: airDate };
  return { seasons: episodes || airDate ? [season] : [], runtimeMinutes, genres };
}

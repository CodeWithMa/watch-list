import { z } from 'zod';

const PositiveIntegerSchema = z.number().int().positive();
export const ItemTypeSchema = z.enum(['series', 'movie', 'ova', 'ona']);
const NonblankStringSchema = z.string().refine((value) => value.trim().length > 0);
const DateSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true, local: true })]);

export const SeasonInfoSchema = z.object({
  seasonNumber: PositiveIntegerSchema,
  totalEpisodes: PositiveIntegerSchema.optional(),
  snoozeCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  firstEpisodeAirDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const SeriesProgressSchema = z
  .object({
    season: PositiveIntegerSchema,
    episode: PositiveIntegerSchema,
    seasons: z.array(SeasonInfoSchema),
  })
  .refine(
    (data) => {
      const seen = new Set<number>();
      return data.seasons.every((s) => {
        if (seen.has(s.seasonNumber)) return false;
        seen.add(s.seasonNumber);
        return true;
      });
    },
    { message: 'Duplicate season numbers in seasons array' },
  );

export const WatchHistoryEntrySchema = z.object({
  date: DateSchema,
  season: PositiveIntegerSchema.optional(),
  episode: PositiveIntegerSchema.optional(),
  recommendedId: NonblankStringSchema.optional(),
});

export const ItemStatusSchema = z.enum([
  'not-started',
  'in-progress',
  'paused',
  'completed',
  'dropped',
]);

const StatusChangeSchema = z.object({
  status: ItemStatusSchema,
  date: DateSchema,
  recommended: z.literal(true).optional(),
});

export const SuggestionSourceSchema = z.enum(['tmdb', 'jikan', 'anilist']);

export const ItemDetailsSchema = z.object({
  source: SuggestionSourceSchema,
  id: PositiveIntegerSchema,
  year: z.number().int().optional(),
  runtimeMinutes: PositiveIntegerSchema.optional(),
  genres: z.array(NonblankStringSchema),
});

const AvailabilityDeferralSchema = z.object({
  season: PositiveIntegerSchema,
  episode: PositiveIntegerSchema,
  until: z.iso.datetime({ offset: true }),
});

export const ItemSchema = z.object({
  id: NonblankStringSchema,
  type: ItemTypeSchema,
  title: NonblankStringSchema,
  groupId: z.string(),
  status: ItemStatusSchema,
  progress: SeriesProgressSchema.optional(),
  availabilityDeferral: AvailabilityDeferralSchema.optional(),
  watchHistory: z.array(WatchHistoryEntrySchema),
  statusHistory: z.array(StatusChangeSchema).optional(),
  createdAt: DateSchema,
  posterId: z.string().optional(),
  isAdult: z.boolean(),
  details: ItemDetailsSchema.optional(),
});

export const GroupSchema = z.object({
  id: NonblankStringSchema,
  name: z.string(),
  order: z.number(),
});

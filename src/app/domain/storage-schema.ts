import { z } from 'zod';
import { DEFAULT_GROUP_ID } from './item.constants';
import { CURRENT_SCHEMA_VERSION, StorageData } from '../models/storage.model';
import { Group } from '../models/group.model';
import { Item } from '../models/item.model';

const PositiveIntegerSchema = z.number().int().positive();
const ItemTypeSchema = z.enum(['series', 'movie', 'ova', 'ona']);
const NonblankStringSchema = z.string().refine((value) => value.trim().length > 0);
const DateSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true, local: true })]);

const SeasonInfoSchema = z.object({
  seasonNumber: PositiveIntegerSchema,
  totalEpisodes: PositiveIntegerSchema.optional(),
  snoozeCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  firstEpisodeAirDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const SeriesProgressSchema = z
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

const WatchHistoryEntrySchema = z.object({
  date: DateSchema,
  season: PositiveIntegerSchema.optional(),
  episode: PositiveIntegerSchema.optional(),
  recommendedId: NonblankStringSchema.optional(),
});

const ItemStatusSchema = z.enum(['not-started', 'in-progress', 'paused', 'completed', 'dropped']);

const StatusChangeSchema = z.object({
  status: ItemStatusSchema,
  date: DateSchema,
  recommended: z.literal(true).optional(),
});

const ItemDetailsSchema = z.object({
  source: z.enum(['tmdb', 'jikan', 'anilist']),
  id: PositiveIntegerSchema,
  year: z.number().int().optional(),
  runtimeMinutes: PositiveIntegerSchema.optional(),
  genres: z.array(NonblankStringSchema),
});

const ItemSchema = z.object({
  id: NonblankStringSchema,
  type: ItemTypeSchema,
  title: NonblankStringSchema,
  groupId: z.string(),
  status: ItemStatusSchema,
  progress: SeriesProgressSchema.optional(),
  availabilityDeferral: z
    .object({
      season: PositiveIntegerSchema,
      episode: PositiveIntegerSchema,
      until: z.iso.datetime({ offset: true }),
    })
    .optional(),
  watchHistory: z.array(WatchHistoryEntrySchema),
  statusHistory: z.array(StatusChangeSchema).optional(),
  createdAt: DateSchema,
  posterId: z.string().optional(),
  isAdult: z.boolean(),
  details: ItemDetailsSchema.optional(),
});

const GroupSchema = z.object({
  id: NonblankStringSchema,
  name: z.string(),
  order: z.number(),
});

// external: z.record discards __proto__ before recovery can count it.
const UntrustedRecordsSchema = z.custom<Record<string, unknown>>(isRecord);
const StorageEnvelopeSchema = z.object({
  schemaVersion: z.number().int().nonnegative(),
  lastModifiedAt: z.string(),
  groups: UntrustedRecordsSchema,
  items: UntrustedRecordsSchema,
});
type StorageEnvelope = z.infer<typeof StorageEnvelopeSchema>;

export function createDefaultStorageData(): StorageData {
  const now = new Date().toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    lastModifiedAt: now,
    groups: {
      [DEFAULT_GROUP_ID]: {
        id: DEFAULT_GROUP_ID,
        name: 'Ungrouped',
        order: 0,
      },
    },
    items: {},
  };
}

export interface DroppedRecords {
  groups: number;
  items: number;
}

export interface NormalizationReport {
  dropped: DroppedRecords;
  repairedGroupReferences: number;
}

export interface NormalizationResult extends NormalizationReport {
  data: StorageData;
}

export class UnsupportedSchemaVersionError extends Error {
  constructor(readonly version: number) {
    super(
      `This collection uses data version ${version}, but this app supports up to ${CURRENT_SCHEMA_VERSION}. ` +
        'Open it with a newer version of Watch List. No data was changed.',
    );
    this.name = 'UnsupportedSchemaVersionError';
  }
}

export function assertSupportedStorageVersion(data: unknown) {
  if (
    isRecord(data) &&
    typeof data['schemaVersion'] === 'number' &&
    Number.isFinite(data['schemaVersion']) &&
    data['schemaVersion'] > CURRENT_SCHEMA_VERSION
  ) {
    throw new UnsupportedSchemaVersionError(data['schemaVersion']);
  }
}

export function normalizeStorageData(data: unknown): NormalizationResult {
  assertSupportedStorageVersion(data);
  const envelope = StorageEnvelopeSchema.safeParse(data);
  if (!envelope.success) {
    throw new Error('Invalid data format');
  }

  return quarantineInvalidRecords(migrateStorageData(envelope.data));
}

function quarantineInvalidRecords(data: StorageEnvelope): NormalizationResult {
  const inputItemCount = Object.keys(data.items).length;

  const groups = new Map<string, Group>();
  let droppedGroups = 0;
  for (const [id, group] of Object.entries(data.groups)) {
    const parsed = GroupSchema.safeParse(group);
    if (parsed.success && parsed.data.id === id) {
      groups.set(id, parsed.data);
    } else {
      droppedGroups++;
    }
  }

  const items = new Map<string, Item>();
  let droppedItems = 0;
  for (const [id, item] of Object.entries(data.items)) {
    const parsed = ItemSchema.safeParse(item);
    if (parsed.success && parsed.data.id === id) {
      items.set(id, parsed.data);
    } else {
      droppedItems++;
    }
  }

  if (inputItemCount > 0 && items.size === 0) {
    throw new Error('Invalid migrated data');
  }

  if (!groups.has(DEFAULT_GROUP_ID)) {
    groups.set(DEFAULT_GROUP_ID, createDefaultStorageData().groups[DEFAULT_GROUP_ID]);
  }

  let repairedGroupReferences = 0;
  for (const item of items.values()) {
    if (!groups.has(item.groupId)) {
      item.groupId = DEFAULT_GROUP_ID;
      repairedGroupReferences++;
    }
  }

  if (droppedGroups + droppedItems > 0) {
    console.warn(
      `Dropped ${droppedItems} invalid item(s), ${droppedGroups} invalid group(s) during storage normalization.`,
    );
  }

  return {
    data: {
      ...data,
      groups: Object.fromEntries(groups),
      items: Object.fromEntries(items),
    },
    dropped: { groups: droppedGroups, items: droppedItems },
    repairedGroupReferences,
  };
}

function migrateStorageData(data: StorageEnvelope) {
  const migrated = structuredClone(data);
  const itemRecords = () => Object.values(migrated.items).filter(isRecord);

  if (migrated.schemaVersion < 3) {
    for (const item of itemRecords()) {
      if (item['type'] === 'series' && isRecord(item['progress'])) {
        const progress = item['progress'];
        if (progress['totalEpisodes'] !== undefined) {
          progress['seasons'] = [
            {
              seasonNumber: progress['season'],
              totalEpisodes: progress['totalEpisodes'],
            },
          ];
          delete progress['totalEpisodes'];
        } else if (progress['seasons'] === undefined) {
          progress['seasons'] = [];
        }
        delete progress['totalSeasons'];
      }
    }
    migrated.schemaVersion = 3;
  }

  if (migrated.schemaVersion < 4) {
    migrated.schemaVersion = 4;
  }

  if (migrated.schemaVersion < 5) {
    for (const item of itemRecords()) {
      if (!('posterPath' in item)) {
        Object.assign(item, { posterPath: undefined });
      }
    }
    migrated.schemaVersion = 5;
  }

  if (migrated.schemaVersion < 6) {
    for (const item of itemRecords()) {
      delete item['posterPath'];
    }
    migrated.schemaVersion = 6;
  }

  if (migrated.schemaVersion < 7) {
    migrated.schemaVersion = 7;
  }

  if (migrated.schemaVersion < 8) {
    migrated.schemaVersion = 8;
  }

  if (migrated.schemaVersion < 9) {
    for (const item of itemRecords()) {
      if (typeof item['isAdult'] !== 'boolean') {
        item['isAdult'] = false;
      }
    }
    migrated.schemaVersion = 9;
  }

  if (migrated.schemaVersion < 10) {
    migrated.schemaVersion = 10;
  }

  if (migrated.schemaVersion < 11) {
    migrated.schemaVersion = 11;
  }

  if (migrated.schemaVersion < 12) {
    migrated.schemaVersion = 12;
  }

  if (migrated.schemaVersion < 13) {
    migrated.schemaVersion = 13;
  }

  if (migrated.schemaVersion < 14) {
    migrated.schemaVersion = 14;
  }

  if (migrated.schemaVersion < 15) {
    migrated.schemaVersion = 15;
  }

  return migrated;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

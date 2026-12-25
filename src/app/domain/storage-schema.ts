import { z } from 'zod';
import { DEFAULT_GROUP_ID } from './item.constants';
import { GroupSchema, ItemSchema } from './item-schema';
import { CURRENT_SCHEMA_VERSION, StorageData } from '../models/storage.model';
import { Group } from '../models/group.model';
import { Item } from '../models/item.model';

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
  constructor(
    readonly version: number,
    readonly data: unknown,
  ) {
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
    throw new UnsupportedSchemaVersionError(data['schemaVersion'], data);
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
  }

  if (migrated.schemaVersion < 6) {
    for (const item of itemRecords()) {
      delete item['posterPath'];
    }
  }

  if (migrated.schemaVersion < 9) {
    for (const item of itemRecords()) {
      if (typeof item['isAdult'] !== 'boolean') {
        item['isAdult'] = false;
      }
    }
  }

  migrated.schemaVersion = CURRENT_SCHEMA_VERSION;
  return migrated;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

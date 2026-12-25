import type { z } from 'zod';
import type { GroupSchema } from '../domain/item-schema';

export type Group = z.infer<typeof GroupSchema>;

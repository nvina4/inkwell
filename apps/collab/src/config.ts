import { loadEnv } from '@inkwell/observability';
import { z } from 'zod';

const CollabConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  COLLAB_PORT: z.coerce.number().int().min(1).max(65535).default(1234),
  DATABASE_URL: z
    .url()
    .refine((v) => v.startsWith('postgres://') || v.startsWith('postgresql://'), 'must be a postgres:// URL'),
  // The SAME secret as the API: the API signs tickets with it, and we check them with it.
  COLLAB_TICKET_SECRET: z.string().min(32, 'must be at least 32 characters'),
});

export type CollabConfig = z.infer<typeof CollabConfigSchema>;

export const loadCollabConfig = (): CollabConfig => loadEnv(CollabConfigSchema);

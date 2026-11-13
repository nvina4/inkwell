import type { Logger } from '@inkwell/observability';
import { Redis } from 'ioredis';

export function createRedis(url: string, name: string, log: Logger): Redis {
  const client = new Redis(url, {
    lazyConnect: true,
    enableOfflineQueue: false, // Redis down → commands fail immediately
    maxRetriesPerRequest: 1,
    connectTimeout: 2_000,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2_000), // keep reconnecting in the background
  });
  client.on('ready', () => {
    log.info({ redis: name }, 'redis connected');
  });
  client.on('error', () => {
    /* reported through /readyz instead of spamming the logs */
  });
  client.connect().catch(() => undefined);
  return client;
}

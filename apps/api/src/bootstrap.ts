import { createDb, createPool } from '@inkwell/db';
import { createLogger, type Logger } from '@inkwell/observability';
import type { ApiConfig } from './config.js';
import { createApp } from './http/app.js';
import { createRedis } from './infra/redis.js';
import { createRedisLoginLimiter } from './modules/auth/rate-limit.js';
import { createTokenService } from './modules/auth/tokens.js';

export interface Inkwell {
  app: ReturnType<typeof createApp>;
  logger: Logger;
  pool: ReturnType<typeof createPool>;
  redisCache: ReturnType<typeof createRedis>;
  redisQueue: ReturnType<typeof createRedis>;
  close: () => Promise<void>;
}

export function bootstrap(config: ApiConfig): Inkwell {
  const logger = createLogger({ service: 'api', level: config.LOG_LEVEL });

  const pool = createPool(config.DATABASE_URL, config.DB_POOL_MAX);
  pool.on('error', (err) => {
    logger.warn({ err: err.message }, 'idle postgres connection error');
  });
  const redisCache = createRedis(config.REDIS_CACHE_URL, 'cache', logger);
  const redisQueue = createRedis(config.REDIS_QUEUE_URL, 'queue', logger);

  const app = createApp({
    logger,
    db: createDb(pool),
    tokens: createTokenService({
      secret: config.JWT_SECRET,
      accessTtl: config.ACCESS_TOKEN_TTL,
      collabSecret: config.COLLAB_TICKET_SECRET,
    }),
    secureCookies: config.NODE_ENV === 'production',
    loginLimiter: createRedisLoginLimiter(redisCache, logger),
    readinessChecks: [
      { name: 'postgres', check: () => pool.query('SELECT 1') },
      { name: 'redisCache', check: () => redisCache.ping() },
      { name: 'redisQueue', check: () => redisQueue.ping() },
    ],
  });

  if (config.TRUST_PROXY_HOPS > 0) app.set('trust proxy', config.TRUST_PROXY_HOPS);

  return {
    app,
    logger,
    pool,
    redisCache,
    redisQueue,
    close: async () => {
      await Promise.allSettled([pool.end(), redisCache.quit(), redisQueue.quit()]);
    },
  };
}

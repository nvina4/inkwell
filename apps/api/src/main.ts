import { createServer } from 'node:http';
import { ConfigError, createLogger } from '@inkwell/observability';
import { loadApiConfig, type ApiConfig } from './config.js';
import { createApp } from './http/app.js';
import { createRedis } from './infra/redis.js';
import { createDb, createPool } from '@inkwell/db';
import { createTokenService } from './modules/auth/tokens.js';
import { createRedisLoginLimiter } from './modules/auth/rate-limit.js';

let config: ApiConfig;
try {
  config = loadApiConfig();
} catch (err) {
  process.stderr.write(`${err instanceof ConfigError ? err.message : String(err)}\n`);
  process.exit(1);
}

const logger = createLogger({ service: 'api', level: config.LOG_LEVEL });

const pool = createPool(config.DATABASE_URL);
pool.on('error', (err) => {
  logger.warn({ err: err.message }, 'idle postgres connection error');
});
const redisCache = createRedis(config.REDIS_CACHE_URL, 'cache', logger);
const redisQueue = createRedis(config.REDIS_QUEUE_URL, 'queue', logger);

const db = createDb(pool);

const tokens = createTokenService({
  secret: config.JWT_SECRET,
  accessTtl: config.ACCESS_TOKEN_TTL,
  collabSecret: config.COLLAB_TICKET_SECRET,
});

const app = createApp({
  logger,
  db,
  tokens,
  secureCookies: config.NODE_ENV === 'production',
  loginLimiter: createRedisLoginLimiter(redisCache, logger),
  readinessChecks: [
    { name: 'postgres', check: () => pool.query('SELECT 1') },
    { name: 'redisCache', check: () => redisCache.ping() },
    { name: 'redisQueue', check: () => redisQueue.ping() },
  ],
});

const server = createServer(app);
server.listen(config.API_PORT, () => {
  logger.info({ port: config.API_PORT }, 'api listening');
});

// Ctrl+C or Docker stop: finish in-flight requests, close connections, exit.
async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutting down');
  server.close();
  server.closeIdleConnections();
  await Promise.allSettled([pool.end(), redisCache.quit(), redisQueue.quit()]);
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

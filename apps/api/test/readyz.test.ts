import { createPool, createDb } from '@inkwell/db';
import { createLogger } from '@inkwell/observability';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { createRedis } from '../src/infra/redis.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createMemoryLoginLimiter } from '../src/modules/auth/rate-limit.js';

const logger = createLogger({ service: 'api-test', level: 'silent' });

function startRedis(): Promise<StartedTestContainer> {
  return new GenericContainer('redis:8-alpine')
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();
}

const redisUrl = (c: StartedTestContainer) => `redis://${c.getHost()}:${c.getMappedPort(6379)}`;

const whenReady = (r: Redis) =>
  r.status === 'ready'
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        r.once('ready', () => {
          resolve();
        });
      });

describe('health endpoints', () => {
  let postgres: StartedPostgreSqlContainer;
  let cacheContainer: StartedTestContainer;
  let queueContainer: StartedTestContainer;
  let pool: ReturnType<typeof createPool>;
  let redisCache: Redis;
  let redisQueue: Redis;
  let app: ReturnType<typeof createApp>;

  // Once, before all tests: start 3 throwaway containers and build the app against them.
  beforeAll(async () => {
    [postgres, cacheContainer, queueContainer] = await Promise.all([
      new PostgreSqlContainer('postgres:18-alpine').start(),
      startRedis(),
      startRedis(),
    ]);
    pool = createPool(postgres.getConnectionUri(), 2);
    redisCache = createRedis(redisUrl(cacheContainer), 'cache', logger);
    redisQueue = createRedis(redisUrl(queueContainer), 'queue', logger);
    await Promise.all([whenReady(redisCache), whenReady(redisQueue)]);

    app = createApp({
      tokens: createTokenService({
        secret: 'test-secret-that-is-at-least-32-characters',
        collabSecret: 'test-collab-secret-that-is-at-least-32-chars',
        accessTtl: '15m',
      }),
      logger,
      secureCookies: false,
      db: createDb(pool),
      loginLimiter: createMemoryLoginLimiter(),
      readinessChecks: [
        { name: 'postgres', check: () => pool.query('SELECT 1') },
        { name: 'redisCache', check: () => redisCache.ping() },
        { name: 'redisQueue', check: () => redisQueue.ping() },
      ],
    });
  });

  afterAll(async () => {
    redisCache.disconnect();
    redisQueue.disconnect();
    await pool.end();
    await Promise.allSettled([postgres.stop(), cacheContainer.stop(), queueContainer.stop()]);
  });

  it('GET /healthz → 200', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /readyz → 200 when everything is up', async () => {
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(200);
    expect(res.body.ready).toBe(true);
  });

  it('unknown routes → 404 Problem Details with the request ID', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  // Keep this test LAST: it stops a container for good.
  it('GET /readyz → 503 within 2 s when redis-queue stops', async () => {
    await queueContainer.stop();
    const started = Date.now();
    const res = await request(app).get('/readyz');
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(res.status).toBe(503);
    expect(res.body.checks.redisQueue.status).toBe('down');
    expect(res.body.checks.postgres.status).toBe('up');
  });
});

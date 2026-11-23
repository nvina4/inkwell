import type { Logger } from '@inkwell/observability';
import type { Redis } from 'ioredis';

// 5 attempts per email + IP per 15 minutes. A successful login resets the counter
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_SECONDS = 15 * 60;

export interface LimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface LoginLimiter {
  // Count one attempt for this key and say whether it's allowed
  hit(key: string): Promise<LimitResult>;
  //Forget the attempts for this key (called after a successful login)
  reset(key: string): Promise<void>;
}

// Production: counters live in Redis, so they survive restarts and are shared by every API instance
export function createRedisLoginLimiter(redis: Redis, log: Logger): LoginLimiter {
  const redisKey = (key: string) => `ratelimit:login:${key}`;

  async function count(key: string): Promise<{ count: number; ttl: number }> {
    const attempts = await redis.incr(key);
    await redis.expire(key, LOGIN_WINDOW_SECONDS, 'NX');
    const ttl = await redis.ttl(key);
    return { count: attempts, ttl };
  }

  return {
    async hit(key) {
      try {
        const { count: attempts, ttl } = await count(redisKey(key));
        return { allowed: attempts <= LOGIN_MAX_ATTEMPTS, retryAfterSeconds: Math.max(ttl, 1) };
      } catch (err) {
        // Fail open: Redis down must not lock every user out. /readyz already reports it.
        log.warn(
          { err: err instanceof Error ? err.message : String(err) },
          'rate limiter unavailable, allowing login',
        );
        return { allowed: true, retryAfterSeconds: 0 };
      }
    },
    async reset(key) {
      await redis.del(redisKey(key)).catch(() => undefined);
    },
  };
}

// Tests: the same rules, kept in a Map. No Redis container needed
export function createMemoryLoginLimiter(): LoginLimiter {
  const entries = new Map<string, { count: number; expiresAt: number }>();
  return {
    hit(key) {
      const now = Date.now();
      let entry = entries.get(key);
      if (entry === undefined || entry.expiresAt <= now) {
        entry = { count: 0, expiresAt: now + LOGIN_WINDOW_SECONDS * 1000 };
        entries.set(key, entry);
      }
      entry.count += 1;
      return Promise.resolve({
        allowed: entry.count <= LOGIN_MAX_ATTEMPTS,
        retryAfterSeconds: Math.ceil((entry.expiresAt - now) / 1000),
      });
    },
    reset(key) {
      entries.delete(key);
      return Promise.resolve();
    },
  };
}

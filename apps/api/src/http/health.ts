import { Router } from 'express';

export interface ReadinessCheck {
  name: string;
  check: () => Promise<unknown>;
}

export interface CheckResult {
  status: 'up' | 'down';
  latencyMs: number;
}

/** Rejects if `promise` takes longer than `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`timed out after ${ms} ms`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

/** Run every check IN PARALLEL, each with its own time limit. */
export async function runReadiness(
  checks: ReadinessCheck[],
  timeoutMs: number,
): Promise<{ ready: boolean; checks: Record<string, CheckResult> }> {
  const results = await Promise.all(
    checks.map(async ({ name, check }) => {
      const started = performance.now();
      let status: 'up' | 'down';

      try {
        await withTimeout(check(), timeoutMs);
        status = 'up';
      } catch {
        status = 'down';
      }
      return {
        name,
        status,
        latencyMs: Math.round(performance.now() - started),
      };
    }),
  );
  const byName: Record<string, CheckResult> = {};

  for (const result of results) {
    byName[result.name] = {
      status: result.status,
      latencyMs: result.latencyMs,
    };
  }
  const ready = results.every((result) => result.status === 'up');

  return { ready, checks: byName };
}

export function healthRouter(checks: ReadinessCheck[], timeoutMs = 1_000): Router {
  const router = Router();

  router.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/readyz', async (_req, res) => {
    const result = await runReadiness(checks, timeoutMs);
    res.status(result.ready ? 200 : 503).json(result);
  });

  return router;
}

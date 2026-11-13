import type { Logger } from '@inkwell/observability';
import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import { errorHandler, notFoundHandler } from './error-handler.js';
import { healthRouter, type ReadinessCheck } from './health.js';
import { resolveRequestId } from './request-id.js';

export function createApp(logger: Logger, readinessChecks: ReadinessCheck[]): Express {
  const app = express();
  app.disable('x-powered-by'); // don't advertise "Express" to attackers

  app.use(
    pinoHttp({
      logger,
      genReqId: resolveRequestId,
      // probes run every few seconds; keep them out of the logs
      autoLogging: { ignore: (req) => req.url === '/healthz' || req.url === '/readyz' },
    }),
  );
  app.use(healthRouter(readinessChecks));
  app.use(express.json({ limit: '100kb' }));

  // Day 2: the /api/v1 routes go here.

  app.use(notFoundHandler); // nothing matched → 404
  app.use(errorHandler); // must be last
  return app;
}

import type { Database } from '@inkwell/db';
import type { Logger } from '@inkwell/observability';
import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import { authRouter } from '../modules/auth/routes.js';
import { errorHandler, notFoundHandler } from './error-handler.js';
import { healthRouter, type ReadinessCheck } from './health.js';
import { resolveRequestId } from './request-id.js';
import type { TokenService } from '../modules/auth/tokens.js';
import { documentsRouter } from '../modules/documents/routes.js';
import type { LoginLimiter } from '../modules/auth/rate-limit.js';

export interface AppDeps {
  logger: Logger;
  db: Database;
  tokens: TokenService;
  readinessChecks: ReadinessCheck[];
  secureCookies: boolean;
  loginLimiter: LoginLimiter;
}

export function createApp({
  logger,
  db,
  tokens,
  readinessChecks,
  secureCookies,
  loginLimiter,
}: AppDeps): Express {
  const app = express();
  // API responses are private and change all the time: no browser caching, no ETags/304s.
  app.set('etag', false);
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      genReqId: resolveRequestId,
      autoLogging: { ignore: (req) => req.url === '/healthz' || req.url === '/readyz' },
    }),
  );
  app.use(healthRouter(readinessChecks));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1/auth', authRouter({ db, tokens, secureCookies, loginLimiter }));
  app.use('/api/v1/documents', documentsRouter({ db, tokens }));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

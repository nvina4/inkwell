import type { Request, RequestHandler } from 'express';
import { HttpProblem } from '../../http/problem.js';
import type { TokenService } from './tokens.js';

/** Middleware: only lets the request through if it carries a valid access token. */
export function requireAuth(tokens: TokenService): RequestHandler {
  return async (req, _res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new HttpProblem(401, 'Authentication required');
    }

    const token = authHeader.slice(7);

    let userId: string;

    try {
      userId = await tokens.verifyAccess(token);
    } catch {
      throw new HttpProblem(401, 'Invalid or expired token');
    }

    req.userId = userId;

    next();
  };
}

export function userIdOf(req: Request): string {
  if (req.userId === undefined) throw new HttpProblem(401, 'Authentication required');
  return req.userId;
}

import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpProblem } from './problem.js';
import { ZodError } from 'zod';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new HttpProblem(404, 'Not Found', `No route for ${req.method} ${req.path}`));
};

function toProblem(err: unknown): HttpProblem {
  if (err instanceof ZodError) {
    return new HttpProblem(
      400,
      'Validation failed',
      undefined,
      err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }

  if (err instanceof HttpProblem) return err;
  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed') {
    return new HttpProblem(400, 'Malformed JSON body');
  }
  return new HttpProblem(500, 'Internal Server Error');
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const problem = toProblem(err);
  if (problem.status >= 500) req.log.error({ err }, 'request failed');

  res
    .status(problem.status)
    .type('application/problem+json')
    .json({
      type: 'about:blank',
      title: problem.title,
      status: problem.status,
      ...(problem.detail !== undefined && { detail: problem.detail }),
      ...(problem.errors !== undefined && { errors: problem.errors }),
      instance: req.originalUrl,
      requestId: req.id,
    });
};

import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/logger.js';

/** A logger that writes into an array instead of the terminal. */
function captureLogs() {
  const lines: Record<string, unknown>[] = [];
  const logger = createLogger(
    { service: 'test', level: 'info' },
    {
      write: (line: string) => {
        lines.push(JSON.parse(line) as Record<string, unknown>);
      },
    },
  );
  return { logger, lines };
}

describe('logger redaction', () => {
  it('hides a top-level password', () => {
    const { logger, lines } = captureLogs();
    logger.info({ password: 'hunter2' }, 'test');
    expect(lines[0]?.password).toBe('[redacted]');
  });

  it('hides a nested password', () => {
    const { logger, lines } = captureLogs();
    logger.info({ user: { email: 'a@b.c', password: 'hunter2' } });
    expect(lines[0]?.user).toEqual({ email: 'a@b.c', password: '[redacted]' });
  });

  it('hides the authorization header', () => {
    const { logger, lines } = captureLogs();
    logger.info({ authorization: 'Bearer abc123' });
    expect(lines[0]?.authorization).toBe('[redacted]');
  });

  it('never writes a secret anywhere in the output', () => {
    const { logger, lines } = captureLogs();
    logger.info({ password: 'hunter2', authorization: 'Bearer abc123' });
    expect(JSON.stringify(lines)).not.toContain('hunter2');
    expect(JSON.stringify(lines)).not.toContain('abc123');
  });

  it('hides the Authorization header of a logged HTTP request', () => {
    const { logger, lines } = captureLogs();
    logger.info({ req: { headers: { authorization: 'Bearer abc123', host: 'localhost' } } }, 'request');
    expect(lines[0]?.req).toEqual({ headers: { authorization: '[redacted]', host: 'localhost' } });
  });
});

import { pino, type DestinationStream, type Logger } from 'pino';

export type { Logger } from 'pino';

export interface LoggerConfig {
  service: string;
  level: string;
}

/** Field paths whose values must never appear in logs. */
export const REDACT_PATHS: string[] = [
  'password',
  'token',
  'authorization',

  '*.password',
  '*.token',
  '*.authorization',
];

export function createLogger({ service, level }: LoggerConfig, destination?: DestinationStream): Logger {
  return pino(
    {
      level,

      base: { service },

      redact: { paths: REDACT_PATHS, censor: '[redacted]' },

      timestamp: pino.stdTimeFunctions.isoTime,

      formatters: { level: (label) => ({ level: label }) },
    },
    destination,
  );
}

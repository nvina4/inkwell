import { ConfigError } from '@inkwell/observability';
import { loadApiConfig } from './config.js';

try {
  const config = loadApiConfig();
  process.stdout.write(`config OK: env=${config.NODE_ENV} port=${config.API_PORT}\n`);
} catch (err) {
  process.stderr.write(`${err instanceof ConfigError ? err.message : String(err)}\n`);
  process.exit(1);
}

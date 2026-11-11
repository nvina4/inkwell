import { ConfigError, createLogger } from '@inkwell/observability';
import { loadApiConfig, type ApiConfig } from './config.js';

let config: ApiConfig;
try {
  config = loadApiConfig();
} catch (err) {
  // No logger yet, because it needs the config. Report directly and stop.
  process.stderr.write(`${err instanceof ConfigError ? err.message : String(err)}\n`);
  process.exit(1);
}

const logger = createLogger({ service: 'api', level: config.LOG_LEVEL });

logger.info({ port: config.API_PORT, env: config.NODE_ENV }, 'config loaded');

import { createServer } from 'node:http';
import { ConfigError } from '@inkwell/observability';
import { bootstrap } from './bootstrap.js';
import { loadApiConfig, type ApiConfig } from './config.js';

let config: ApiConfig;
try {
  config = loadApiConfig();
} catch (err) {
  process.stderr.write(`${err instanceof ConfigError ? err.message : String(err)}\n`);
  process.exit(1);
}

const { app, logger, close } = bootstrap(config);

const server = createServer(app);
server.listen(config.API_PORT, () => {
  logger.info({ port: config.API_PORT }, 'api listening');
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutting down');
  server.close();
  server.closeIdleConnections();
  await close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

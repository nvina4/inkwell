import { Server } from '@hocuspocus/server';
import { type Role } from '@inkwell/contracts';
import { createDb, createPool } from '@inkwell/db';
import { ConfigError, createLogger } from '@inkwell/observability';
import { loadCollabConfig, type CollabConfig } from './config.js';
import { loadDocument, storeDocument } from './persistence.js';
import { createTicketVerifier } from './tickets.js';

let config: CollabConfig;
try {
  config = loadCollabConfig();
} catch (err) {
  process.stderr.write(`${err instanceof ConfigError ? err.message : String(err)}\n`);
  process.exit(1);
}

const logger = createLogger({ service: 'collab', level: config.LOG_LEVEL });
const pool = createPool(config.DATABASE_URL, 5);
const db = createDb(pool);
const verifyTicket = createTicketVerifier(config.COLLAB_TICKET_SECRET);

/** What we remember about each connection once its ticket has been checked. */
interface ConnectionContext {
  userId: string;
  role: Role;
}

const server = new Server<ConnectionContext>({
  port: config.COLLAB_PORT,
  quiet: true,
  debounce: 2_000,
  maxDebounce: 10_000,

  websocketOptions: { maxPayload: 2 * 1024 * 1024 },

  // ── 1. Who may connect? (YOUR PART) ─────────────────────────────────
  async onAuthenticate({ token, documentName, connectionConfig }) {
    const claims = await verifyTicket(token);
    if (claims.doc !== documentName) {
      throw new Error('ticket is for another document');
    }

    if (claims.role === 'viewer') {
      connectionConfig.readOnly = true;
    }

    logger.info(
      { userId: claims.sub, documentId: documentName, role: claims.role },
      'connection authenticated',
    );

    return { userId: claims.sub, role: claims.role };
  },

  // ── 2. Load: the first person to open this document since the server started ──
  async onLoadDocument({ documentName, document }) {
    await loadDocument(db, documentName, document);
    logger.info({ documentId: documentName }, 'document loaded');
  },

  // ── 3. Save: debounced, see the settings above ──────────────────────
  async onStoreDocument({ documentName, document }) {
    try {
      const bytes = await storeDocument(db, documentName, document);
      logger.info({ documentId: documentName, bytes }, 'document saved');
    } catch (err) {
      logger.error({ err, documentId: documentName }, 'document save failed');
      throw err;
    }
  },

  // Ctrl+C or Docker stop: Hocuspocus saves pending documents FIRST, then calls this.
  async onDestroy() {
    await pool.end();
    logger.info('collab stopped');
  },
});

await server.listen();
logger.info({ port: config.COLLAB_PORT }, 'collab listening');

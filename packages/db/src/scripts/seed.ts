import type { Role } from '@inkwell/contracts';
import { createLogger, loadEnv } from '@inkwell/observability';
import { hash } from '@node-rs/argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { createDb, createPool } from '../client.js';
import { auditLog, documentMembers, documents, documentStates, users } from '../schema.js';

const env = loadEnv(
  z.object({
    DATABASE_URL: z.url(),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    SEED_PASSWORD: z.string().min(12).default('inkwell-dev-password'),
    SEED_CONFIRM_HOST: z.string().optional(),
  }),
);
const log = createLogger({ service: 'db-seed', level: env.LOG_LEVEL });

// Safety: never put fake users into a real database.
if (env.NODE_ENV === 'production') {
  log.fatal('refusing to seed a production database');
  process.exit(1);
}

// Safety 2
const dbHost = new URL(env.DATABASE_URL).hostname;
const isLocal = dbHost === 'localhost' || dbHost === '127.0.0.1' || dbHost === '[::1]';

if (!isLocal) {
  if (env.SEED_CONFIRM_HOST !== dbHost) {
    log.fatal({ dbHost }, 'refusing to seed a remote database: set SEED_CONFIRM_HOST to its host to confirm');
    process.exit(1);
  }

  if (env.SEED_PASSWORD === 'inkwell-dev-password') {
    log.fatal('refusing to seed a remote database with the dev password: set SEED_PASSWORD');
    process.exit(1);
  }
}

const SEED_USERS: { email: string; displayName: string; role: Role }[] = [
  { email: 'alice@inkwell.local', displayName: 'Alice', role: 'owner' },
  { email: 'bob@inkwell.local', displayName: 'Bob', role: 'editor' },
  { email: 'carol@inkwell.local', displayName: 'Carol', role: 'viewer' },
];
const DOC_TITLE = 'Welcome to Inkwell';

// An empty collaborative document, in the binary format the editor uses (Day 3).
const EMPTY_STATE = Buffer.from([0, 0]);
const EMPTY_STATE_VECTOR = Buffer.from([0]);

const pool = createPool(env.DATABASE_URL, 2);
const db = createDb(pool);

try {
  // argon2id with OWASP's recommended settings: 19 MiB memory, 2 passes, 1 thread.
  const passwordHash = await hash(env.SEED_PASSWORD, {
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  // A transaction: either EVERYTHING below is saved, or NOTHING is.
  await db.transaction(async (tx) => {
    // 1. Users: insert if missing, then look up their ids.
    const userIds = new Map<Role, string>();
    for (const u of SEED_USERS) {
      await tx
        .insert(users)
        .values({ email: u.email, displayName: u.displayName, passwordHash })
        .onConflictDoNothing({ target: users.email }); // already exists → skip, no error

      const [row] = await tx.select({ id: users.id }).from(users).where(eq(users.email, u.email));
      if (row === undefined) throw new Error(`user ${u.email} missing after insert`);
      userIds.set(u.role, row.id);
    }

    const ownerId = userIds.get('owner');
    if (ownerId === undefined) throw new Error('owner missing');

    // 2. Does Alice already have the welcome document? Then there's nothing to do.
    const [existing] = await tx
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(eq(documents.ownerId, ownerId), eq(documents.title, DOC_TITLE), isNull(documents.deletedAt)),
      );

    if (existing !== undefined) {
      log.info({ documentId: existing.id }, 'seed document already present');
      return;
    }

    // 3a. The document itself. .returning() gives back the new row, including its generated id.
    const [doc] = await tx.insert(documents).values({ ownerId, title: DOC_TITLE }).returning();
    if (doc === undefined) throw new Error('document insert returned nothing');

    // 3b. Who can access it: one row per seed user, each with their role.
    await tx.insert(documentMembers).values(
      [...userIds].map(([role, userId]) => ({
        documentId: doc.id,
        userId,
        role,
        grantedBy: role === 'owner' ? null : ownerId, // nobody "granted" the owner access
      })),
    );

    // 3c. Its content: empty for now.
    await tx.insert(documentStates).values({
      documentId: doc.id,
      state: EMPTY_STATE,
      stateVector: EMPTY_STATE_VECTOR,
      sizeBytes: EMPTY_STATE.length,
    });

    // 3d. The audit trail: who created what.
    await tx.insert(auditLog).values({
      actorId: ownerId,
      action: 'document.created',
      targetType: 'document',
      targetId: doc.id,
      data: { title: doc.title, source: 'seed' },
    });

    log.info({ documentId: doc.id }, 'seed document created');
  });

  log.info({ users: SEED_USERS.map((u) => u.email) }, 'seed complete');
} catch (err) {
  log.fatal({ err }, 'seed failed');
  process.exitCode = 1;
} finally {
  await pool.end(); // close the connections so the script can exit
}

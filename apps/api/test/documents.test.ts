import { createDb, createPool, runMigrations } from '@inkwell/db';
import { createLogger } from '@inkwell/observability';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createMemoryLoginLimiter } from '../src/modules/auth/rate-limit.js';

const PASSWORD = 'a-long-enough-test-password';
type Who = 'owner' | 'editor' | 'viewer' | 'outsider';

describe('documents and sharing', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: ReturnType<typeof createPool>;
  let app: ReturnType<typeof createApp>;
  const token: Record<Who, string> = { owner: '', editor: '', viewer: '', outsider: '' };
  let docId = '';

  const auth = (who: Who) => ({ Authorization: `Bearer ${token[who]}` });
  const doc = () => `/api/v1/documents/${docId}`;

  /** Register a user through the API, log in, return their access token. */
  async function signUp(name: string): Promise<string> {
    const email = `${name}@test.local`;
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, displayName: name })
      .expect(201);
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    // A throwaway Postgres with the REAL schema: all 7 migrations.
    postgres = await new PostgreSqlContainer('postgres:18-alpine').start();
    await runMigrations(postgres.getConnectionUri());
    pool = createPool(postgres.getConnectionUri(), 4);

    app = createApp({
      logger: createLogger({ service: 'api-test', level: 'silent' }),
      db: createDb(pool),
      loginLimiter: createMemoryLoginLimiter(),
      tokens: createTokenService({
        secret: 'test-secret-that-is-at-least-32-characters',
        collabSecret: 'test-collab-secret-that-is-at-least-32-chars',
        accessTtl: '15m',
      }),
      readinessChecks: [], // not needed here
      secureCookies: false,
    });

    // Four people.
    for (const who of ['owner', 'editor', 'viewer', 'outsider'] as const) {
      token[who] = await signUp(who);
    }

    // The owner creates a document and shares it.
    const created = await request(app)
      .post('/api/v1/documents')
      .set(auth('owner'))
      .send({ title: 'Test doc' })
      .expect(201);
    docId = created.body.document.id as string;
    await request(app)
      .post(`${doc()}/members`)
      .set(auth('owner'))
      .send({ email: 'editor@test.local', role: 'editor' })
      .expect(201);
    await request(app)
      .post(`${doc()}/members`)
      .set(auth('owner'))
      .send({ email: 'viewer@test.local', role: 'viewer' })
      .expect(201);
  });

  afterAll(async () => {
    await pool.end();
    await postgres.stop();
  });

  it('no token → 401', async () => {
    await request(app).get(doc()).expect(401);
  });

  it('every member can read; an outsider gets 404, same as a missing document', async () => {
    for (const who of ['owner', 'editor', 'viewer'] as const) {
      const res = await request(app).get(doc()).set(auth(who)).expect(200);
      expect(res.body.document.role).toBe(who);
    }
    const outsider = await request(app).get(doc()).set(auth('outsider')).expect(404);
    const missing = await request(app)
      .get('/api/v1/documents/01a1d554-0000-7000-8000-000000000000')
      .set(auth('outsider'))
      .expect(404);
    expect(outsider.body.title).toBe(missing.body.title);
  });

  it('the list shows each document with its members (names only, no emails)', async () => {
    const res = await request(app).get('/api/v1/documents').set(auth('editor')).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const listed = (
      res.body.documents as { id: string; members: { displayName: string; email?: string }[] }[]
    ).find((d) => d.id === docId);
    expect(listed?.members.map((m) => m.displayName)).toEqual(['editor', 'owner', 'viewer']); // sorted by name
    expect(listed?.members.every((m) => m.email === undefined)).toBe(true);

    const outsider = await request(app).get('/api/v1/documents').set(auth('outsider')).expect(200);
    expect((outsider.body.documents as { id: string }[]).some((d) => d.id === docId)).toBe(false);
  });

  it('a viewer cannot rename (403), an editor can (200)', async () => {
    await request(app).patch(doc()).set(auth('viewer')).send({ title: 'Renamed' }).expect(403);
    await request(app).patch(doc()).set(auth('editor')).send({ title: 'Renamed' }).expect(200);
  });

  it('only the owner can share: the editor gets 403', async () => {
    await request(app)
      .post(`${doc()}/members`)
      .set(auth('editor'))
      .send({ email: 'outsider@test.local', role: 'editor' })
      .expect(403);
  });

  it('a member gets a 60-second ticket for THIS document, with their role inside', async () => {
    const res = await request(app).post(`${doc()}/collab-ticket`).set(auth('viewer')).expect(200);
    expect(res.body.role).toBe('viewer');
    expect(res.body.expiresIn).toBe(60);

    const payload = JSON.parse(
      Buffer.from((res.body.ticket as string).split('.')[1]!, 'base64url').toString(),
    );
    expect(payload).toMatchObject({ doc: docId, role: 'viewer', aud: 'inkwell-collab' });
    expect(payload.exp - payload.iat).toBe(60);
  });

  it('an outsider cannot get a ticket (404, like any unknown document)', async () => {
    await request(app).post(`${doc()}/collab-ticket`).set(auth('outsider')).expect(404);
  });

  it('a viewer can leave, and then gets 404', async () => {
    const me = await request(app).get('/api/v1/auth/me').set(auth('viewer')).expect(200);
    const viewerId = me.body.user.id as string;

    await request(app).delete(`${doc()}/members/${viewerId}`).set(auth('viewer')).expect(204);
    await request(app).get(doc()).set(auth('viewer')).expect(404);
  });

  it('only the owner can delete; afterwards nobody can read it', async () => {
    await request(app).delete(doc()).set(auth('editor')).expect(403);
    await request(app).delete(doc()).set(auth('owner')).expect(204);
    await request(app).get(doc()).set(auth('owner')).expect(404);
  });
});

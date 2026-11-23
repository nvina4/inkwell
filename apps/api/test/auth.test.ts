import { createDb, createPool, runMigrations } from '@inkwell/db';
import { createLogger } from '@inkwell/observability';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app.js';
import { createTokenService } from '../src/modules/auth/tokens.js';
import { createMemoryLoginLimiter } from '../src/modules/auth/rate-limit.js';

const PASSWORD = 'a-long-enough-test-password';
const REFRESH = '/api/v1/auth/refresh';

describe('auth: register, login, refresh rotation, theft detection, logout', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: ReturnType<typeof createPool>;
  let app: ReturnType<typeof createApp>;

  /** The raw Set-Cookie header for our refresh cookie, e.g. "inkwell_rt=abc; Path=/api/v1/auth; HttpOnly; ..." */
  function setCookieHeader(res: Response): string {
    const header = res.get('Set-Cookie')?.find((c) => c.startsWith('inkwell_rt='));
    if (header === undefined) throw new Error('response did not set the inkwell_rt cookie');
    return header;
  }

  /** Just "inkwell_rt=abc", which is what a browser sends back in its Cookie header. */
  function cookieFrom(res: Response): string {
    return setCookieHeader(res).split(';')[0]!;
  }

  /** A brand-new user per test, so tests never share refresh-token families. */
  async function registerAndLogin(
    name: string,
  ): Promise<{ email: string; accessToken: string; cookie: string }> {
    const email = `${name}@test.local`;
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, displayName: name })
      .expect(201);
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return { email, accessToken: res.body.accessToken as string, cookie: cookieFrom(res) };
  }

  beforeAll(async () => {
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
      readinessChecks: [],
      secureCookies: false,
    });
  });

  afterAll(async () => {
    await pool.end();
    await postgres.stop();
  });

  it('register: 201, then the same email in different case → 409', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'erin@test.local', password: PASSWORD, displayName: 'Erin' })
      .expect(201);
    expect(res.body.user).toMatchObject({ email: 'erin@test.local', displayName: 'Erin' });
    expect(res.body.user.passwordHash).toBeUndefined(); // never leak the hash

    const dup = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'ERIN@test.local', password: PASSWORD, displayName: 'Erin 2' })
      .expect(409);
    expect(dup.body.title).toBe('Email already registered');
  });

  it('login sets the refresh cookie: HttpOnly, SameSite=Strict, scoped to /api/v1/auth', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'frank@test.local', password: PASSWORD, displayName: 'Frank' })
      .expect(201);
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'frank@test.local', password: PASSWORD })
      .expect(200);

    const header = setCookieHeader(res);
    expect(header).toContain('HttpOnly'); // JavaScript (and XSS) can't read it
    expect(header).toContain('SameSite=Strict'); // other sites can't make the browser send it
    expect(header).toContain('Path=/api/v1/auth'); // only sent to auth routes, not every request
  });

  it('logout → 204, and that refresh token is dead afterwards', async () => {
    const { accessToken, cookie } = await registerAndLogin('gina');

    await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Cookie', cookie)
      .expect(204);

    await request(app).post(REFRESH).set('Cookie', cookie).expect(401);
  });

  // ── You write ─────────────────────────────────────────────────────────

  it('wrong password and unknown email give the SAME 401 (no account enumeration)', async () => {
    const { email } = await registerAndLogin('hank');
    const wrongPasswordRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'wrong-password-for-sure' })
      .expect(401);

    const unknownEmailRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@test.local', password: PASSWORD })
      .expect(401);

    expect(wrongPasswordRes.body.title).toBe(unknownEmailRes.body.title);
    expect(wrongPasswordRes.body.detail).toBe(unknownEmailRes.body.detail);
  });

  it('refresh rotates: new access token, new cookie, and the new access token works', async () => {
    const first = await registerAndLogin('ivy');
    const refreshRes = await request(app).post(REFRESH).set('Cookie', first.cookie).expect(200);

    const newAccessToken = refreshRes.body.accessToken as string;
    expect(typeof newAccessToken).toBe('string');
    expect(cookieFrom(refreshRes)).not.toBe(first.cookie);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${newAccessToken}`)
      .expect(200);

    expect(meRes.body.user.email).toBe(first.email);
  });

  it('theft detection: reusing an old refresh token revokes the whole family', async () => {
    const { email, cookie: a } = await registerAndLogin('jack');

    const refreshRes = await request(app).post(REFRESH).set('Cookie', a).expect(200);
    const b = cookieFrom(refreshRes);

    await request(app).post(REFRESH).set('Cookie', a).expect(401);

    await request(app).post(REFRESH).set('Cookie', b).expect(401);

    await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
  });

  it('a successful login resets the counter', async () => {
    const { email } = await registerAndLogin('lena');
    const login = (password: string) => request(app).post('/api/v1/auth/login').send({ email, password });

    for (let i = 0; i < 4; i++) await login('wrong-password-123').expect(401);
    await login(PASSWORD).expect(200); // resets
    for (let i = 0; i < 4; i++) await login('wrong-password-123').expect(401); // still 401, not 429
  });

  it('6th attempt in the window → 429 with Retry-After, and the password is not even checked', async () => {
    const email = 'kate@test.local';
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: PASSWORD, displayName: 'Kate' })
      .expect(201);

    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/v1/auth/login').send({ email, password: 'wrong-password' }).expect(401);
    }

    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(429);

    const retryAfter = Number(res.get('Retry-After'));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(900);
    expect(res.body.title).toBe('Too many login attempts');
  });
});

import { LoginBody, RegisterBody } from '@inkwell/contracts';
import { auditLog, refreshTokens, users, type Database } from '@inkwell/db';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { Router } from 'express';
import { HttpProblem } from '../../http/problem.js';
import { isUniqueViolation } from '../../infra/pg-errors.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { requireAuth, userIdOf } from './require-auth.js';
import type { TokenService } from './tokens.js';
import {
  issueRefreshToken,
  hashToken,
  readCookie,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  refreshCookieOptions,
} from './refresh-tokens.js';
import type { LoginLimiter } from './rate-limit.js';

const DUMMY_HASH = await hashPassword('not-a-real-password-just-for-timing');

const publicUser = { id: users.id, email: users.email, displayName: users.displayName };

export function authRouter({
  db,
  tokens,
  secureCookies,
  loginLimiter,
}: {
  db: Database;
  tokens: TokenService;
  secureCookies: boolean;
  loginLimiter: LoginLimiter;
}): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    const input = RegisterBody.parse(req.body);
    const passwordHash = await hashPassword(input.password);
    try {
      const [user] = await db
        .insert(users)
        .values({ email: input.email, displayName: input.displayName, passwordHash })
        .returning(publicUser);
      res.status(201).json({ user });
    } catch (err) {
      if (isUniqueViolation(err, 'users_email_key')) {
        throw new HttpProblem(409, 'Email already registered');
      }
      throw err;
    }
  });

  router.post('/login', async (req, res) => {
    const input = LoginBody.parse(req.body);

    const limitKey = `${input.email.toLowerCase()}|${req.ip ?? 'unknown'}`;
    const limit = await loginLimiter.hit(limitKey);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      throw new HttpProblem(429, 'Too many login attempts');
    }

    const [user] = await db.select().from(users).where(eq(users.email, input.email));
    const ok = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, input.password);
    if (user === undefined || !ok) {
      throw new HttpProblem(401, 'Invalid email or password');
    }

    await loginLimiter.reset(limitKey); // NEW: success clears the counter

    const accessToken = await tokens.signAccess(user.id);
    const refreshToken = await issueRefreshToken(db, user.id);
    res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions(secureCookies));
    res.json({
      accessToken,
      user: { id: user.id, email: user.email, displayName: user.displayName },
    });
  });

  router.post('/refresh', async (req, res) => {
    const raw = readCookie(req.headers.cookie, REFRESH_COOKIE);
    if (raw === undefined) throw new HttpProblem(401, 'Refresh token missing');
    const tokenHash = hashToken(raw);

    const result = await db.transaction(async (tx) => {
      const [used] = await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(refreshTokens.tokenHash, tokenHash),
            isNull(refreshTokens.revokedAt),
            gt(refreshTokens.expiresAt, new Date()),
          ),
        )
        .returning({ userId: refreshTokens.userId, familyId: refreshTokens.familyId });

      if (used === undefined) {
        const [existing] = await tx
          .select({
            userId: refreshTokens.userId,
            familyId: refreshTokens.familyId,
            revokedAt: refreshTokens.revokedAt,
          })
          .from(refreshTokens)
          .where(eq(refreshTokens.tokenHash, tokenHash));

        if (existing && existing.revokedAt !== null) {
          await tx
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(and(eq(refreshTokens.familyId, existing.familyId), isNull(refreshTokens.revokedAt)));

          await tx.insert(auditLog).values({
            actorId: existing.userId,
            targetId: existing.userId,
            action: 'auth.refresh_reuse_detected',
            targetType: 'user',
            data: { familyId: existing.familyId },
          });
        }

        return null;
      }

      const refreshToken = await issueRefreshToken(tx, used.userId, used.familyId);
      return { userId: used.userId, refreshToken };
    });

    if (result === null) {
      res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
      throw new HttpProblem(401, 'Invalid refresh token');
    }
    res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions(secureCookies));
    res.json({ accessToken: await tokens.signAccess(result.userId) });
  });

  router.post('/logout', async (req, res) => {
    const raw = readCookie(req.headers.cookie, REFRESH_COOKIE);
    if (raw !== undefined) {
      const [row] = await db
        .select({ familyId: refreshTokens.familyId })
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, hashToken(raw)));
      if (row !== undefined) {
        // Log out this login session: revoke its whole family.
        await db
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
      }
    }
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
    res.status(204).end();
  });

  router.get('/me', requireAuth(tokens), async (req, res) => {
    const [user] = await db
      .select(publicUser)
      .from(users)
      .where(eq(users.id, userIdOf(req)));
    if (user === undefined) {
      throw new HttpProblem(401, 'Authentication required');
    }
    res.json({ user });
  });

  return router;
}

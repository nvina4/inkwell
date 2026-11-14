import { LoginBody, RegisterBody } from '@inkwell/contracts';
import { users, type Database } from '@inkwell/db';
import { eq } from 'drizzle-orm';
import { Router } from 'express';
import { HttpProblem } from '../../http/problem.js';
import { isUniqueViolation } from '../../infra/pg-errors.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { requireAuth, userIdOf } from './require-auth.js';
import type { TokenService } from './tokens.js';

const DUMMY_HASH = await hashPassword('not-a-real-password-just-for-timing');

const publicUser = { id: users.id, email: users.email, displayName: users.displayName };

export function authRouter(db: Database, tokens: TokenService): Router {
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
    const [user] = await db.select().from(users).where(eq(users.email, input.email));
    const ok = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, input.password);
    if (user === undefined || !ok) {
      throw new HttpProblem(401, 'Invalid email or password');
    }
    const accessToken = await tokens.signAccess(user.id);
    res.json({
      accessToken,
      user: { id: user.id, email: user.email, displayName: user.displayName },
    });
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

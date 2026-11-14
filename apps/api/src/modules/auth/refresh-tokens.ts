import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { refreshTokens, type Database } from '@inkwell/db';
import type { CookieOptions } from 'express';

export const REFRESH_COOKIE = 'inkwell_rt';
export const REFRESH_COOKIE_PATH = '/api/v1/auth';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const refreshCookieOptions = (secure: boolean): CookieOptions => ({
  httpOnly: true,
  secure,
  sameSite: 'strict',
  path: REFRESH_COOKIE_PATH,
  maxAge: REFRESH_TTL_MS,
});

export const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest();

export async function issueRefreshToken(
  db: Pick<Database, 'insert'>,
  userId: string,
  familyId: string = randomUUID(),
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.insert(refreshTokens).values({
    userId,
    familyId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  return token;
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

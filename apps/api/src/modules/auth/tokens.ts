import { jwtVerify, SignJWT } from 'jose';

const ISSUER = 'inkwell';
const AUDIENCE = 'inkwell-api';

export function createTokenService({ secret, accessTtl }: { secret: string; accessTtl: string }) {
  const key = new TextEncoder().encode(secret);

  return {
    async signAccess(userId: string): Promise<string> {
      return new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(userId)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(accessTtl)
        .sign(key);
    },

    async verifyAccess(token: string): Promise<string> {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      if (typeof payload.sub !== 'string') throw new Error('token has no subject');
      return payload.sub;
    },
  };
}

export type TokenService = ReturnType<typeof createTokenService>;

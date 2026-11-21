import { jwtVerify, SignJWT } from 'jose';
import {
  COLLAB_TICKET_AUDIENCE,
  COLLAB_TICKET_ISSUER,
  COLLAB_TICKET_TTL_SECONDS,
  type Role,
} from '@inkwell/contracts';

const ISSUER = 'inkwell';
const AUDIENCE = 'inkwell-api';

export function createTokenService({
  secret,
  accessTtl,
  collabSecret,
}: {
  secret: string;
  accessTtl: string;
  collabSecret: string;
}) {
  const key = new TextEncoder().encode(secret);
  const collabKey = new TextEncoder().encode(collabSecret);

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

    async signCollabTicket({
      userId,
      documentId,
      role,
    }: {
      userId: string;
      documentId: string;
      role: Role;
    }): Promise<string> {
      return new SignJWT({ doc: documentId, role })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(userId)
        .setIssuer(COLLAB_TICKET_ISSUER)
        .setAudience(COLLAB_TICKET_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${COLLAB_TICKET_TTL_SECONDS}s`)
        .sign(collabKey);
    },
  };
}

export type TokenService = ReturnType<typeof createTokenService>;

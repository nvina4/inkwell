import { COLLAB_TICKET_AUDIENCE, COLLAB_TICKET_ISSUER, CollabTicketClaims } from '@inkwell/contracts';
import { jwtVerify } from 'jose';

export function createTicketVerifier(secret: string) {
  const key = new TextEncoder().encode(secret);

  //Returns what the ticket says (user, document, role), or throws if it's forged, expired or not for us
  return async function verifyTicket(ticket: string): Promise<CollabTicketClaims> {
    const { payload } = await jwtVerify(ticket, key, {
      algorithms: ['HS256'],
      issuer: COLLAB_TICKET_ISSUER,
      audience: COLLAB_TICKET_AUDIENCE, // an API access token has a different audience → rejected here
    });

    return CollabTicketClaims.parse(payload);
  };
}

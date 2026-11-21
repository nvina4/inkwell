import { z } from 'zod';
import { ROLES } from './roles.js';

//Who issues collab tickets, and who accepts them.
//Different from the access token's values, so neither can be used as the other
export const COLLAB_TICKET_ISSUER = 'inkwell-api';
export const COLLAB_TICKET_AUDIENCE = 'inkwell-collab';
export const COLLAB_TICKET_TTL_SECONDS = 60;

// What a collab ticket contains, besides the standard JWT fields (exp, iat…)
export const CollabTicketClaims = z.object({
  sub: z.uuid(),
  doc: z.uuid(),
  role: z.enum(ROLES),
});
export type CollabTicketClaims = z.infer<typeof CollabTicketClaims>;

import type { Role } from '@inkwell/contracts';
import { documentMembers, documents, type Database } from '@inkwell/db';
import { and, eq, isNull } from 'drizzle-orm';
import { HttpProblem } from '../../http/problem.js';
import type { Request } from 'express';
import { z } from 'zod';

/** Higher number = more power. An owner can do everything an editor can, and so on. */
const ROLE_RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };

export function documentIdOf(req: Request): string {
  const parsed = z.uuid().safeParse(req.params.id);
  if (!parsed.success) throw new HttpProblem(404, 'Document not found');
  return parsed.data;
}

export function memberIdOf(req: Request): string {
  const parsed = z.uuid().safeParse(req.params.userId);
  if (!parsed.success) throw new HttpProblem(404, 'Member not found');
  return parsed.data;
}

/** The user's role on a (non-deleted) document, or undefined if they have no access at all. */
export async function getRole(db: Database, documentId: string, userId: string): Promise<Role | undefined> {
  const [row] = await db
    .select({ role: documentMembers.role })
    .from(documentMembers)
    .innerJoin(documents, eq(documents.id, documentMembers.documentId))
    .where(
      and(
        eq(documentMembers.documentId, documentId),
        eq(documentMembers.userId, userId),
        isNull(documents.deletedAt),
      ),
    );
  return row?.role;
}

/** Throws unless `role` is at least `minimum`. Returns the role when allowed. */
export function assertRole(role: Role | undefined, minimum: Role): Role {
  if (role === undefined) {
    throw new HttpProblem(404, 'Document not found');
  }

  if (ROLE_RANK[role] < ROLE_RANK[minimum]) {
    throw new HttpProblem(403, 'Your role does not allow this action');
  }
  return role;
}

import { AddMemberBody, ChangeRoleBody } from '@inkwell/contracts';
import { auditLog, documentMembers, users, type Database } from '@inkwell/db';
import { and, eq } from 'drizzle-orm';
import { Router } from 'express';
import { HttpProblem } from '../../http/problem.js';
import { isUniqueViolation } from '../../infra/pg-errors.js';
import { userIdOf } from '../auth/require-auth.js';
import { assertRole, documentIdOf, getRole, memberIdOf } from './permissions.js';

/** Mounted at /documents/:id/members. mergeParams lets us read :id from the parent route. */
export function membersRouter(db: Database): Router {
  const router = Router({ mergeParams: true });

  // ── List: any member can see who else has access ──────────────────────
  router.get('/', async (req, res) => {
    const id = documentIdOf(req);
    assertRole(await getRole(db, id, userIdOf(req)), 'viewer');
    const members = await db
      .select({
        userId: users.id,
        email: users.email,
        displayName: users.displayName,
        role: documentMembers.role,
        grantedAt: documentMembers.grantedAt,
      })
      .from(documentMembers)
      .innerJoin(users, eq(users.id, documentMembers.userId))
      .where(eq(documentMembers.documentId, id))
      .orderBy(documentMembers.grantedAt);
    res.json({ members });
  });

  // ── Share: owner only ─────────────────────────────────────────────────
  router.post('/', async (req, res) => {
    const id = documentIdOf(req);
    const actorId = userIdOf(req);
    assertRole(await getRole(db, id, actorId), 'owner');
    const { email, role } = AddMemberBody.parse(req.body);

    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (target === undefined) throw new HttpProblem(404, 'User not found');

    try {
      await db.transaction(async (tx) => {
        await tx
          .insert(documentMembers)
          .values({ documentId: id, userId: target.id, role, grantedBy: actorId });
        await tx.insert(auditLog).values({
          actorId,
          action: 'member.added',
          targetType: 'document',
          targetId: id,
          data: { userId: target.id, role },
        });
      });
    } catch (err) {
      // The composite primary key from Exercise 9b: one role per person per document.
      if (isUniqueViolation(err, 'document_members_pkey')) throw new HttpProblem(409, 'Already a member');
      throw err;
    }
    res.status(201).json({ member: { userId: target.id, role } });
  });

  // ── Change role: owner only, and never the owner's own role ───────────
  router.patch('/:userId', async (req, res) => {
    const id = documentIdOf(req);
    const actorId = userIdOf(req);
    const targetId = memberIdOf(req);
    assertRole(await getRole(db, id, actorId), 'owner');
    const { role } = ChangeRoleBody.parse(req.body);

    const targetRole = await getRole(db, id, targetId);
    if (targetRole === undefined) throw new HttpProblem(404, 'Member not found');
    if (targetRole === 'owner') throw new HttpProblem(409, "The owner's role cannot be changed");

    await db.transaction(async (tx) => {
      await tx
        .update(documentMembers)
        .set({ role })
        .where(and(eq(documentMembers.documentId, id), eq(documentMembers.userId, targetId)));
      await tx.insert(auditLog).values({
        actorId,
        action: 'member.role_changed',
        targetType: 'document',
        targetId: id,
        data: { userId: targetId, from: targetRole, to: role },
      });
    });
    res.json({ member: { userId: targetId, role } });
  });

  // ── Remove / leave: YOUR PART ─────────────────────────────────────────
  router.delete('/:userId', async (req, res) => {
    const id = documentIdOf(req);
    const actorId = userIdOf(req);
    const targetId = memberIdOf(req);

    // Anyone who is a member gets past this line. Outsiders get the usual 404.
    const actorRole = assertRole(await getRole(db, id, actorId), 'viewer');
    const targetRole = await getRole(db, id, targetId);

    if (targetRole === undefined) {
      throw new HttpProblem(404, 'Member not found');
    }

    if (targetRole === 'owner') {
      throw new HttpProblem(409, 'The owner cannot be removed');
    }

    if (actorRole !== 'owner' && actorId !== targetId) {
      throw new HttpProblem(403, 'Your role does not allow this action');
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(documentMembers)
        .where(and(eq(documentMembers.documentId, id), eq(documentMembers.userId, targetId)));

      await tx.insert(auditLog).values({
        actorId,
        action: 'member.removed',
        targetType: 'document',
        targetId: id,
        data: { userId: targetId },
      });
    });

    res.status(204).end();
  });

  return router;
}

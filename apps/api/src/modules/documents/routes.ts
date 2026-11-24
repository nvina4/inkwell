import { COLLAB_TICKET_TTL_SECONDS, CreateDocumentBody, RenameDocumentBody } from '@inkwell/contracts';
import { auditLog, documentMembers, documents, documentStates, users, type Database } from '@inkwell/db';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Router } from 'express';
import { HttpProblem } from '../../http/problem.js';
import { requireAuth, userIdOf } from '../auth/require-auth.js';
import type { TokenService } from '../auth/tokens.js';
import { assertRole, documentIdOf, getRole } from './permissions.js';
import { membersRouter } from './members.js';

const EMPTY_STATE = Buffer.from([0, 0]);
const EMPTY_STATE_VECTOR = Buffer.from([0]);

const publicDocument = {
  id: documents.id,
  title: documents.title,
  ownerId: documents.ownerId,
  createdAt: documents.createdAt,
  updatedAt: documents.updatedAt,
};

export function documentsRouter({ db, tokens }: { db: Database; tokens: TokenService }): Router {
  const router = Router();

  router.use(requireAuth(tokens));
  router.use('/:id/members', membersRouter(db));

  router.post('/', async (req, res) => {
    const { title } = CreateDocumentBody.parse(req.body);
    const userId = userIdOf(req);

    const doc = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(documents)
        .values({ ownerId: userId, title })
        .returning(publicDocument);

      if (created === undefined) {
        throw new Error('Document insert returned nothing');
      }

      await tx.insert(documentMembers).values({
        documentId: created.id,
        userId,
        role: 'owner',
        grantedBy: null,
      });

      await tx.insert(documentStates).values({
        documentId: created.id,
        state: EMPTY_STATE,
        stateVector: EMPTY_STATE_VECTOR,
        sizeBytes: EMPTY_STATE.length,
      });

      await tx.insert(auditLog).values({
        actorId: userId,
        action: 'document.created',
        targetType: 'document',
        targetId: created.id,
        data: { title },
      });
      return created;
    });

    res.status(201).json({ document: { ...doc, role: 'owner' } });
  });

  router.get('/', async (req, res) => {
    const rows = await db
      .select({ ...publicDocument, role: documentMembers.role })
      .from(documentMembers)
      .innerJoin(documents, eq(documents.id, documentMembers.documentId))
      .where(and(eq(documentMembers.userId, userIdOf(req)), isNull(documents.deletedAt)))
      .orderBy(desc(documents.updatedAt))
      .limit(100);

    // Members of ALL these documents in ONE query (not one query per document: the N+1 problem).
    const ids = rows.map((row) => row.id);
    const memberRows =
      ids.length === 0
        ? []
        : await db
            .select({ documentId: documentMembers.documentId, id: users.id, displayName: users.displayName })
            .from(documentMembers)
            .innerJoin(users, eq(users.id, documentMembers.userId))
            .where(inArray(documentMembers.documentId, ids))
            .orderBy(asc(users.displayName));

    // Group: documentId → [{ id, displayName }, ...]
    const membersByDoc = new Map<string, { id: string; displayName: string }[]>();
    for (const member of memberRows) {
      const list = membersByDoc.get(member.documentId) ?? [];
      list.push({ id: member.id, displayName: member.displayName });
      membersByDoc.set(member.documentId, list);
    }
    res.json({ documents: rows.map((row) => ({ ...row, members: membersByDoc.get(row.id) ?? [] })) });
  });

  router.get('/:id', async (req, res) => {
    const id = documentIdOf(req);
    const role = assertRole(await getRole(db, id, userIdOf(req)), 'viewer');
    const [doc] = await db.select(publicDocument).from(documents).where(eq(documents.id, id));
    if (doc === undefined) throw new HttpProblem(404, 'Document not found');
    res.json({ document: { ...doc, role } });
  });

  router.patch('/:id', async (req, res) => {
    const id = documentIdOf(req);
    const userId = userIdOf(req);
    assertRole(await getRole(db, id, userId), 'editor');
    const { title } = RenameDocumentBody.parse(req.body);

    const [doc] = await db
      .update(documents)
      .set({ title, updatedAt: new Date(), metaVersion: sql`${documents.metaVersion} + 1` })
      .where(eq(documents.id, id))
      .returning(publicDocument);
    await db.insert(auditLog).values({
      actorId: userId,
      action: 'document.renamed',
      targetType: 'document',
      targetId: id,
      data: { title },
    });
    res.json({ document: doc });
  });

  router.post('/:id/collab-ticket', async (req, res) => {
    const id = documentIdOf(req);
    const userId = userIdOf(req);
    const role = assertRole(await getRole(db, id, userId), 'viewer');
    const ticket = await tokens.signCollabTicket({ userId, documentId: id, role: role });
    res.json({ ticket, role, expiresIn: COLLAB_TICKET_TTL_SECONDS });
  });

  router.delete('/:id', async (req, res) => {
    const id = documentIdOf(req);
    const userId = userIdOf(req);
    assertRole(await getRole(db, id, userId), 'owner');

    await db.update(documents).set({ deletedAt: new Date() }).where(eq(documents.id, id));
    await db.insert(auditLog).values({
      actorId: userId,
      action: 'document.deleted',
      targetType: 'document',
      targetId: id,
    });
    res.status(204).end();
  });

  return router;
}

import { documents, documentStates, type Database } from '@inkwell/db';
import { eq } from 'drizzle-orm';
import * as Y from 'yjs';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export async function loadDocument(db: Database, documentId: string, doc: Y.Doc): Promise<void> {
  const [row] = await db
    .select({ state: documentStates.state })
    .from(documentStates)
    .where(eq(documentStates.documentId, documentId));
  if (row !== undefined) {
    Y.applyUpdate(doc, row.state);
  }
}

/** Save `doc`'s current state to Postgres. Returns the size in bytes. */
export async function storeDocument(db: Database, documentId: string, doc: Y.Doc): Promise<number> {
  const state = Y.encodeStateAsUpdate(doc);
  const stateVector = Y.encodeStateVector(doc);
  if (state.byteLength > MAX_DOCUMENT_BYTES) {
    throw new Error(`document too large: ${state.byteLength} bytes`);
  }

  await db.transaction(async (tx) => {
    await tx
      .update(documentStates)
      .set({
        state: Buffer.from(state),
        stateVector: Buffer.from(stateVector),
        sizeBytes: state.byteLength,
        updatedAt: new Date(),
      })
      .where(eq(documentStates.documentId, documentId));

    await tx.update(documents).set({ updatedAt: new Date() }).where(eq(documents.id, documentId));
  });

  return state.byteLength;
}

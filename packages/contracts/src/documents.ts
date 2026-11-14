import { z } from 'zod';

export const DocumentTitle = z.string().trim().min(1).max(200);

export const CreateDocumentBody = z.object({ title: DocumentTitle });
export const RenameDocumentBody = z.object({ title: DocumentTitle });

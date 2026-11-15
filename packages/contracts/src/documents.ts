import { z } from 'zod';

export const DocumentTitle = z.string().trim().min(1).max(200);
export const ShareableRole = z.enum(['editor', 'viewer']);

export const AddMemberBody = z.object({ email: z.email(), role: ShareableRole });
export const ChangeRoleBody = z.object({ role: ShareableRole });

export const CreateDocumentBody = z.object({ title: DocumentTitle });
export const RenameDocumentBody = z.object({ title: DocumentTitle });

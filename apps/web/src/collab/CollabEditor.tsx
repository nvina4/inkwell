import type { HocuspocusProvider } from '@hocuspocus/provider';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { User } from '../auth/AuthContext';
import { colorFor } from './colors';
import { FormatMenu } from './FormatMenu';

interface Props {
  provider: HocuspocusProvider;
  user: User;
  readOnly: boolean;
}

export function CollabEditor({ provider, user, readOnly }: Props) {
  const editor = useEditor(
    {
      editable: !readOnly,

      extensions: [
        StarterKit.configure({ undoRedo: false }),

        Collaboration.configure({ document: provider.document }),

        CollaborationCaret.configure({
          provider,
          user: { id: user.id, name: user.displayName, color: colorFor(user.id) },
        }),
      ],
    },
    [provider, readOnly], // re-create the editor if either changes
  );

  return (
    <>
      {!readOnly && <FormatMenu editor={editor} />}
      <EditorContent editor={editor} className="editor" />
    </>
  );
}

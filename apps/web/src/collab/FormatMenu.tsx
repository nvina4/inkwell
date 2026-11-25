import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';

interface Tool {
  label: string;
  title: string;
  isActive: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
}

const TOOLS: Tool[] = [
  {
    label: 'B',
    title: 'Bold (⌘B)',
    isActive: (editor) => editor.isActive('bold'),
    run: (editor) => editor.chain().focus().toggleBold().run(),
  },

  {
    label: 'I',
    title: 'Italic (⌘I)',
    isActive: (editor) => editor.isActive('italic'),
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },

  {
    label: 'U',
    title: 'Underline (⌘U)',
    isActive: (editor) => editor.isActive('underline'),
    run: (editor) => editor.chain().focus().toggleUnderline().run(),
  },

  {
    label: 'H',
    title: 'Heading',
    isActive: (editor) => editor.isActive('heading', { level: 2 }),
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },

  {
    label: '•',
    title: 'Bullet list',
    isActive: (editor) => editor.isActive('bulletList'),
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },

  {
    label: '“',
    title: 'Quote',
    isActive: (editor) => editor.isActive('blockquote'),
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },

  {
    label: '↗',
    title: 'Link',
    isActive: (editor) => editor.isActive('link'),
    run: (editor) => {
      const previous = (editor.getAttributes('link') as { href?: string }).href ?? '';
      const url = window.prompt('Link address (leave empty to remove the link)', previous);
      if (url === null) return; // cancelled
      const chain = editor.chain().focus().extendMarkRange('link');
      if (url.trim() === '') {
        chain.unsetLink().run();
      } else {
        chain.setLink({ href: url.trim() }).run(); // Tiptap refuses unsafe URLs like javascript:
      }
    },
  },
];

/** A small menu that floats above selected text. Only rendered for people who can edit. */
export function FormatMenu({ editor }: { editor: Editor }) {
  // Re-render when the selection changes, so the active buttons light up correctly.
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => TOOLS.map((tool) => tool.isActive(current)),
  });

  return (
    <BubbleMenu editor={editor} className="format-menu">
      {TOOLS.map((tool, index) => (
        <button
          key={tool.title}
          type="button"
          title={tool.title}
          aria-label={tool.title}
          aria-pressed={active[index] ?? false}
          onClick={() => {
            tool.run(editor);
          }}
        >
          {tool.label}
        </button>
      ))}
    </BubbleMenu>
  );
}

'use client'

import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import {
  AtSign,
  ClipboardList,
  CodeBracketIcon,
  Link2,
  ListBulletIcon,
  NumberedListIcon,
  PhotoIcon,
  Plus,
  Settings,
  TableCellsIcon,
} from '@/components/ui/icons'

function ToolButton({
  label,
  pressed,
  onPress,
  children,
}: {
  label: string
  pressed?: boolean
  onPress: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onPress}
      className={`rd-tool flex min-h-9 min-w-9 items-center justify-center rounded-md px-2 text-sm font-medium ${
        pressed === true
          ? 'bg-accent text-accent-foreground'
          : 'text-muted-foreground hover:bg-muted'
      }`}
    >
      {children}
    </button>
  )
}

function Separator() {
  return (
    <span aria-hidden="true" className="bg-border mx-1 h-5 w-px self-center" />
  )
}

const INACTIVE_SNAPSHOT = {
  bold: false,
  italic: false,
  strike: false,
  code: false,
  link: false,
  h1: false,
  h2: false,
  h3: false,
  bullets: false,
  numbered: false,
  checklist: false,
  quote: false,
  codeBlock: false,
  table: false,
}

function useSnapshot(editor: Editor | null) {
  return (
    useEditorState({
      editor,
      selector: (context) => {
        const current = context.editor
        if (!current) return INACTIVE_SNAPSHOT
        return {
          bold: current.isActive('bold'),
          italic: current.isActive('italic'),
          strike: current.isActive('strike'),
          code: current.isActive('code'),
          link: current.isActive('link'),
          h1: current.isActive('heading', { level: 1 }),
          h2: current.isActive('heading', { level: 2 }),
          h3: current.isActive('heading', { level: 3 }),
          bullets: current.isActive('bulletList'),
          numbered: current.isActive('orderedList'),
          checklist: current.isActive('taskList'),
          quote: current.isActive('blockquote'),
          codeBlock: current.isActive('codeBlock'),
          table: current.isActive('table'),
        }
      },
    }) ?? INACTIVE_SNAPSHOT
  )
}

export interface ToolbarCallbacks {
  onOpenPicker: () => void
  onOpenSettings: () => void
  onOpenLink: () => void
  onOpenImage: () => void
  onMention: () => void
}

export function DesktopToolbar({
  editor,
  callbacks,
  profile = 'plan',
}: {
  editor: Editor
  callbacks: ToolbarCallbacks
  profile?: 'plan' | 'comment'
}) {
  const active = useSnapshot(editor)
  const comment = profile === 'comment'
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="rd-toolbar hidden flex-wrap items-center gap-0.5 sm:flex"
    >
      <ToolButton
        label="Undo"
        onPress={() => editor.chain().focus().undo().run()}
      >
        <span className="text-xs">Undo</span>
      </ToolButton>
      <ToolButton
        label="Redo"
        onPress={() => editor.chain().focus().redo().run()}
      >
        <span className="text-xs">Redo</span>
      </ToolButton>
      <Separator />
      <ToolButton
        label="Bold"
        pressed={active.bold}
        onPress={() => editor.chain().focus().toggleBold().run()}
      >
        <strong>B</strong>
      </ToolButton>
      <ToolButton
        label="Italic"
        pressed={active.italic}
        onPress={() => editor.chain().focus().toggleItalic().run()}
      >
        <em>I</em>
      </ToolButton>
      <ToolButton
        label="Strikethrough"
        pressed={active.strike}
        onPress={() => editor.chain().focus().toggleStrike().run()}
      >
        <s>S</s>
      </ToolButton>
      <ToolButton
        label="Inline code"
        pressed={active.code}
        onPress={() => editor.chain().focus().toggleCode().run()}
      >
        <code>{'<>'}</code>
      </ToolButton>
      <ToolButton
        label="Link"
        pressed={active.link}
        onPress={callbacks.onOpenLink}
      >
        <Link2 className="size-4" />
      </ToolButton>
      {comment ? null : (
        <>
          <Separator />
          <ToolButton
            label="Heading 1"
            pressed={active.h1}
            onPress={() =>
              editor.chain().focus().toggleHeading({ level: 1 }).run()
            }
          >
            H1
          </ToolButton>
          <ToolButton
            label="Heading 2"
            pressed={active.h2}
            onPress={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            H2
          </ToolButton>
          <ToolButton
            label="Heading 3"
            pressed={active.h3}
            onPress={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
          >
            H3
          </ToolButton>
          <Separator />
        </>
      )}
      <ToolButton
        label="Bulleted list"
        pressed={active.bullets}
        onPress={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListBulletIcon className="size-4" />
      </ToolButton>
      <ToolButton
        label="Numbered list"
        pressed={active.numbered}
        onPress={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <NumberedListIcon className="size-4" />
      </ToolButton>
      <ToolButton
        label="Checklist"
        pressed={active.checklist}
        onPress={() => editor.chain().focus().toggleTaskList().run()}
      >
        <ClipboardList className="size-4" />
      </ToolButton>
      <Separator />
      <ToolButton
        label="Quote"
        pressed={active.quote}
        onPress={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <span aria-hidden="true">❝</span>
      </ToolButton>
      <ToolButton
        label="Code block"
        pressed={active.codeBlock}
        onPress={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        <CodeBracketIcon className="size-4" />
      </ToolButton>
      {comment ? null : (
        <ToolButton
          label="Table"
          pressed={active.table}
          onPress={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 2, cols: 2, withHeaderRow: true })
              .run()
          }
        >
          <TableCellsIcon className="size-4" />
        </ToolButton>
      )}
      <ToolButton label="Image" onPress={callbacks.onOpenImage}>
        <PhotoIcon className="size-4" />
      </ToolButton>
      <ToolButton label="Mention member" onPress={callbacks.onMention}>
        <AtSign className="size-4" />
      </ToolButton>
      <Separator />
      <ToolButton label="Insert block" onPress={callbacks.onOpenPicker}>
        <Plus className="size-4" />
      </ToolButton>
      <ToolButton label="Block settings" onPress={callbacks.onOpenSettings}>
        <Settings className="size-4" />
      </ToolButton>
    </div>
  )
}

/** Critical actions only: format, lists, insert, settings. */
export function MobileToolbar({
  editor,
  callbacks,
  profile = 'plan',
}: {
  editor: Editor
  callbacks: ToolbarCallbacks
  profile?: 'plan' | 'comment'
}) {
  const active = useSnapshot(editor)
  const comment = profile === 'comment'
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="rd-toolbar rd-toolbar-mobile flex items-center gap-1 overflow-x-auto sm:hidden"
    >
      <ToolButton
        label="Bold"
        pressed={active.bold}
        onPress={() => editor.chain().focus().toggleBold().run()}
      >
        <strong>B</strong>
      </ToolButton>
      <ToolButton
        label="Italic"
        pressed={active.italic}
        onPress={() => editor.chain().focus().toggleItalic().run()}
      >
        <em>I</em>
      </ToolButton>
      <ToolButton
        label="Link"
        pressed={active.link}
        onPress={callbacks.onOpenLink}
      >
        <Link2 className="size-4" />
      </ToolButton>
      {comment ? null : (
        <ToolButton
          label="Heading 2"
          pressed={active.h2}
          onPress={() =>
            editor.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          H2
        </ToolButton>
      )}
      <ToolButton
        label="Bulleted list"
        pressed={active.bullets}
        onPress={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListBulletIcon className="size-4" />
      </ToolButton>
      <ToolButton
        label="Checklist"
        pressed={active.checklist}
        onPress={() => editor.chain().focus().toggleTaskList().run()}
      >
        <ClipboardList className="size-4" />
      </ToolButton>
      <ToolButton label="Insert block" onPress={callbacks.onOpenPicker}>
        <Plus className="size-4" />
      </ToolButton>
      <ToolButton label="Block settings" onPress={callbacks.onOpenSettings}>
        <Settings className="size-4" />
      </ToolButton>
    </div>
  )
}

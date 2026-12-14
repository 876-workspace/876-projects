'use client'

import './editor.css'

import type { Editor, JSONContent } from '@tiptap/core'
import { EditorContent, ReactNodeViewRenderer, useEditor } from '@tiptap/react'
import { Blockquote } from '@tiptap/extension-blockquote'
import { Bold } from '@tiptap/extension-bold'
import { Code } from '@tiptap/extension-code'
import { CodeBlock } from '@tiptap/extension-code-block'
import { Document } from '@tiptap/extension-document'
import { HardBreak } from '@tiptap/extension-hard-break'
import { Heading } from '@tiptap/extension-heading'
import { HorizontalRule } from '@tiptap/extension-horizontal-rule'
import Image from '@tiptap/extension-image'
import { Italic } from '@tiptap/extension-italic'
import {
  BulletList,
  ListItem,
  ListKeymap,
  OrderedList,
  TaskItem,
  TaskList,
} from '@tiptap/extension-list'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Strike } from '@tiptap/extension-strike'
import { TableKit } from '@tiptap/extension-table'
import { Text } from '@tiptap/extension-text'
import { Dropcursor, Gapcursor, UndoRedo } from '@tiptap/extensions'
import type { RichDoc } from '@876/projects/richdoc'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  BlockOptions,
  BlockSettings,
  BLOCK_CATALOG,
  COMMENT_CATALOG_KEYS,
  filterCatalog,
  type BlockCatalogEntry,
} from './blockmenu.js'
import {
  ArtifactDialog,
  type ArtifactPick,
  type ArtifactSource,
} from '../artifact/artifact-dialog.js'
import { ImageDialog, LinkDialog, ManualReferenceDialog } from './dialogs.js'
import { RichDocReader } from './reader.js'
import { richDocToTiptap, tiptapToRichDoc } from './tiptap/convert.js'
import { RichdocEnsureIds } from './tiptap/ensure-ids.js'
import { setEditReferenceHandler } from './tiptap/host.js'
import { RichdocLink } from './tiptap/link.js'
import {
  RichdocAssumption,
  RichdocAttachment,
  RichdocBlockMeta,
  RichdocBookmark,
  RichdocCallout,
  RichdocCodeReference,
  RichdocDependency,
  RichdocFileReference,
  RichdocIds,
  RichdocMermaid,
  RichdocMention,
  RichdocMove,
  RichdocReference,
  RichdocStructured,
} from './tiptap/nodes.js'
import {
  AssumptionBlockView,
  CalloutBlockView,
  DependencyBlockView,
  MermaidBlockView,
  ReferenceBlockView,
  StructuredBlockView,
} from './nodeviews.js'
import { DesktopToolbar, MobileToolbar } from './toolbar.js'

export interface RichDocEditorMember {
  userId: string
  label: string
}

export interface PickedReference {
  targetType: string
  targetId: string
  title: string
  summary?: string
}

/** Plan editing vs the constrained comment profile. */
export type RichDocEditorProfile = 'plan' | 'comment'

export const COMMENT_REFERENCE_TARGETS: readonly string[] = [
  'issue',
  'goal',
  'software-entity',
]

export interface RichDocEditorProps {
  value: RichDoc
  /** Block menu, toolbar, and reference targets. Defaults to 'plan'. */
  profile?: RichDocEditorProfile
  onChange: (doc: RichDoc) => void
  onSendKey?: (event: KeyboardEvent) => boolean
  members?: RichDocEditorMember[]
  readOnly?: boolean
  label?: string
  onError?: (error: unknown) => void
  /**
   * App-owned target picker (issue search, goal list, …). Resolves the
   * picked target or null when cancelled. Without it, a manual ID dialog
   * is used so the editor works standalone.
   */
  onPickReference?: () => Promise<PickedReference | null>
  /**
   * App-owned artifact list/resolve for the insert dialog. Without it the
   * dialog accepts a manually entered pin.
   */
  artifactSource?: ArtifactSource
}

interface PopupState {
  query: string
  from: number
  to: number
  x: number
  y: number
  above: boolean
}

function popupPosition(
  editor: Editor,
  from: number
): { x: number; y: number; above: boolean } {
  const coords = editor.view.coordsAtPos(from)
  const above = coords.bottom > window.innerHeight * 0.6
  return {
    x: Math.max(8, Math.min(coords.left, window.innerHeight - 320)),
    y: above ? coords.top : coords.bottom + 4,
    above,
  }
}

function detectTrigger(editor: Editor, char: '@' | '/'): PopupState | null {
  const { selection } = editor.state
  if (!selection.empty || selection.from !== selection.to) return null
  const { $from } = selection
  const parent = $from.parent
  if (parent.type.name === 'codeBlock' || parent.type.name === 'richdocMermaid')
    return null
  if (!parent.isTextblock) return null
  const text = parent.textBetween(0, $from.parentOffset, undefined, '￼')
  const match = (
    char === '@' ? /(^|\s)@([\w.+-]*)$/ : /(^|\s)\/([\w-]*)$/
  ).exec(text)
  if (!match) return null
  const query = match[2] ?? ''
  const from = selection.from - query.length - 1
  const { x, y, above } = popupPosition(editor, from)
  return { query, from, to: selection.from, x, y, above }
}

export function RichDocEditor({
  value,
  profile = 'plan',
  onChange,
  onSendKey,
  members = [],
  readOnly = false,
  label = 'Document',
  onError,
  onPickReference,
  artifactSource,
}: RichDocEditorProps) {
  const allowedKeys = profile === 'comment' ? COMMENT_CATALOG_KEYS : undefined
  const [slash, setSlash] = useState<PopupState | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)
  const [mention, setMention] = useState<PopupState | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [sheet, setSheet] = useState<'picker' | 'settings' | null>(null)
  const [sheetQuery, setSheetQuery] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [imageOpen, setImageOpen] = useState(false)
  const [manualRef, setManualRef] = useState<{
    mode: 'insert-reference' | 'insert-dependency' | 'edit-reference'
    pos?: number
    initial?: PickedReference
  } | null>(null)
  const [artifactOpen, setArtifactOpen] = useState(false)

  const onChangeRef = useRef(onChange)
  const onErrorRef = useRef(onError)
  const onPickRef = useRef(onPickReference)
  // Popup keyboard handling must see current slash/mention state, but the
  // useEditor config below is created once; the live handler is installed
  // per render by the effect after pickSlash/pickMention.
  const popupKeyRef = useRef<(event: KeyboardEvent) => boolean>(() => false)
  const lastEmitted = useRef<RichDoc | null>(null)
  useEffect(() => {
    onChangeRef.current = onChange
    onErrorRef.current = onError
    onPickRef.current = onPickReference
  })
  // Mount-only initial content; external updates flow through the sync
  // effect below so typing never fights the host value.
  const [initialContent] = useState<JSONContent>(() => richDocToTiptap(value))

  const applyReferenceRef = useRef<
    (
      mode: 'insert-reference' | 'insert-dependency' | 'edit-reference',
      pos: number | undefined,
      picked: PickedReference
    ) => void
  >(() => {})
  const applyReference = useCallback(
    (
      mode: 'insert-reference' | 'insert-dependency' | 'edit-reference',
      pos: number | undefined,
      picked: PickedReference
    ) => {
      applyReferenceRef.current(mode, pos, picked)
    },
    []
  )

  const openManualRef = useCallback(
    (
      mode: 'insert-reference' | 'insert-dependency' | 'edit-reference',
      pos?: number,
      initial?: PickedReference
    ) => {
      const pick = onPickRef.current
      if (!pick) {
        setManualRef({ mode, pos, initial })
        return
      }
      void pick().then((picked) => {
        if (!picked) return
        applyReference(mode, pos, picked)
      })
    },
    [applyReference]
  )

  const editor = useEditor(
    {
      extensions: [
        // Explicit kit: StarterKit's static Link import would bundle
        // linkifyjs (~60 KiB) even with `link: false`, and its Underline
        // mark has no RichDoc mapping. RichdocLink replaces Link.
        Document,
        Text,
        Paragraph,
        Bold,
        Italic,
        Strike,
        Code,
        Blockquote,
        HardBreak,
        Heading.configure({ levels: [1, 2, 3] }),
        HorizontalRule,
        BulletList,
        OrderedList,
        ListItem,
        ListKeymap,
        CodeBlock.configure({ defaultLanguage: null }),
        Dropcursor,
        Gapcursor,
        UndoRedo,
        TableKit.configure({ table: { resizable: false } }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Image.configure({ allowBase64: false }),
        RichdocLink,
        RichdocMention,
        RichdocReference.extend({
          addNodeView() {
            return ReactNodeViewRenderer(ReferenceBlockView)
          },
        }),
        RichdocDependency.extend({
          addNodeView() {
            return ReactNodeViewRenderer(DependencyBlockView)
          },
        }),
        RichdocCallout.extend({
          addNodeView() {
            return ReactNodeViewRenderer(CalloutBlockView)
          },
        }),
        RichdocAssumption.extend({
          addNodeView() {
            return ReactNodeViewRenderer(AssumptionBlockView)
          },
        }),
        RichdocMermaid.extend({
          addNodeView() {
            return ReactNodeViewRenderer(MermaidBlockView)
          },
        }),
        RichdocAttachment,
        RichdocBookmark,
        RichdocCodeReference,
        RichdocFileReference,
        RichdocStructured.extend({
          addNodeView() {
            return ReactNodeViewRenderer(StructuredBlockView)
          },
        }),
        RichdocIds,
        RichdocBlockMeta,
        RichdocEnsureIds,
        RichdocMove,
      ],
      content: initialContent,
      editable: !readOnly,
      immediatelyRender: false,
      onUpdate: ({ editor: current }) => {
        if (readOnly) return
        try {
          const doc = tiptapToRichDoc(current.getJSON())
          lastEmitted.current = doc
          onChangeRef.current(doc)
        } catch (error) {
          console.error('[richdoc] serialize failed', error)
          onErrorRef.current?.(error)
        }
        if (!current.isFocused) {
          setSlash(null)
          setMention(null)
          return
        }
        setSlash((previous) => {
          const next = detectTrigger(current, '/')
          if ((next?.query ?? null) !== (previous?.query ?? null))
            setSlashIndex(0)
          return next &&
            (previous?.from !== next.from || previous?.query !== next.query)
            ? next
            : previous
        })
        setMention((previous) => {
          const next = detectTrigger(current, '@')
          if ((next?.query ?? null) !== (previous?.query ?? null))
            setMentionIndex(0)
          return next &&
            (previous?.from !== next.from || previous?.query !== next.query)
            ? next
            : previous
        })
      },
      editorProps: {
        attributes: {
          class: 'richdoc-editor',
          'aria-label': label,
        },
        handleKeyDown: (view, event) => {
          if (view.composing || event.isComposing) return false
          return popupKeyRef.current(event)
        },
      },
    },
    [readOnly]
  )

  useEffect(() => {
    if (editor) {
      setEditReferenceHandler(editor, (pos: number) => {
        const node = editor.state.doc.nodeAt(pos)
        if (!node) return
        const attrs = node.attrs as Record<string, unknown>
        openManualRef('edit-reference', pos, {
          targetType:
            typeof attrs.targetType === 'string' ? attrs.targetType : 'issue',
          targetId: typeof attrs.targetId === 'string' ? attrs.targetId : '',
          title: typeof attrs.title === 'string' ? attrs.title : '',
          ...(typeof attrs.summary === 'string' && attrs.summary
            ? { summary: attrs.summary }
            : {}),
        })
      })
    }
  }, [editor, openManualRef])

  useEffect(() => {
    if (!editor || value === lastEmitted.current) return
    try {
      const current = tiptapToRichDoc(editor.getJSON())
      if (JSON.stringify(current.blocks) === JSON.stringify(value.blocks))
        return
      editor.commands.setContent(richDocToTiptap(value), {
        emitUpdate: false,
      })
    } catch (error) {
      console.error('[richdoc] external value rejected', error)
      onErrorRef.current?.(error)
    }
  }, [editor, value])

  const mentionOptions = useCallback(
    (query: string): RichDocEditorMember[] => {
      const needle = query.trim().toLowerCase()
      const options =
        needle === ''
          ? members
          : members.filter(
              (member) =>
                member.label.toLowerCase().includes(needle) ||
                member.userId.toLowerCase().includes(needle)
            )
      return options.slice(0, 8)
    },
    [members]
  )

  const pickSlash = useCallback(
    (entry: BlockCatalogEntry) => {
      if (!editor || !slash) return
      editor
        .chain()
        .focus()
        .deleteRange({ from: slash.from, to: slash.to })
        .run()
      setSlash(null)
      const dialog = entry.run(editor)
      if (dialog === 'image') setImageOpen(true)
      if (dialog === 'reference') openManualRef('insert-reference')
      if (dialog === 'dependency' && profile !== 'comment')
        openManualRef('insert-dependency')
      if (dialog === 'artifact' && profile !== 'comment') setArtifactOpen(true)
      if (dialog === 'mention') {
        editor.chain().focus().insertContent('@').run()
      }
    },
    [editor, slash, openManualRef, profile]
  )

  const pickMention = useCallback(
    (member: RichDocEditorMember) => {
      if (!editor || !mention) return
      editor
        .chain()
        .focus()
        .deleteRange({ from: mention.from, to: mention.to })
        .insertContent({
          type: 'richdocMention',
          attrs: { userId: member.userId, label: member.label },
        })
        .insertContent(' ')
        .run()
      setMention(null)
    },
    [editor, mention]
  )

  useEffect(() => {
    popupKeyRef.current = (event: KeyboardEvent) => {
      if (slash) {
        const entries = filterCatalog(slash.query, allowedKeys)
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          setSlashIndex(
            (index) =>
              (index + (event.key === 'ArrowDown' ? 1 : -1) + entries.length) %
              Math.max(entries.length, 1)
          )
          return true
        }
        if (event.key === 'Enter' && entries.length > 0) {
          pickSlash(entries[slashIndex % entries.length]!)
          return true
        }
        if (event.key === 'Escape') {
          setSlash(null)
          return true
        }
        return false
      }
      if (mention) {
        const options = mentionOptions(mention.query)
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          setMentionIndex(
            (index) =>
              (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) %
              Math.max(options.length, 1)
          )
          return true
        }
        if (event.key === 'Enter' && options.length > 0) {
          pickMention(options[mentionIndex % options.length]!)
          return true
        }
        if (event.key === 'Escape') {
          setMention(null)
          return true
        }
        return false
      }
      // Comment submission comes after mention and slash menu handling.
      return !readOnly && onSendKey?.(event) === true
    }
  })

  useEffect(() => {
    applyReferenceRef.current = (mode, pos, picked: PickedReference) => {
      if (!editor) return
      if (mode === 'edit-reference' && typeof pos === 'number') {
        const node = editor.state.doc.nodeAt(pos)
        if (!node) return
        const tr = editor.state.tr
        tr.setNodeAttribute(pos, 'targetType', picked.targetType)
        tr.setNodeAttribute(pos, 'targetId', picked.targetId)
        tr.setNodeAttribute(pos, 'title', picked.title)
        tr.setNodeAttribute(pos, 'summary', picked.summary ?? null)
        editor.view.dispatch(tr)
        setManualRef(null)
        editor.commands.focus()
        return
      }
      const node: JSONContent =
        mode === 'insert-dependency'
          ? {
              type: 'richdocDependency',
              attrs: {
                targetType: picked.targetType,
                targetId: picked.targetId,
                kind: 'relates-to',
                fallbackTitle: picked.title,
              },
              content: [],
            }
          : {
              type: 'richdocReference',
              attrs: {
                targetType: picked.targetType,
                targetId: picked.targetId,
                title: picked.title,
                summary: picked.summary ?? null,
              },
            }
      editor.chain().focus().insertContent(node).run()
      setManualRef(null)
    }
  }, [editor])

  if (readOnly) {
    return <RichDocReader value={value} />
  }

  const callbacks = editor
    ? {
        onOpenPicker: () => {
          setSheetQuery('')
          setSheet('picker')
        },
        onOpenSettings: () => setSheet('settings'),
        onOpenLink: () => setLinkOpen(true),
        onOpenImage: () => setImageOpen(true),
        onMention: () => {
          editor.chain().focus().insertContent('@').run()
        },
      }
    : null

  const closeSheet = () => {
    setSheet(null)
    editor?.commands.focus()
  }

  return (
    <div className="rd-editor space-y-2">
      {editor && callbacks ? (
        <>
          <DesktopToolbar
            editor={editor}
            callbacks={callbacks}
            profile={profile}
          />
          <MobileToolbar
            editor={editor}
            callbacks={callbacks}
            profile={profile}
          />
        </>
      ) : null}
      <EditorContent editor={editor} />
      {editor && slash ? (
        <div
          role="listbox"
          aria-label="Insert block"
          className="bg-background fixed z-40 w-72 rounded-lg border p-1 shadow-lg"
          style={{
            left: slash.x,
            top: slash.y,
            transform: slash.above ? 'translateY(-100%)' : undefined,
          }}
        >
          {filterCatalog(slash.query, allowedKeys).map((entry, index) => (
            <button
              key={entry.key}
              type="button"
              role="option"
              aria-selected={
                index ===
                slashIndex %
                  Math.max(filterCatalog(slash.query, allowedKeys).length, 1)
              }
              className={`flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left ${
                index ===
                slashIndex %
                  Math.max(filterCatalog(slash.query, allowedKeys).length, 1)
                  ? 'bg-accent'
                  : ''
              }`}
              onMouseDown={(event) => {
                event.preventDefault()
                pickSlash(entry)
              }}
            >
              <span className="text-sm font-medium">{entry.title}</span>
              <span className="text-muted-foreground text-xs">
                {entry.hint}
              </span>
            </button>
          ))}
          {filterCatalog(slash.query, allowedKeys).length === 0 ? (
            <p className="text-muted-foreground px-2 py-3 text-sm">
              No blocks match “{slash.query}”.
            </p>
          ) : null}
        </div>
      ) : null}
      {editor && mention ? (
        <div
          role="listbox"
          aria-label="Mention member"
          className="bg-background fixed z-40 w-64 rounded-lg border p-1 shadow-lg"
          style={{
            left: mention.x,
            top: mention.y,
            transform: mention.above ? 'translateY(-100%)' : undefined,
          }}
        >
          {mentionOptions(mention.query).map((member, index) => (
            <button
              key={member.userId}
              type="button"
              role="option"
              aria-selected={
                index ===
                mentionIndex % Math.max(mentionOptions(mention.query).length, 1)
              }
              className={`flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left ${
                index ===
                mentionIndex % Math.max(mentionOptions(mention.query).length, 1)
                  ? 'bg-accent'
                  : ''
              }`}
              onMouseDown={(event) => {
                event.preventDefault()
                pickMention(member)
              }}
            >
              <span className="text-sm font-medium">{member.label}</span>
            </button>
          ))}
          {mentionOptions(mention.query).length === 0 ? (
            <p className="text-muted-foreground px-2 py-3 text-sm">
              No members match “{mention.query}”.
            </p>
          ) : null}
        </div>
      ) : null}
      {editor && sheet ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={sheet === 'picker' ? 'Insert block' : 'Block settings'}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeSheet()
          }}
        >
          <div className="bg-background rd-sheet w-full space-y-3 rounded-t-xl border p-4 shadow-lg sm:max-w-lg sm:rounded-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {sheet === 'picker' ? 'Insert block' : 'Block settings'}
              </h2>
              <button
                type="button"
                aria-label="Close panel"
                className="rounded-md border px-2 py-1 text-xs"
                onClick={closeSheet}
              >
                Close
              </button>
            </div>
            {sheet === 'picker' ? (
              <>
                <input
                  type="search"
                  aria-label="Filter blocks"
                  placeholder="Filter blocks…"
                  autoFocus
                  className="border-input bg-background w-full rounded-md border px-2 py-1.5 text-sm"
                  value={sheetQuery}
                  onChange={(event) => setSheetQuery(event.target.value)}
                />
                <BlockOptions
                  query={sheetQuery}
                  listId="rd-block-picker"
                  allowedKeys={allowedKeys}
                  onPick={(entry) => {
                    const dialog = entry.run(editor)
                    if (dialog === 'image') {
                      setSheet(null)
                      setImageOpen(true)
                      return
                    }
                    if (dialog === 'reference')
                      openManualRef('insert-reference')
                    if (dialog === 'dependency' && profile !== 'comment')
                      openManualRef('insert-dependency')
                    if (dialog === 'artifact' && profile !== 'comment') {
                      setSheet(null)
                      setArtifactOpen(true)
                      return
                    }
                    if (dialog === 'mention') {
                      editor.chain().focus().insertContent('@').run()
                    }
                    if (!dialog) closeSheet()
                    else setSheet(null)
                  }}
                />
              </>
            ) : (
              <BlockSettings editor={editor} onDone={closeSheet} />
            )}
          </div>
        </div>
      ) : null}
      {editor && linkOpen ? (
        <LinkDialog
          initial={
            typeof editor.getAttributes('link').href === 'string'
              ? (editor.getAttributes('link').href as string)
              : ''
          }
          onApply={(href) => {
            editor.chain().focus().setRichdocLink(href).run()
            setLinkOpen(false)
            editor.commands.focus()
          }}
          onRemove={() => {
            editor.chain().focus().unsetRichdocLink().run()
            setLinkOpen(false)
            editor.commands.focus()
          }}
          onClose={() => {
            setLinkOpen(false)
            editor.commands.focus()
          }}
        />
      ) : null}
      {editor && imageOpen ? (
        <ImageDialog
          onInsert={(attrs) => {
            editor.chain().focus().setImage(attrs).run()
            setImageOpen(false)
            editor.commands.focus()
          }}
          onClose={() => {
            setImageOpen(false)
            editor.commands.focus()
          }}
        />
      ) : null}
      {editor && artifactOpen && profile !== 'comment' ? (
        <ArtifactDialog
          source={artifactSource}
          onApply={(picked: ArtifactPick) => {
            editor
              .chain()
              .focus()
              .insertContent({
                type: 'richdocStructured',
                attrs: {
                  blockType: 'interactive-html',
                  data: {
                    artifactId: picked.artifactId,
                    artifactVersion: picked.version,
                    title: picked.title,
                    ...(picked.description
                      ? { description: picked.description }
                      : {}),
                  },
                },
              })
              .run()
            setArtifactOpen(false)
            editor.commands.focus()
          }}
          onClose={() => {
            setArtifactOpen(false)
            editor.commands.focus()
          }}
        />
      ) : null}
      {editor && manualRef ? (
        <ManualReferenceDialog
          title={
            manualRef.mode === 'insert-dependency'
              ? 'Insert dependency'
              : manualRef.mode === 'edit-reference'
                ? 'Change reference target'
                : 'Insert reference'
          }
          initial={manualRef.initial}
          allowedTargets={
            profile === 'comment' ? COMMENT_REFERENCE_TARGETS : undefined
          }
          onApply={(picked) =>
            applyReference(manualRef.mode, manualRef.pos, picked)
          }
          onClose={() => {
            setManualRef(null)
            editor.commands.focus()
          }}
        />
      ) : null}
    </div>
  )
}

export { BLOCK_CATALOG }

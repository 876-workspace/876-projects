'use client'

import type { Editor, JSONContent } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import {
  createRichDocBlockId,
  RICHDOC_COMMENT_BLOCK_TYPES,
} from '@876/projects/richdoc'
import { useState } from 'react'

import type { RichDocRichText } from '@876/projects/richdoc'
import { collectPreviews, getAttrForm } from './tiptap/fields'
import {
  EditableRichtext,
  FieldControl,
  LabeledField,
  richtextToPlain,
} from './nodeviews'

export type BlockDialogKind =
  'image' | 'reference' | 'dependency' | 'link' | 'mention' | 'artifact'

export interface BlockCatalogEntry {
  key: string
  title: string
  hint: string
  keywords: string
  run: (editor: Editor) => BlockDialogKind | null
}

function text(value: string): JSONContent[] {
  return value === '' ? [] : [{ type: 'text', text: value }]
}

function rich(value: string) {
  return [{ type: 'text', text: value }]
}

function insertNode(editor: Editor, node: JSONContent): null {
  editor
    .chain()
    .focus()
    .insertContent({ ...node, attrs: { ...node.attrs } })
    .run()
  return null
}

function insertStructured(
  editor: Editor,
  blockType: string,
  data: Record<string, unknown>
): null {
  return insertNode(editor, {
    type: 'richdocStructured',
    attrs: { blockType, data },
  })
}

export const BLOCK_CATALOG: BlockCatalogEntry[] = [
  {
    key: 'paragraph',
    title: 'Paragraph',
    hint: 'Plain text',
    keywords: 'paragraph text plain',
    run: (editor) =>
      insertNode(editor, { type: 'paragraph', content: text('') }),
  },
  {
    key: 'heading-1',
    title: 'Heading 1',
    hint: 'Section title',
    keywords: 'heading h1 title section',
    run: (editor) =>
      insertNode(editor, {
        type: 'heading',
        attrs: { level: 1 },
        content: [],
      }),
  },
  {
    key: 'heading-2',
    title: 'Heading 2',
    hint: 'Subsection title',
    keywords: 'heading h2 subtitle',
    run: (editor) =>
      insertNode(editor, {
        type: 'heading',
        attrs: { level: 2 },
        content: [],
      }),
  },
  {
    key: 'heading-3',
    title: 'Heading 3',
    hint: 'Sub-subsection title',
    keywords: 'heading h3',
    run: (editor) =>
      insertNode(editor, {
        type: 'heading',
        attrs: { level: 3 },
        content: [],
      }),
  },
  {
    key: 'bulleted-list',
    title: 'Bulleted list',
    hint: 'Unordered items',
    keywords: 'bullet list unordered bullets',
    run: (editor) => {
      editor.chain().focus().toggleBulletList().run()
      return null
    },
  },
  {
    key: 'numbered-list',
    title: 'Numbered list',
    hint: 'Ordered items',
    keywords: 'numbered ordered list numbers',
    run: (editor) => {
      editor.chain().focus().toggleOrderedList().run()
      return null
    },
  },
  {
    key: 'checklist',
    title: 'Checklist',
    hint: 'Checkable tasks',
    keywords: 'checklist task todo checkbox',
    run: (editor) => {
      editor.chain().focus().toggleTaskList().run()
      return null
    },
  },
  {
    key: 'quote',
    title: 'Quote',
    hint: 'Quoted passage',
    keywords: 'quote blockquote cite',
    run: (editor) => {
      editor.chain().focus().toggleBlockquote().run()
      return null
    },
  },
  {
    key: 'callout',
    title: 'Callout',
    hint: 'Highlighted aside',
    keywords: 'callout aside admonition note info warning',
    run: (editor) =>
      insertNode(editor, {
        type: 'richdocCallout',
        attrs: { tone: 'info', title: null },
        content: [],
      }),
  },
  {
    key: 'code',
    title: 'Code block',
    hint: 'Fenced source',
    keywords: 'code block fence source snippet',
    run: (editor) => {
      editor.chain().focus().toggleCodeBlock().run()
      return null
    },
  },
  {
    key: 'divider',
    title: 'Divider',
    hint: 'Horizontal rule',
    keywords: 'divider rule separator hr',
    run: (editor) => {
      editor.chain().focus().setHorizontalRule().run()
      return null
    },
  },
  {
    key: 'table',
    title: 'Table',
    hint: 'Two-by-two grid',
    keywords: 'table grid columns rows',
    run: (editor) => {
      editor
        .chain()
        .focus()
        .insertTable({ rows: 2, cols: 2, withHeaderRow: true })
        .run()
      return null
    },
  },
  {
    key: 'image',
    title: 'Image',
    hint: 'Referenced by URL',
    keywords: 'image picture photo media',
    run: () => 'image',
  },
  {
    key: 'attachment',
    title: 'Attachment',
    hint: 'Linked file',
    keywords: 'attachment file download',
    run: (editor) =>
      insertNode(editor, {
        type: 'richdocAttachment',
        attrs: {
          url: '',
          filename: 'Untitled attachment',
          byteSize: null,
          mimeType: null,
        },
      }),
  },
  {
    key: 'bookmark',
    title: 'Bookmark',
    hint: 'Link card',
    keywords: 'bookmark link card url',
    run: (editor) =>
      insertNode(editor, {
        type: 'richdocBookmark',
        attrs: { url: '', title: null, description: null, siteName: null },
      }),
  },
  {
    key: 'mention',
    title: 'Mention',
    hint: 'Notify a member',
    keywords: 'mention user member notify at',
    run: () => 'mention',
  },
  {
    key: 'reference',
    title: 'Project reference',
    hint: 'Phase, issue, run, entity',
    keywords: 'reference issue phase run entity link project',
    run: () => 'reference',
  },
  {
    key: 'interactive-html',
    title: 'Interactive artifact',
    hint: 'Pinned HTML version',
    keywords: 'artifact interactive html embed widget visualization',
    run: () => 'artifact',
  },
  {
    key: 'decision',
    title: 'Decision',
    hint: 'Recorded choice',
    keywords: 'decision choice adr',
    run: (editor) =>
      insertStructured(editor, 'decision', {
        title: rich('New decision'),
        status: 'proposed',
        content: rich('Describe the decision.'),
      }),
  },
  {
    key: 'risk',
    title: 'Risk',
    hint: 'Tracked risk',
    keywords: 'risk threat mitigation',
    run: (editor) =>
      insertStructured(editor, 'risk', {
        title: rich('New risk'),
        severity: 'medium',
        content: rich('Describe the risk.'),
      }),
  },
  {
    key: 'assumption',
    title: 'Assumption',
    hint: 'Assumption or unknown',
    keywords: 'assumption unknown hypothesis',
    run: (editor) =>
      insertNode(editor, {
        type: 'richdocAssumption',
        attrs: { kind: 'assumption', status: 'open' },
        content: [],
      }),
  },
  {
    key: 'acceptance-criteria',
    title: 'Acceptance criteria',
    hint: 'Pass/fail list',
    keywords: 'acceptance criteria requirements done',
    run: (editor) =>
      insertStructured(editor, 'acceptance-criteria', {
        items: [
          {
            id: createRichDocBlockId(),
            content: rich('New criterion'),
            status: 'pending',
          },
        ],
      }),
  },
  {
    key: 'verification-check',
    title: 'Verification check',
    hint: 'Checked evidence',
    keywords: 'verification check test evidence qa',
    run: (editor) =>
      insertStructured(editor, 'verification-check', {
        items: [
          {
            id: createRichDocBlockId(),
            content: rich('New check'),
            status: 'pending',
          },
        ],
      }),
  },
  {
    key: 'dependency',
    title: 'Dependency',
    hint: 'Blocks / blocked by',
    keywords: 'dependency blocks blocked relates',
    run: () => 'dependency',
  },
  {
    key: 'code-reference',
    title: 'Code reference',
    hint: 'Repository location',
    keywords: 'code reference repository file line symbol',
    run: (editor) =>
      insertNode(editor, {
        type: 'richdocCodeReference',
        attrs: {
          repository: null,
          ref: null,
          path: '',
          startLine: null,
          endLine: null,
          symbol: null,
          fallbackTitle: 'Untitled code reference',
          snippet: null,
        },
      }),
  },
  {
    key: 'file-reference',
    title: 'File reference',
    hint: 'Document location',
    keywords: 'file reference document path',
    run: (editor) =>
      insertNode(editor, {
        type: 'richdocFileReference',
        attrs: {
          path: '',
          symbol: null,
          fallbackTitle: 'Untitled file reference',
          snippet: null,
        },
      }),
  },
  {
    key: 'timeline',
    title: 'Timeline',
    hint: 'Dated entries',
    keywords: 'timeline milestone schedule dates',
    run: (editor) =>
      insertStructured(editor, 'timeline', {
        title: rich('New timeline'),
        entries: [{ label: rich('New entry') }],
      }),
  },
  {
    key: 'architecture',
    title: 'Architecture',
    hint: 'Nodes and flows',
    keywords: 'architecture diagram nodes flows system',
    run: (editor) =>
      insertStructured(editor, 'architecture', {
        title: rich('New diagram'),
        nodes: [{ key: 'a', label: 'A' }],
        flows: [],
      }),
  },
  {
    key: 'mermaid',
    title: 'Mermaid diagram',
    hint: 'Diagram source',
    keywords: 'mermaid diagram graph chart source',
    run: (editor) =>
      insertNode(editor, {
        type: 'richdocMermaid',
        attrs: { title: null, description: null },
        content: [],
      }),
  },
  {
    key: 'comparison',
    title: 'Comparison',
    hint: 'Side-by-side columns',
    keywords: 'comparison versus columns options',
    run: (editor) =>
      insertStructured(editor, 'comparison', {
        title: rich('New comparison'),
        columns: [
          { heading: rich('Option A'), items: [rich('Pro')] },
          { heading: rich('Option B'), items: [rich('Con')] },
        ],
      }),
  },
  {
    key: 'before-after',
    title: 'Before / after',
    hint: 'Two states',
    keywords: 'before after migration change states',
    run: (editor) =>
      insertStructured(editor, 'before-after', {
        title: rich('New comparison'),
        before: { content: rich('Before.') },
        after: { content: rich('After.') },
      }),
  },
  {
    key: 'implementation-sequence',
    title: 'Implementation sequence',
    hint: 'Ordered steps',
    keywords: 'sequence steps implementation order plan',
    run: (editor) =>
      insertStructured(editor, 'implementation-sequence', {
        title: rich('New sequence'),
        steps: [{ label: rich('New step') }],
      }),
  },
  {
    key: 'api-sample',
    title: 'API sample',
    hint: 'Request and response',
    keywords: 'api sample endpoint request response rest',
    run: (editor) =>
      insertStructured(editor, 'api-sample', {
        title: rich('New sample'),
        method: 'GET',
        endpoint: '/',
        language: 'json',
      }),
  },
  {
    key: 'ui-mockup',
    title: 'UI mockup',
    hint: 'Annotated frame',
    keywords: 'ui mockup mock frame wireframe design',
    run: (editor) =>
      insertStructured(editor, 'ui-mockup', {
        title: rich('New mockup'),
        viewport: 'desktop',
      }),
  },
  {
    key: 'change-summary',
    title: 'Change summary',
    hint: 'Grouped changes',
    keywords: 'change summary changelog release notes',
    run: (editor) =>
      insertStructured(editor, 'change-summary', {
        title: rich('New summary'),
        changes: [{ kind: 'added', summary: rich('New change') }],
      }),
  },
]

/**
 * Comment-profile catalog keys: the compact subset plus inline mentions.
 * Derived from the canonical profile so API and UI can never drift.
 */
export const COMMENT_CATALOG_KEYS: readonly string[] = [
  ...RICHDOC_COMMENT_BLOCK_TYPES,
  'mention',
]

export function filterCatalog(
  query: string,
  allowedKeys?: readonly string[]
): BlockCatalogEntry[] {
  const pool = allowedKeys
    ? BLOCK_CATALOG.filter((entry) => allowedKeys.includes(entry.key))
    : BLOCK_CATALOG
  const needle = query.trim().toLowerCase()
  if (needle === '') return pool
  return pool.filter(
    (entry) =>
      entry.title.toLowerCase().includes(needle) ||
      entry.keywords.includes(needle)
  )
}

const menuClass =
  'bg-background max-h-72 overflow-y-auto rounded-lg border p-1 shadow-lg'

/** Shared list renderer for slash, picker, and bottom sheet. */
export function BlockOptions({
  query,
  onPick,
  listId,
  allowedKeys,
}: {
  query: string
  onPick: (entry: BlockCatalogEntry) => void
  listId: string
  allowedKeys?: readonly string[]
}) {
  const entries = filterCatalog(query, allowedKeys)
  if (entries.length === 0) {
    return (
      <p className="text-muted-foreground px-2 py-3 text-sm">
        No blocks match “{query}”.
      </p>
    )
  }
  return (
    <ul
      role="listbox"
      aria-label="Insert block"
      id={listId}
      className={menuClass}
    >
      {entries.map((entry) => (
        <li key={entry.key} role="option" aria-selected="false">
          <button
            type="button"
            className="hover:bg-muted flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left"
            onClick={() => onPick(entry)}
          >
            <span className="text-sm font-medium">{entry.title}</span>
            <span className="text-muted-foreground text-xs">{entry.hint}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Current depth-zero block position, or the node selection position. */
export function currentBlockRange(
  editor: Editor
): { pos: number; node: { type: { name: string } } } | null {
  const { selection } = editor.state
  if (selection instanceof NodeSelection) {
    const node = editor.state.doc.nodeAt(selection.from)
    if (!node) return null
    return { pos: selection.from, node }
  }
  const { $from } = selection
  if ($from.depth === 0) return null
  const index = $from.index(0)
  let pos = 0
  for (let i = 0; i < index; i += 1) {
    pos += editor.state.doc.child(i).nodeSize
  }
  const node = editor.state.doc.child(index)
  return { pos, node }
}

export function BlockSettings({
  editor,
  onDone,
}: {
  editor: Editor
  onDone: () => void
}) {
  const [, force] = useState(0)
  const range = currentBlockRange(editor)
  const nodeType = range?.node.type.name ?? ''
  const form = getAttrForm(nodeType)
  const node = range ? editor.state.doc.nodeAt(range.pos) : null
  if (!range || !node) return null
  const setAttr = (attr: string, value: unknown) => {
    editor.view.dispatch(
      editor.state.tr.setNodeAttribute(range.pos, attr, value ?? null)
    )
    force((count) => count + 1)
  }
  const caption =
    nodeType === 'table' || nodeType === 'image'
      ? (node.attrs.caption as { type?: unknown }[] | null)
      : null
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold">
        {form ? form.title : 'Block settings'}
      </h2>
      {form
        ? form.fields.map((field) => {
            const id = `rd-setting-${field.attr}`
            const raw = node.attrs[field.attr] as string | number | null
            return (
              <LabeledField
                key={field.attr}
                id={id}
                label={field.label}
                required={field.required}
              >
                <FieldControl
                  id={id}
                  kind={field.kind}
                  value={raw ?? undefined}
                  options={field.options}
                  min={field.min}
                  required={field.required}
                  urlKind={field.urlKind}
                  onCommit={(value) => setAttr(field.attr, value)}
                />
              </LabeledField>
            )
          })
        : null}
      {caption !== null ? (
        <EditableRichtext
          id="rd-setting-caption"
          label="Caption"
          content={(Array.isArray(caption) ? caption : []) as RichDocRichText}
          onSave={(content) => setAttr('caption', content)}
        />
      ) : null}
      {!form && caption === null ? (
        <p className="text-muted-foreground text-sm">
          This block has no settings. Use move, copy, or delete below.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-md border px-2 py-1 text-xs"
          onClick={() => {
            editor.commands.moveBlockUp()
          }}
        >
          Move up
        </button>
        <button
          type="button"
          className="rounded-md border px-2 py-1 text-xs"
          onClick={() => {
            editor.commands.moveBlockDown()
          }}
        >
          Move down
        </button>
        <button
          type="button"
          className="rounded-md border px-2 py-1 text-xs"
          onClick={() => {
            void copyText(blockPlainText(node))
          }}
        >
          Copy text
        </button>
        <button
          type="button"
          className="border-destructive text-destructive rounded-md border px-2 py-1 text-xs"
          onClick={() => {
            const size = node.nodeSize
            editor.view.dispatch(
              editor.state.tr.delete(range.pos, range.pos + size)
            )
            onDone()
          }}
        >
          Delete block
        </button>
      </div>
    </div>
  )
}

function blockPlainText(node: {
  type: { name: string }
  textContent: string
  attrs: Record<string, unknown>
}): string {
  if (node.textContent !== '') return node.textContent
  if (node.type.name !== 'richdocStructured') return ''
  const data =
    typeof node.attrs.data === 'object' && node.attrs.data !== null
      ? (node.attrs.data as Record<string, unknown>)
      : {}
  return collectPreviews(String(node.attrs.blockType ?? ''), data)
    .map((preview) => `${preview.label}: ${richtextToPlain(preview.content)}`)
    .join('\n')
}

async function copyText(value: string): Promise<void> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    await navigator.clipboard.writeText(value)
    return
  }
  throw new Error('Clipboard is unavailable.')
}

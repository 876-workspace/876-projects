import type { JSONContent } from '@tiptap/core'
import {
  createRichDocBlockId,
  isAllowedRichDocUrl,
  type RichDoc,
  type RichDocBulletItem,
  type RichDocChecklistItem,
  type RichDocInlineNode,
  type RichDocMark,
  type RichDocRichText,
} from '@876/projects/richdoc'

/**
 * Spike Tiptap conversion. Maps the spike subset between Tiptap JSONContent
 * and RichDoc. Unknown native nodes fail visibly via SpikeConversionError
 * instead of dropping content.
 *
 * Documented losses (same as the Editor.js spike):
 * - numbered-list `start` drops (no stock ordered-list counter);
 * - mermaid `title`/`description` drop (source rides as editable text);
 * - image `width`/`height` drop;
 * - callout `title` and table/image `caption` flatten to plain text.
 * Dependency `note` stays editable inline content (rich in both spikes:
 * Tiptap inline nodes here, HTML in the Editor.js spike).
 */

export class SpikeConversionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SpikeConversionError'
  }
}

function appendNode(
  nodes: RichDocInlineNode[],
  text: string,
  marks: RichDocMark[]
): void {
  if (text.length === 0) return
  const last = nodes[nodes.length - 1]
  if (
    last?.type === 'text' &&
    JSON.stringify(last.marks ?? []) === JSON.stringify(marks)
  ) {
    last.text += text
    return
  }
  nodes.push(
    marks.length > 0
      ? { type: 'text', text, marks: [...marks] }
      : { type: 'text', text }
  )
}

function inlineToNodes(richtext: RichDocRichText): JSONContent[] {
  const out: JSONContent[] = []
  for (const node of richtext) {
    if (node.type === 'mention') {
      out.push({
        type: 'spikeMention',
        attrs: { userId: node.userId, label: node.label },
      })
      continue
    }
    const marks: NonNullable<JSONContent['marks']> = []
    for (const mark of node.marks ?? []) {
      if (mark.type === 'link') {
        marks.push({ type: 'link', attrs: { href: mark.href } })
      } else {
        marks.push({ type: mark.type })
      }
    }
    out.push(
      marks.length > 0
        ? { type: 'text', text: node.text, marks }
        : { type: 'text', text: node.text }
    )
  }
  return out
}

function nodesToInline(
  nodes: readonly JSONContent[] | undefined
): RichDocRichText {
  const out: RichDocInlineNode[] = []
  for (const node of nodes ?? []) {
    if (node.type === 'spikeMention') {
      const userId = String(node.attrs?.userId ?? '')
      const label =
        typeof node.attrs?.label === 'string' && node.attrs.label.length > 0
          ? node.attrs.label
          : userId
      if (userId.length > 0) {
        out.push({ type: 'mention', userId, label })
      }
      continue
    }
    if (node.type !== 'text') continue
    const marks: RichDocMark[] = []
    for (const mark of node.marks ?? []) {
      if (
        mark.type === 'bold' ||
        mark.type === 'italic' ||
        mark.type === 'strike' ||
        mark.type === 'code'
      ) {
        marks.push({ type: mark.type })
      } else if (
        mark.type === 'link' &&
        typeof mark.attrs?.href === 'string' &&
        isAllowedRichDocUrl(mark.attrs.href, 'link')
      ) {
        marks.push({ type: 'link', href: mark.attrs.href })
      }
    }
    appendNode(out, node.text ?? '', marks)
  }
  return out
}

function richTextToPlain(nodes: RichDocRichText): string {
  return nodes
    .map((node) => (node.type === 'mention' ? node.label : node.text))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

function readId(node: JSONContent, createId: () => string): string {
  return typeof node.attrs?.richdocId === 'string' &&
    node.attrs.richdocId.length > 0
    ? node.attrs.richdocId
    : createId()
}

function listItemsToNodes(
  items: RichDocBulletItem[],
  ordered: boolean
): JSONContent[] {
  return items.map((item) => ({
    type: 'listItem',
    attrs: { richdocId: item.id },
    content: [
      {
        type: 'paragraph',
        attrs: { richdocId: null },
        content: inlineToNodes(item.content),
      },
      ...(item.children.length > 0
        ? [
            {
              type: ordered ? 'orderedList' : 'bulletList',
              attrs: { richdocId: null },
              content: listItemsToNodes(item.children, ordered),
            },
          ]
        : []),
    ],
  }))
}

function listItemChildren(
  node: JSONContent,
  createId: () => string
): RichDocBulletItem[] {
  const out: RichDocBulletItem[] = []
  for (const child of node.content ?? []) {
    if (child.type === 'bulletList' || child.type === 'orderedList') {
      for (const item of child.content ?? []) {
        if (item.type === 'listItem') out.push(listItemToRich(item, createId))
      }
    }
  }
  return out
}

function listItemContent(node: JSONContent): JSONContent[] {
  const first = node.content?.[0]
  if (first?.type === 'paragraph') return first.content ?? []
  return []
}

function listItemToRich(
  node: JSONContent,
  createId: () => string
): RichDocBulletItem {
  return {
    id: readId(node, createId),
    content: nodesToInline(listItemContent(node)),
    children: listItemChildren(node, createId),
  }
}

function checklistItemsToNodes(items: RichDocChecklistItem[]): JSONContent[] {
  return items.map((item) => ({
    type: 'taskItem',
    attrs: { checked: item.checked === true, richdocId: item.id },
    content: [
      {
        type: 'paragraph',
        attrs: { richdocId: null },
        content: inlineToNodes(item.content),
      },
      ...(item.children.length > 0
        ? [
            {
              type: 'taskList',
              attrs: { richdocId: null },
              content: checklistItemsToNodes(item.children),
            },
          ]
        : []),
    ],
  }))
}

function taskItemToRich(
  node: JSONContent,
  createId: () => string
): RichDocChecklistItem {
  const children: RichDocChecklistItem[] = []
  for (const child of node.content ?? []) {
    if (child.type === 'taskList') {
      for (const item of child.content ?? []) {
        if (item.type === 'taskItem')
          children.push(taskItemToRich(item, createId))
      }
    }
  }
  return {
    id: readId(node, createId),
    content: nodesToInline(listItemContent(node)),
    checked: node.attrs?.checked === true,
    children,
  }
}

function firstParagraphContent(node: JSONContent | undefined): JSONContent[] {
  if (node?.type === 'paragraph') return node.content ?? []
  return []
}

function plainAttr(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** Canonical RichDoc to native Tiptap JSONContent. Block IDs carry over. */
export function richDocToTiptap(doc: RichDoc): JSONContent {
  return {
    type: 'doc',
    content: doc.blocks.map((block): JSONContent => {
      const data = block.data as Record<string, unknown>
      const richtext = (value: unknown): RichDocRichText =>
        (Array.isArray(value) ? value : []) as RichDocRichText
      const inline = (value: unknown): JSONContent[] =>
        inlineToNodes(richtext(value))
      const id = { richdocId: block.id }
      switch (block.type) {
        case 'paragraph':
          return { type: 'paragraph', attrs: id, content: inline(data.content) }
        case 'heading':
          return {
            type: 'heading',
            attrs: { level: data.level, ...id },
            content: inline(data.content),
          }
        case 'bulleted-list':
          return {
            type: 'bulletList',
            attrs: id,
            content: listItemsToNodes(data.items as RichDocBulletItem[], false),
          }
        case 'numbered-list':
          // Stock ordered list has no start counter; the start value drops.
          return {
            type: 'orderedList',
            attrs: id,
            content: listItemsToNodes(data.items as RichDocBulletItem[], true),
          }
        case 'checklist':
          return {
            type: 'taskList',
            attrs: id,
            content: checklistItemsToNodes(
              data.items as RichDocChecklistItem[]
            ),
          }
        case 'quote':
          return {
            type: 'blockquote',
            attrs: {
              attribution: (data.attribution as string | undefined) ?? null,
              ...id,
            },
            content: [
              {
                type: 'paragraph',
                attrs: { richdocId: null },
                content: inline(data.content),
              },
            ],
          }
        case 'callout':
          return {
            type: 'spikeCallout',
            attrs: {
              tone: data.tone,
              title:
                data.title !== undefined
                  ? richTextToPlain(richtext(data.title))
                  : '',
              ...id,
            },
            content: inline(data.content),
          }
        case 'code':
          return {
            type: 'codeBlock',
            attrs: {
              language: (data.language as string | undefined) ?? null,
              filename: (data.filename as string | undefined) ?? null,
              ...id,
            },
            content:
              typeof data.source === 'string' && data.source.length > 0
                ? [{ type: 'text', text: data.source }]
                : [],
          }
        case 'divider':
          return { type: 'horizontalRule', attrs: id }
        case 'table': {
          const columns = data.columns as {
            header: RichDocRichText
            align?: string
          }[]
          const rows = data.rows as { cells: RichDocRichText[] }[]
          const headerRow: JSONContent = {
            type: 'tableRow',
            attrs: { richdocId: null },
            content: columns.map((column) => ({
              type: 'tableHeader',
              attrs: { align: column.align ?? null, richdocId: null },
              content: [
                {
                  type: 'paragraph',
                  attrs: { richdocId: null },
                  content: inlineToNodes(column.header),
                },
              ],
            })),
          }
          return {
            type: 'table',
            attrs: {
              caption:
                data.caption !== undefined
                  ? richTextToPlain(richtext(data.caption))
                  : null,
              ...id,
            },
            content: [
              headerRow,
              ...rows.map((row) => ({
                type: 'tableRow',
                attrs: { richdocId: null },
                content: row.cells.map((cell, index) => ({
                  type: 'tableCell',
                  attrs: {
                    align: columns[index]?.align ?? null,
                    richdocId: null,
                  },
                  content: [
                    {
                      type: 'paragraph',
                      attrs: { richdocId: null },
                      content: inlineToNodes(cell),
                    },
                  ],
                })),
              })),
            ],
          }
        }
        case 'image':
          return {
            type: 'image',
            attrs: {
              src: data.url,
              alt: (data.alt as string | undefined) ?? '',
              title: null,
              caption:
                data.caption !== undefined
                  ? richTextToPlain(richtext(data.caption))
                  : null,
              ...id,
            },
          }
        case 'reference': {
          const fallback = data.fallback as { title: string; summary?: string }
          return {
            type: 'spikeReference',
            attrs: {
              targetType: data.targetType,
              targetId: data.targetId,
              title: fallback.title,
              summary: fallback.summary ?? null,
              ...id,
            },
          }
        }
        case 'dependency':
          return {
            type: 'spikeDependency',
            attrs: {
              targetType: data.targetType,
              targetId: data.targetId,
              kind: data.kind,
              fallbackTitle: data.fallbackTitle,
              ...id,
            },
            content: data.note !== undefined ? inline(data.note) : [],
          }
        case 'mermaid':
          return {
            type: 'spikeMermaid',
            attrs: { ...id },
            content:
              typeof data.source === 'string' && data.source.length > 0
                ? [{ type: 'text', text: data.source }]
                : [],
          }
        default:
          throw new SpikeConversionError(
            `RichDoc block type "${block.type}" (${block.id}) has no Tiptap spike mapping.`
          )
      }
    }),
  }
}

const REFERENCE_TARGETS = ['phase', 'issue', 'software-entity', 'run']
const DEPENDENCY_RELATIONS = ['blocks', 'blocked-by', 'relates-to']
const CALLOUT_TONES = ['info', 'success', 'warning', 'danger', 'neutral']

function nodeToBlock(
  node: JSONContent,
  createId: () => string
): RichDoc['blocks'][number] {
  const id = readId(node, createId)
  const attrs = (node.attrs ?? {}) as Record<string, unknown>
  switch (node.type) {
    case 'paragraph':
      return {
        id,
        type: 'paragraph',
        data: { content: nodesToInline(node.content) },
      }
    case 'heading': {
      const level = Number(attrs.level ?? 2)
      return {
        id,
        type: 'heading',
        data: {
          level: level === 1 || level === 3 ? level : 2,
          content: nodesToInline(node.content),
        },
      } as RichDoc['blocks'][number]
    }
    case 'bulletList':
      return {
        id,
        type: 'bulleted-list',
        data: {
          items: (node.content ?? [])
            .filter((item) => item.type === 'listItem')
            .map((item) => listItemToRich(item, createId)),
        },
      }
    case 'orderedList':
      return {
        id,
        type: 'numbered-list',
        data: {
          items: (node.content ?? [])
            .filter((item) => item.type === 'listItem')
            .map((item) => listItemToRich(item, createId)),
        },
      }
    case 'taskList':
      return {
        id,
        type: 'checklist',
        data: {
          items: (node.content ?? [])
            .filter((item) => item.type === 'taskItem')
            .map((item) => taskItemToRich(item, createId)),
        },
      }
    case 'blockquote': {
      const attribution = plainAttr(attrs.attribution)
      return {
        id,
        type: 'quote',
        data: {
          content: nodesToInline(firstParagraphContent(node.content?.[0])),
          ...(attribution ? { attribution } : {}),
        },
      }
    }
    case 'spikeCallout': {
      const tone = CALLOUT_TONES.includes(attrs.tone as string)
        ? (attrs.tone as string)
        : 'info'
      const title = plainAttr(attrs.title)
      return {
        id,
        type: 'callout',
        data: {
          tone,
          ...(title ? { title: [{ type: 'text', text: title }] } : {}),
          content: nodesToInline(node.content),
        },
      } as RichDoc['blocks'][number]
    }
    case 'codeBlock': {
      const language = plainAttr(attrs.language)
      const filename = plainAttr(attrs.filename)
      return {
        id,
        type: 'code',
        data: {
          ...(language ? { language } : {}),
          source: (node.content ?? [])
            .map((child) => child.text ?? '')
            .join(''),
          ...(filename ? { filename } : {}),
        },
      }
    }
    case 'horizontalRule':
      return { id, type: 'divider', data: {} }
    case 'table': {
      const rows = node.content ?? []
      const firstRowCells = rows[0]?.content ?? []
      const hasHeader =
        firstRowCells.length > 0 &&
        firstRowCells.every((cell) => cell.type === 'tableHeader')
      const headerCells = hasHeader ? firstRowCells : []
      const bodyRows = hasHeader ? rows.slice(1) : rows
      const width = Math.max(
        headerCells.length,
        ...bodyRows.map((row) => row.content?.length ?? 0)
      )
      if (width === 0) {
        throw new SpikeConversionError(`Empty table on block ${id}.`)
      }
      const cellInline = (cell: JSONContent | undefined): RichDocRichText =>
        nodesToInline(firstParagraphContent(cell?.content?.[0]))
      const columns = Array.from({ length: width }, (_, index) => {
        const headerCell = headerCells[index]
        const align = plainAttr(
          (headerCell?.attrs as Record<string, unknown> | undefined)?.align ??
            (
              bodyRows[0]?.content?.[index]?.attrs as
                Record<string, unknown> | undefined
            )?.align
        )
        return {
          header: hasHeader ? cellInline(headerCell) : [],
          ...(align ? { align } : {}),
        }
      })
      const caption = plainAttr(attrs.caption)
      return {
        id,
        type: 'table',
        data: {
          columns,
          rows: bodyRows.map((row) => ({
            cells: Array.from({ length: width }, (_, index) =>
              cellInline(row.content?.[index])
            ),
          })),
          ...(caption ? { caption: [{ type: 'text', text: caption }] } : {}),
        },
      } as RichDoc['blocks'][number]
    }
    case 'image': {
      const caption = plainAttr(attrs.caption)
      return {
        id,
        type: 'image',
        data: {
          url: typeof attrs.src === 'string' ? attrs.src : '',
          alt: typeof attrs.alt === 'string' ? attrs.alt : '',
          ...(caption ? { caption: [{ type: 'text', text: caption }] } : {}),
        },
      }
    }
    case 'spikeReference': {
      const summary = plainAttr(attrs.summary)
      return {
        id,
        type: 'reference',
        data: {
          targetType: REFERENCE_TARGETS.includes(attrs.targetType as string)
            ? attrs.targetType
            : 'issue',
          targetId: typeof attrs.targetId === 'string' ? attrs.targetId : '',
          fallback: {
            title:
              typeof attrs.title === 'string' && attrs.title.length > 0
                ? attrs.title
                : 'Untitled reference',
            ...(summary ? { summary } : {}),
          },
        },
      } as RichDoc['blocks'][number]
    }
    case 'spikeDependency': {
      const note = nodesToInline(node.content)
      return {
        id,
        type: 'dependency',
        data: {
          targetType: REFERENCE_TARGETS.includes(attrs.targetType as string)
            ? attrs.targetType
            : 'issue',
          targetId: typeof attrs.targetId === 'string' ? attrs.targetId : '',
          kind: DEPENDENCY_RELATIONS.includes(attrs.kind as string)
            ? attrs.kind
            : 'relates-to',
          fallbackTitle:
            typeof attrs.fallbackTitle === 'string' &&
            attrs.fallbackTitle.length > 0
              ? attrs.fallbackTitle
              : 'Untitled dependency',
          ...(note.length > 0 ? { note } : {}),
        },
      } as RichDoc['blocks'][number]
    }
    case 'spikeMermaid':
      return {
        id,
        type: 'mermaid',
        data: {
          source: (node.content ?? [])
            .map((child) => child.text ?? '')
            .join(''),
        },
      }
    default:
      throw new SpikeConversionError(
        `Unsupported Tiptap node "${node.type ?? 'missing'}" on block ${id}.`
      )
  }
}

/** Native Tiptap JSONContent to canonical RichDoc. */
export function tiptapToRichDoc(
  json: JSONContent,
  createId: () => string = createRichDocBlockId
): RichDoc {
  if (json.type !== 'doc') {
    throw new SpikeConversionError('Expected a Tiptap doc node.')
  }
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: (json.content ?? []).map((node) => nodeToBlock(node, createId)),
  }
}

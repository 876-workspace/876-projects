import type { JSONContent } from '@tiptap/core'
import {
  createRichDocBlockId,
  isAllowedRichDocUrl,
  RICHDOC_BLOCK_TYPES,
  richDocBlockAttrsSchema,
  type RichDoc,
  type RichDocBulletItem,
  type RichDocChecklistItem,
  type RichDocInlineNode,
  type RichDocMark,
  type RichDocRichText,
} from '@876/projects/richdoc'

/**
 * Production Tiptap conversion. Maps all 32 RichDoc block types between
 * Tiptap JSONContent and RichDoc. Writing blocks use stock/custom editable
 * nodes; complex planning/visual blocks ride a generic structured carrier
 * with verbatim data. Unknown native nodes and block types fail visibly
 * instead of dropping content.
 *
 * No silent losses: list start, image dimensions, callout titles and
 * table/image captions round-trip (the B1 spike dropped or flattened them).
 */

export class RichdocConversionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RichdocConversionError'
  }
}

const STRUCTURED_BLOCK_TYPES: ReadonlySet<string> = new Set([
  'decision',
  'risk',
  'acceptance-criteria',
  'verification',
  'timeline',
  'architecture',
  'comparison',
  'before-after',
  'implementation-sequence',
  'api-sample',
  'ui-mockup',
  'change-summary',
  'interactive-html',
  'exhibit',
])

const KNOWN_BLOCK_TYPES: ReadonlySet<string> = new Set(RICHDOC_BLOCK_TYPES)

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
        type: 'richdocMention',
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
    const lines = node.text.split('\n')
    lines.forEach((line, index) => {
      if (index > 0) out.push({ type: 'hardBreak' })
      if (line.length > 0)
        out.push(
          marks.length > 0
            ? { type: 'text', text: line, marks }
            : { type: 'text', text: line }
        )
    })
  }
  return out
}

function nodesToInline(
  nodes: readonly JSONContent[] | undefined
): RichDocRichText {
  const out: RichDocInlineNode[] = []
  for (const node of nodes ?? []) {
    if (node.type === 'hardBreak') {
      appendNode(out, '\n', [])
      continue
    }
    if (node.type === 'richdocMention') {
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
  return paragraphContent(node.content, true)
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

function paragraphContent(
  nodes: readonly JSONContent[] | undefined,
  allowNestedLists = false
): JSONContent[] {
  const out: JSONContent[] = []
  let hasParagraph = false
  for (const node of nodes ?? []) {
    if (
      allowNestedLists &&
      (node.type === 'bulletList' ||
        node.type === 'orderedList' ||
        node.type === 'taskList')
    )
      continue
    if (node.type !== 'paragraph')
      throw new RichdocConversionError(
        `Unsupported nested node "${node.type ?? 'missing'}".`
      )
    if (hasParagraph) out.push({ type: 'hardBreak' })
    out.push(...(node.content ?? []))
    hasParagraph = true
  }
  return out
}

function plainAttr(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function numberAttr(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    (value as number) >= 1
    ? (value as number)
    : undefined
}

function richtextAttr(value: unknown): RichDocRichText | undefined {
  if (!Array.isArray(value)) return undefined
  const nodes = value.filter(
    (entry): entry is RichDocInlineNode =>
      typeof entry === 'object' &&
      entry !== null &&
      (entry as { type?: unknown }).type !== undefined
  )
  return nodes.length > 0 ? (nodes as RichDocRichText) : undefined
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
      const id = {
        richdocId: block.id,
        ...(block.attrs ? { richdocAttrs: block.attrs } : {}),
      }
      if (STRUCTURED_BLOCK_TYPES.has(block.type)) {
        return {
          type: 'richdocStructured',
          attrs: { blockType: block.type, data: block.data, ...id },
        }
      }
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
          return {
            type: 'orderedList',
            attrs: {
              start: (data.start as number | undefined) ?? null,
              ...id,
            },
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
            type: 'richdocCallout',
            attrs: {
              tone: data.tone,
              title: (data.title as RichDocRichText | undefined) ?? null,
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
              caption: (data.caption as RichDocRichText | undefined) ?? null,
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
              width: (data.width as number | undefined) ?? null,
              height: (data.height as number | undefined) ?? null,
              caption: (data.caption as RichDocRichText | undefined) ?? null,
              ...id,
            },
          }
        case 'attachment':
          return {
            type: 'richdocAttachment',
            attrs: {
              url: data.url,
              filename: data.filename,
              byteSize: (data.byteSize as number | undefined) ?? null,
              mimeType: (data.mimeType as string | undefined) ?? null,
              ...id,
            },
          }
        case 'bookmark':
          return {
            type: 'richdocBookmark',
            attrs: {
              url: data.url,
              title: (data.title as string | undefined) ?? null,
              description: (data.description as string | undefined) ?? null,
              siteName: (data.siteName as string | undefined) ?? null,
              ...id,
            },
          }
        case 'reference': {
          const fallback = data.fallback as { title: string; summary?: string }
          return {
            type: 'richdocReference',
            attrs: {
              targetType: data.targetType,
              targetId: data.targetId,
              title: fallback.title,
              summary: fallback.summary ?? null,
              ...id,
            },
          }
        }
        case 'assumption':
          return {
            type: 'richdocAssumption',
            attrs: { kind: data.kind, status: data.status, ...id },
            content: inline(data.content),
          }
        case 'dependency':
          return {
            type: 'richdocDependency',
            attrs: {
              targetType: data.targetType,
              targetId: data.targetId,
              kind: data.kind,
              fallbackTitle: data.fallbackTitle,
              ...id,
            },
            content: data.note !== undefined ? inline(data.note) : [],
          }
        case 'code-reference': {
          const fallback = data.fallback as {
            title: string
            snippet?: string
          }
          return {
            type: 'richdocCodeReference',
            attrs: {
              repository: (data.repository as string | undefined) ?? null,
              ref: (data.ref as string | undefined) ?? null,
              path: data.path,
              startLine: (data.startLine as number | undefined) ?? null,
              endLine: (data.endLine as number | undefined) ?? null,
              symbol: (data.symbol as string | undefined) ?? null,
              fallbackTitle: fallback.title,
              snippet: fallback.snippet ?? null,
              ...id,
            },
          }
        }
        case 'file-reference': {
          const fallback = data.fallback as {
            title: string
            snippet?: string
          }
          return {
            type: 'richdocFileReference',
            attrs: {
              path: data.path,
              symbol: (data.symbol as string | undefined) ?? null,
              fallbackTitle: fallback.title,
              snippet: fallback.snippet ?? null,
              ...id,
            },
          }
        }
        case 'mermaid':
          return {
            type: 'richdocMermaid',
            attrs: {
              title: (data.title as RichDocRichText | undefined) ?? null,
              description:
                (data.description as RichDocRichText | undefined) ?? null,
              ...id,
            },
            content:
              typeof data.source === 'string' && data.source.length > 0
                ? [{ type: 'text', text: data.source }]
                : [],
          }
        default:
          throw new RichdocConversionError(
            `RichDoc block type "${block.type}" (${block.id}) has no Tiptap mapping.`
          )
      }
    }),
  }
}

const REFERENCE_TARGETS = ['goal', 'issue', 'software-entity', 'run']
const DEPENDENCY_RELATIONS = ['blocks', 'blocked-by', 'relates-to']
const CALLOUT_TONES = ['info', 'success', 'warning', 'danger', 'neutral']
const ASSUMPTION_KINDS = ['assumption', 'unknown']
const ASSUMPTION_STATUSES = ['open', 'confirmed', 'invalidated']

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
    case 'orderedList': {
      const start = numberAttr(attrs.start)
      return {
        id,
        type: 'numbered-list',
        data: {
          items: (node.content ?? [])
            .filter((item) => item.type === 'listItem')
            .map((item) => listItemToRich(item, createId)),
          ...(start !== undefined ? { start } : {}),
        },
      }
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
          content: nodesToInline(paragraphContent(node.content)),
          ...(attribution ? { attribution } : {}),
        },
      }
    }
    case 'richdocCallout': {
      const tone = CALLOUT_TONES.includes(attrs.tone as string)
        ? (attrs.tone as string)
        : 'info'
      const title = richtextAttr(attrs.title)
      return {
        id,
        type: 'callout',
        data: {
          tone,
          ...(title ? { title } : {}),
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
        throw new RichdocConversionError(`Empty table on block ${id}.`)
      }
      const cellInline = (cell: JSONContent | undefined): RichDocRichText =>
        nodesToInline(paragraphContent(cell?.content))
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
      const caption = richtextAttr(attrs.caption)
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
          ...(caption ? { caption } : {}),
        },
      } as RichDoc['blocks'][number]
    }
    case 'image': {
      const caption = richtextAttr(attrs.caption)
      const width = numberAttr(attrs.width)
      const height = numberAttr(attrs.height)
      return {
        id,
        type: 'image',
        data: {
          url: typeof attrs.src === 'string' ? attrs.src : '',
          alt: typeof attrs.alt === 'string' ? attrs.alt : '',
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
          ...(caption ? { caption } : {}),
        },
      }
    }
    case 'richdocAttachment': {
      const byteSize =
        typeof attrs.byteSize === 'number' &&
        Number.isInteger(attrs.byteSize) &&
        (attrs.byteSize as number) >= 0
          ? (attrs.byteSize as number)
          : undefined
      const mimeType = plainAttr(attrs.mimeType)
      return {
        id,
        type: 'attachment',
        data: {
          url: typeof attrs.url === 'string' ? attrs.url : '',
          filename:
            typeof attrs.filename === 'string' && attrs.filename.length > 0
              ? attrs.filename
              : 'attachment',
          ...(byteSize !== undefined ? { byteSize } : {}),
          ...(mimeType ? { mimeType } : {}),
        },
      } as RichDoc['blocks'][number]
    }
    case 'richdocBookmark': {
      const title = plainAttr(attrs.title)
      const description = plainAttr(attrs.description)
      const siteName = plainAttr(attrs.siteName)
      return {
        id,
        type: 'bookmark',
        data: {
          url: typeof attrs.url === 'string' ? attrs.url : '',
          ...(title ? { title } : {}),
          ...(description ? { description } : {}),
          ...(siteName ? { siteName } : {}),
        },
      } as RichDoc['blocks'][number]
    }
    case 'richdocReference': {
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
    case 'richdocAssumption': {
      const kind = ASSUMPTION_KINDS.includes(attrs.kind as string)
        ? (attrs.kind as string)
        : 'assumption'
      const status = ASSUMPTION_STATUSES.includes(attrs.status as string)
        ? (attrs.status as string)
        : 'open'
      return {
        id,
        type: 'assumption',
        data: {
          kind,
          status,
          content: nodesToInline(node.content),
        },
      } as RichDoc['blocks'][number]
    }
    case 'richdocDependency': {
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
    case 'richdocCodeReference': {
      const repository = plainAttr(attrs.repository)
      const ref = plainAttr(attrs.ref)
      const startLine = numberAttr(attrs.startLine)
      const endLine = numberAttr(attrs.endLine)
      const symbol = plainAttr(attrs.symbol)
      const snippet = plainAttr(attrs.snippet)
      return {
        id,
        type: 'code-reference',
        data: {
          ...(repository ? { repository } : {}),
          ...(ref ? { ref } : {}),
          path: typeof attrs.path === 'string' ? attrs.path : '',
          ...(startLine !== undefined ? { startLine } : {}),
          ...(endLine !== undefined ? { endLine } : {}),
          ...(symbol ? { symbol } : {}),
          fallback: {
            title:
              typeof attrs.fallbackTitle === 'string' &&
              attrs.fallbackTitle.length > 0
                ? attrs.fallbackTitle
                : 'Untitled code reference',
            ...(snippet ? { snippet } : {}),
          },
        },
      } as RichDoc['blocks'][number]
    }
    case 'richdocFileReference': {
      const symbol = plainAttr(attrs.symbol)
      const snippet = plainAttr(attrs.snippet)
      return {
        id,
        type: 'file-reference',
        data: {
          path: typeof attrs.path === 'string' ? attrs.path : '',
          ...(symbol ? { symbol } : {}),
          fallback: {
            title:
              typeof attrs.fallbackTitle === 'string' &&
              attrs.fallbackTitle.length > 0
                ? attrs.fallbackTitle
                : 'Untitled file reference',
            ...(snippet ? { snippet } : {}),
          },
        },
      } as RichDoc['blocks'][number]
    }
    case 'richdocMermaid': {
      const title = richtextAttr(attrs.title)
      const description = richtextAttr(attrs.description)
      return {
        id,
        type: 'mermaid',
        data: {
          source: (node.content ?? [])
            .map((child) => child.text ?? '')
            .join(''),
          ...(title ? { title } : {}),
          ...(description ? { description } : {}),
        },
      }
    }
    case 'richdocStructured': {
      const blockType =
        typeof attrs.blockType === 'string' ? attrs.blockType : ''
      if (
        !STRUCTURED_BLOCK_TYPES.has(blockType) ||
        !KNOWN_BLOCK_TYPES.has(blockType)
      ) {
        throw new RichdocConversionError(
          `Structured node on block ${id} carries unknown block type "${blockType}".`
        )
      }
      const data =
        typeof attrs.data === 'object' && attrs.data !== null
          ? (attrs.data as Record<string, unknown>)
          : {}
      return { id, type: blockType, data } as RichDoc['blocks'][number]
    }
    default:
      throw new RichdocConversionError(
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
    throw new RichdocConversionError('Expected a Tiptap doc node.')
  }
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: (json.content ?? []).map((node) => {
      const block = nodeToBlock(node, createId)
      const attrs = node.attrs?.richdocAttrs
      return attrs == null
        ? block
        : { ...block, attrs: richDocBlockAttrsSchema.parse(attrs) }
    }),
  }
}

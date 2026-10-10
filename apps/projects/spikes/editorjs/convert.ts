import type { OutputBlockData, OutputData } from '@editorjs/editorjs'
import {
  createRichDocBlockId,
  isAllowedRichDocUrl,
  type RichDoc,
  type RichDocBlock,
  type RichDocBulletItem,
  type RichDocChecklistItem,
  type RichDocInlineNode,
  type RichDocMark,
  type RichDocRichText,
} from '@876/projects/richdoc'

/**
 * Spike Editor.js conversion. Text tools store HTML; this module maps the
 * spike subset between that HTML and RichDoc. Unknown native blocks fail
 * visibly via SpikeConversionError instead of dropping content.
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

const MARK_TAGS: Record<string, RichDocMark['type']> = {
  B: 'bold',
  STRONG: 'bold',
  I: 'italic',
  EM: 'italic',
  S: 'strike',
  STRIKE: 'strike',
  DEL: 'strike',
  CODE: 'code',
}

function nodesFromElement(
  element: Element,
  marks: RichDocMark[]
): RichDocInlineNode[] {
  const nodes: RichDocInlineNode[] = []
  for (const child of element.childNodes) {
    if (child.nodeType === child.TEXT_NODE) {
      appendNode(nodes, child.textContent ?? '', marks)
      continue
    }
    if (child.nodeType !== child.ELEMENT_NODE) continue
    const el = child as Element
    const tag = el.tagName
    if (tag === 'BR') {
      appendNode(nodes, '\n', marks)
      continue
    }
    if (tag === 'SPAN' && el.classList.contains('spike-mention')) {
      const userId = el.getAttribute('data-user-id') ?? ''
      const label = el.getAttribute('data-label') ?? el.textContent ?? ''
      if (userId.trim().length > 0 && label.trim().length > 0) {
        nodes.push({ type: 'mention', userId, label })
      } else {
        appendNode(nodes, el.textContent ?? '', marks)
      }
      continue
    }
    if (tag === 'A') {
      const href = el.getAttribute('href') ?? ''
      if (isAllowedRichDocUrl(href, 'link')) {
        nodes.push(...nodesFromElement(el, [...marks, { type: 'link', href }]))
      } else {
        nodes.push(...nodesFromElement(el, marks))
      }
      continue
    }
    const mark = MARK_TAGS[tag]
    if (mark) {
      // Underline has no RichDoc mark; U falls through and keeps its text.
      nodes.push(
        ...nodesFromElement(el, [...marks, { type: mark } as RichDocMark])
      )
      continue
    }
    nodes.push(...nodesFromElement(el, marks))
  }
  return nodes
}

function parseDom(): DOMParser {
  if (typeof DOMParser === 'undefined') {
    throw new SpikeConversionError(
      'Editor.js conversion needs a DOM (browser or jsdom).'
    )
  }
  return new DOMParser()
}

export function editorJsHtmlToRichText(html: string): RichDocRichText {
  const doc = parseDom().parseFromString(`<div>${html}</div>`, 'text/html')
  const root = doc.body.firstElementChild
  if (!root) return []
  return nodesFromElement(root, [])
}

interface EditorJsListItem {
  content?: string
  meta?: { checked?: boolean }
  items?: EditorJsListItem[]
}

function listItemsToRichText(
  items: EditorJsListItem[],
  checklist: true,
  createId: () => string
): RichDocChecklistItem[]
function listItemsToRichText(
  items: EditorJsListItem[],
  checklist: false,
  createId: () => string
): RichDocBulletItem[]
function listItemsToRichText(
  items: EditorJsListItem[],
  checklist: boolean,
  createId: () => string
): RichDocBulletItem[] | RichDocChecklistItem[] {
  return items.map((item) => {
    const content = editorJsHtmlToRichText(item.content ?? '')
    if (checklist) {
      const children = listItemsToRichText(item.items ?? [], true, createId)
      const checklistItem: RichDocChecklistItem = {
        id: createId(),
        content,
        checked: item.meta?.checked === true,
        children,
      }
      return checklistItem
    }
    const children = listItemsToRichText(item.items ?? [], false, createId)
    const bulletItem: RichDocBulletItem = {
      id: createId(),
      content,
      children,
    }
    return bulletItem
  })
}

function blockToRichDoc(
  block: OutputBlockData,
  createId: () => string
): RichDocBlock {
  const id =
    typeof block.id === 'string' && block.id.length > 0 ? block.id : createId()
  const data = (block.data ?? {}) as Record<string, unknown>
  const text = (value: unknown): RichDocRichText =>
    editorJsHtmlToRichText(typeof value === 'string' ? value : '')

  switch (block.type) {
    case 'paragraph':
      return { id, type: 'paragraph', data: { content: text(data.text) } }
    case 'header': {
      const level = Math.min(3, Math.max(1, Number(data.level ?? 1)))
      return {
        id,
        type: 'heading',
        data: { level, content: text(data.text) },
      } as RichDocBlock
    }
    case 'list': {
      const style = data.style as string | undefined
      const rawItems = (data.items ?? []) as EditorJsListItem[]
      if (style === 'ordered') {
        return {
          id,
          type: 'numbered-list',
          data: { items: listItemsToRichText(rawItems, false, createId) },
        }
      }
      if (style === 'checklist') {
        return {
          id,
          type: 'checklist',
          data: { items: listItemsToRichText(rawItems, true, createId) },
        }
      }
      if (style === 'unordered') {
        return {
          id,
          type: 'bulleted-list',
          data: { items: listItemsToRichText(rawItems, false, createId) },
        }
      }
      throw new SpikeConversionError(
        `Unsupported Editor.js list style "${style ?? 'missing'}" on block ${id}.`
      )
    }
    case 'quote':
      return {
        id,
        type: 'quote',
        data: {
          content: text(data.text),
          ...(typeof data.attribution === 'string' &&
          data.attribution.length > 0
            ? { attribution: data.attribution }
            : {}),
        },
      }
    case 'callout': {
      const tones = ['info', 'success', 'warning', 'danger', 'neutral']
      const tone = tones.includes(data.tone as string)
        ? (data.tone as string)
        : 'info'
      return {
        id,
        type: 'callout',
        data: {
          tone,
          ...(typeof data.title === 'string' && data.title.length > 0
            ? { title: [{ type: 'text', text: data.title }] }
            : {}),
          content: text(data.text),
        },
      } as RichDocBlock
    }
    case 'code':
      return {
        id,
        type: 'code',
        data: {
          ...(typeof data.language === 'string' && data.language.length > 0
            ? { language: data.language }
            : {}),
          source: typeof data.code === 'string' ? data.code : '',
          ...(typeof data.filename === 'string' && data.filename.length > 0
            ? { filename: data.filename }
            : {}),
        },
      }
    case 'divider':
      return { id, type: 'divider', data: {} }
    case 'table': {
      const rows = (data.rows ?? []) as string[][]
      const aligns = (data.aligns ?? []) as string[]
      const withHeadings = data.withHeadings !== false && rows.length > 0
      const headerRow = withHeadings ? (rows[0] as string[]) : []
      const bodyRows = withHeadings ? rows.slice(1) : rows
      const width = Math.max(
        headerRow.length,
        ...bodyRows.map((row) => row.length)
      )
      if (width === 0) {
        throw new SpikeConversionError(`Empty table on block ${id}.`)
      }
      const columns = Array.from({ length: width }, (_, index) => ({
        header: withHeadings ? text(headerRow[index] ?? '') : [],
        ...(typeof aligns[index] === 'string' && aligns[index]?.length
          ? { align: aligns[index] }
          : {}),
      }))
      return {
        id,
        type: 'table',
        data: {
          columns,
          rows: bodyRows.map((row) => ({
            cells: Array.from({ length: width }, (_, index) =>
              text(row[index] ?? '')
            ),
          })),
          ...(typeof data.caption === 'string' && data.caption.length > 0
            ? { caption: [{ type: 'text', text: data.caption }] }
            : {}),
        },
      } as RichDocBlock
    }
    case 'image':
      return {
        id,
        type: 'image',
        data: {
          url: typeof data.url === 'string' ? data.url : '',
          alt: typeof data.alt === 'string' ? data.alt : '',
          ...(typeof data.caption === 'string' && data.caption.length > 0
            ? { caption: [{ type: 'text', text: data.caption }] }
            : {}),
        },
      }
    case 'reference':
      return {
        id,
        type: 'reference',
        data: {
          targetType: data.targetType,
          targetId: data.targetId,
          fallback: {
            title: data.title,
            ...(typeof data.summary === 'string' && data.summary.length > 0
              ? { summary: data.summary }
              : {}),
          },
        },
      } as RichDocBlock
    case 'dependency': {
      const note =
        typeof data.note === 'string' && data.note.length > 0
          ? text(data.note)
          : null
      return {
        id,
        type: 'dependency',
        data: {
          targetType: data.targetType,
          targetId: data.targetId,
          kind: data.kind,
          fallbackTitle: data.fallbackTitle,
          ...(note && note.length > 0 ? { note } : {}),
        },
      } as RichDocBlock
    }
    case 'mermaid':
      return {
        id,
        type: 'mermaid',
        data: { source: typeof data.source === 'string' ? data.source : '' },
      }
    default:
      throw new SpikeConversionError(
        `Unsupported Editor.js block type "${block.type}" on block ${id}.`
      )
  }
}

/** Native Editor.js save output to canonical RichDoc. */
export function editorJsToRichDoc(
  data: OutputData,
  createId: () => string = createRichDocBlockId
): RichDoc {
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: (data.blocks ?? []).map((block) => blockToRichDoc(block, createId)),
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function richTextToHtml(nodes: RichDocRichText): string {
  return nodes
    .map((node) => {
      if (node.type === 'mention') {
        return `<span class="spike-mention" data-user-id="${escapeHtml(node.userId)}" data-label="${escapeHtml(node.label)}">@${escapeHtml(node.label)}</span>`
      }
      let out = escapeHtml(node.text).replace(/\n/g, '<br>')
      const marks = node.marks ?? []
      const has = (type: string): boolean =>
        marks.some((mark) => mark.type === type)
      if (has('code')) out = `<code>${out}</code>`
      if (has('strike')) out = `<s>${out}</s>`
      if (has('italic')) out = `<i>${out}</i>`
      if (has('bold')) out = `<b>${out}</b>`
      const link = marks.find((mark) => mark.type === 'link')
      if (link?.type === 'link') {
        out = `<a href="${escapeHtml(link.href)}">${out}</a>`
      }
      return out
    })
    .join('')
}

interface NativeListItem {
  content: string
  meta?: { checked?: boolean }
  items?: NativeListItem[]
}

interface RichListItem {
  content: RichDocRichText
  children: RichListItem[]
  checked?: boolean
}

function richTextItemsToNative(
  items: RichListItem[],
  checklist: boolean
): NativeListItem[] {
  return items.map((item) => ({
    content: richTextToHtml(item.content),
    ...(checklist ? { meta: { checked: item.checked === true } } : {}),
    items: richTextItemsToNative(item.children ?? [], checklist),
  }))
}

function richTextToPlain(nodes: RichDocRichText): string {
  return nodes
    .map((node) => (node.type === 'mention' ? node.label : node.text))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Canonical RichDoc to native Editor.js initial data. Block IDs carry over. */
export function richDocToEditorJs(doc: RichDoc): OutputData {
  return {
    blocks: doc.blocks.map((block): OutputBlockData => {
      const data = block.data as Record<string, unknown>
      const html = (value: unknown): string =>
        richTextToHtml((value ?? []) as RichDocRichText)
      switch (block.type) {
        case 'paragraph':
          return {
            id: block.id,
            type: 'paragraph',
            data: { text: html(data.content) },
          }
        case 'heading':
          return {
            id: block.id,
            type: 'header',
            data: { text: html(data.content), level: data.level },
          }
        case 'bulleted-list':
          return {
            id: block.id,
            type: 'list',
            data: {
              style: 'unordered',
              items: richTextItemsToNative(data.items as RichListItem[], false),
            },
          }
        case 'numbered-list':
          // Stock list tool has no start counter; the start value drops.
          return {
            id: block.id,
            type: 'list',
            data: {
              style: 'ordered',
              items: richTextItemsToNative(data.items as RichListItem[], false),
            },
          }
        case 'checklist':
          return {
            id: block.id,
            type: 'list',
            data: {
              style: 'checklist',
              items: richTextItemsToNative(data.items as RichListItem[], true),
            },
          }
        case 'quote':
          return {
            id: block.id,
            type: 'quote',
            data: {
              text: html(data.content),
              attribution: (data.attribution as string | undefined) ?? '',
            },
          }
        case 'callout':
          return {
            id: block.id,
            type: 'callout',
            data: {
              tone: data.tone,
              title:
                data.title !== undefined
                  ? richTextToPlain(data.title as RichDocRichText)
                  : '',
              text: html(data.content),
            },
          }
        case 'code':
          return {
            id: block.id,
            type: 'code',
            data: {
              code: (data.source as string) ?? '',
              language: (data.language as string | undefined) ?? '',
              filename: (data.filename as string | undefined) ?? '',
            },
          }
        case 'divider':
          return { id: block.id, type: 'divider', data: {} }
        case 'table': {
          const columns = data.columns as {
            header: RichDocRichText
            align?: string
          }[]
          const rows = data.rows as { cells: RichDocRichText[] }[]
          return {
            id: block.id,
            type: 'table',
            data: {
              withHeadings: true,
              aligns: columns.map((column) => column.align ?? ''),
              caption:
                data.caption !== undefined
                  ? richTextToPlain(data.caption as RichDocRichText)
                  : '',
              rows: [
                columns.map((column) => richTextToHtml(column.header)),
                ...rows.map((row) =>
                  row.cells.map((cell) => richTextToHtml(cell))
                ),
              ],
            },
          }
        }
        case 'image':
          return {
            id: block.id,
            type: 'image',
            data: {
              url: data.url,
              alt: data.alt,
              caption:
                data.caption !== undefined
                  ? richTextToPlain(data.caption as RichDocRichText)
                  : '',
            },
          }
        case 'reference': {
          const fallback = data.fallback as { title: string; summary?: string }
          return {
            id: block.id,
            type: 'reference',
            data: {
              targetType: data.targetType,
              targetId: data.targetId,
              title: fallback.title,
              summary: fallback.summary ?? '',
            },
          }
        }
        case 'dependency':
          return {
            id: block.id,
            type: 'dependency',
            data: {
              targetType: data.targetType,
              targetId: data.targetId,
              kind: data.kind,
              fallbackTitle: data.fallbackTitle,
              note: data.note !== undefined ? html(data.note) : '',
            },
          }
        case 'mermaid':
          return {
            id: block.id,
            type: 'mermaid',
            data: { source: (data.source as string) ?? '' },
          }
        default:
          throw new SpikeConversionError(
            `RichDoc block type "${block.type}" (${block.id}) has no Editor.js spike mapping.`
          )
      }
    }),
  }
}

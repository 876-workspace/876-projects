import type { RichDoc, RichDocBlock, RichDocRichText } from './schema.js'
import { resolveExhibit } from '../exhibits/catalog.js'

/**
 * Semantic plain text for search indexing, notifications and previews.
 * Artifact blocks contribute title/description only: executable source never
 * appears in plain text because it never appears in RichDoc.
 */

function inlineText(nodes: RichDocRichText): string {
  return nodes
    .map((node) => {
      if (node.type === 'mention') return `@${node.label}`
      const text = node.text
      const link = node.marks?.find((mark) => mark.type === 'link')
      if (link?.type === 'link') return `${text} (${link.href})`
      return text
    })
    .join('')
}

interface PlainListItem {
  content: RichDocRichText
  children: PlainListItem[]
  checked?: boolean
}

function listText(
  items: PlainListItem[],
  ordered: boolean,
  checklist: boolean,
  depth: number
): string[] {
  const lines: string[] = []
  items.forEach((item, index) => {
    const marker = checklist
      ? item.checked === true
        ? '[x] '
        : '[ ] '
      : ordered
        ? `${index + 1}. `
        : '- '
    lines.push(`${'  '.repeat(depth)}${marker}${inlineText(item.content)}`)
    const children = item.children ?? []
    if (children.length > 0) {
      lines.push(...listText(children, ordered, checklist, depth + 1))
    }
  })
  return lines
}

function blockText(block: RichDocBlock): string[] {
  const data = block.data as Record<string, unknown> & {
    content?: RichDocRichText
  }
  const text = (value: unknown): string =>
    inlineText((value ?? []) as RichDocRichText)

  switch (block.type) {
    case 'exhibit': {
      const resolved = resolveExhibit(block)
      return [
        resolved
          ? resolved.definition.toText(resolved.data)
          : [
              block.data.projection?.title ?? 'Exhibit unavailable',
              block.data.projection?.text,
            ]
              .filter(Boolean)
              .join('\n'),
        block.data.caption,
        block.data.evidence &&
          [
            block.data.evidence.kind,
            block.data.evidence.source,
            block.data.evidence.asOf,
          ]
            .filter(Boolean)
            .join(' · '),
      ].filter((line): line is string => Boolean(line))
    }
    case 'paragraph':
    case 'heading':
    case 'quote':
    case 'assumption':
      return [text(data.content)]
    case 'bulleted-list':
      return listText(data.items as PlainListItem[], false, false, 0)
    case 'numbered-list':
      return listText(data.items as PlainListItem[], true, false, 0)
    case 'checklist':
      return listText(data.items as PlainListItem[], false, true, 0)
    case 'divider':
      return ['---']
    case 'callout':
      return [
        text(data.title !== undefined ? data.title : []),
        text(data.content),
      ].filter((line) => line.length > 0)
    case 'code': {
      const lines: string[] =
        typeof data.source === 'string' && data.source.length > 0
          ? [data.source]
          : []
      if (typeof data.filename === 'string' && data.filename.length > 0) {
        lines.unshift(`File: ${data.filename}`)
      }
      return lines
    }
    case 'table': {
      const columns = data.columns as { header: RichDocRichText }[]
      const rows = data.rows as { cells: RichDocRichText[] }[]
      const lines = [
        columns.map((column) => text(column.header)).join(' | '),
        ...rows.map((row) => row.cells.map((cell) => text(cell)).join(' | ')),
      ]
      if (data.caption !== undefined) lines.push(text(data.caption))
      return lines
    }
    case 'image': {
      const lines: string[] = []
      if (typeof data.alt === 'string' && data.alt.length > 0) {
        lines.push(`Image: ${data.alt}`)
      }
      if (data.caption !== undefined) {
        const caption = text(data.caption)
        if (caption.length > 0) lines.push(caption)
      }
      return lines
    }
    case 'attachment':
      return [`Attachment: ${(data.filename as string) ?? ''}`]
    case 'bookmark': {
      const lines = [
        `${(data.title as string | undefined) ?? (data.url as string)} (${data.url as string})`,
      ]
      if (typeof data.description === 'string') lines.push(data.description)
      return lines
    }
    case 'mermaid':
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        (data.source as string) ?? '',
        ...(data.description !== undefined ? [text(data.description)] : []),
      ].filter((line) => line.length > 0)
    case 'reference': {
      const fallback = data.fallback as { title: string; summary?: string }
      return [
        `${fallback.title}`,
        ...(typeof fallback.summary === 'string' ? [fallback.summary] : []),
      ]
    }
    case 'decision':
      return [
        text(data.title),
        text(data.content),
        ...(
          (data.options as
            { label: string; description?: string }[] | undefined) ?? []
        ).map((o) => `${o.label}${o.description ? `: ${o.description}` : ''}`),
      ].filter((line) => line.length > 0)
    case 'risk': {
      const lines = [text(data.title), text(data.content)]
      if (data.mitigation !== undefined) lines.push(text(data.mitigation))
      return lines.filter((line) => line.length > 0)
    }
    case 'acceptance-criteria':
    case 'verification':
      return (data.items as { content: RichDocRichText; status: string }[]).map(
        (item) => `[${item.status}] ${text(item.content)}`
      )
    case 'dependency':
      return [
        `${data.fallbackTitle as string}`,
        ...(data.note !== undefined ? [text(data.note)] : []),
      ]
    case 'code-reference':
    case 'file-reference': {
      const fallback = data.fallback as { title: string; snippet?: string }
      return [
        `${data.path as string}${typeof data.symbol === 'string' ? ` (${data.symbol})` : ''}`,
        fallback.title,
        ...(typeof fallback.snippet === 'string' ? [fallback.snippet] : []),
      ]
    }
    case 'timeline':
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        ...(
          data.entries as {
            label: RichDocRichText
            status?: string
          }[]
        ).map(
          (entry) =>
            `${text(entry.label)}${entry.status ? ` (${entry.status})` : ''}`
        ),
      ]
    case 'architecture': {
      const nodes = (data.nodes as { key: string; label: string }[]).map(
        (node) => `${node.key}: ${node.label}`
      )
      const flows = (
        (data.flows ?? []) as { from: string; to: string; label?: string }[]
      ).map((flow) => `${flow.from} -> ${flow.to}`)
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        ...(data.summary !== undefined ? [text(data.summary)] : []),
        ...nodes,
        ...flows,
      ]
    }
    case 'comparison':
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        ...(
          data.columns as {
            heading: RichDocRichText
            items: RichDocRichText[]
          }[]
        ).flatMap((column) => [
          text(column.heading),
          ...column.items.map((item) => text(item)),
        ]),
      ]
    case 'before-after': {
      const before = data.before as { content: RichDocRichText }
      const after = data.after as { content: RichDocRichText }
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        `Before: ${text(before.content)}`,
        `After: ${text(after.content)}`,
      ]
    }
    case 'implementation-sequence':
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        ...(
          data.steps as {
            label: RichDocRichText
            detail?: RichDocRichText
          }[]
        ).map((step) =>
          step.detail !== undefined
            ? `${text(step.label)}: ${text(step.detail)}`
            : text(step.label)
        ),
      ]
    case 'api-sample': {
      const lines = [
        ...(data.title !== undefined ? [text(data.title)] : []),
        `${(data.method as string | undefined) ?? ''} ${(data.endpoint as string | undefined) ?? ''}`.trim(),
        ...(['request', 'response'] as const).flatMap((key) =>
          typeof data[key] === 'string' && (data[key] as string).length > 0
            ? [`${key}:`, data[key] as string]
            : []
        ),
      ]
      return lines.filter((line) => line.length > 0)
    }
    case 'ui-mockup':
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        ...(data.description !== undefined ? [text(data.description)] : []),
        ...((data.annotations ?? []) as { label: string; note?: string }[]).map(
          (annotation) =>
            annotation.note
              ? `${annotation.label}: ${annotation.note}`
              : annotation.label
        ),
      ].filter((line) => line.length > 0)
    case 'change-summary':
      return [
        ...(data.title !== undefined ? [text(data.title)] : []),
        ...(data.changes as { kind: string; summary: RichDocRichText }[]).map(
          (change) => `(${change.kind}) ${text(change.summary)}`
        ),
      ]
    case 'interactive-html': {
      const lines = [`Interactive artifact: ${data.title as string}`]
      if (typeof data.description === 'string') lines.push(data.description)
      return lines
    }
    default:
      return []
  }
}

/** Semantic plain text for one document; blocks separated by blank lines. */
export function richDocToPlainText(doc: RichDoc): string {
  const parts: string[] = []
  for (const block of doc.blocks) {
    const lines = blockText(block).filter((line) => line.length > 0)
    if (lines.length > 0) parts.push(lines.join('\n'))
  }
  return parts.join('\n\n')
}

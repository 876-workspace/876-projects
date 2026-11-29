import type {
  RichDoc,
  RichDocBlock,
  RichDocMark,
  RichDocRichText,
} from './schema.js'
import { resolveExhibit } from '../exhibits/catalog.js'
import { escapeMarkdownInline as escapeInline } from './escape.js'
import {
  pushLoss,
  type RichDocLoss,
  type RichDocExportResult,
} from './markdown-contracts.js'

// Export: RichDoc to human-readable Markdown. Reversible for the writing
// subset, references and checks; every other block degrades to readable
// prose with an explicit export loss entry.

export interface RichDocExportOptions {
  artifactUrl?: (artifactId: string, artifactVersion: number) => string
}

function escapeLineStart(line: string): string {
  if (/^(#{1,6}\s|>\s?|[-+*]\s|\d{1,9}[.)]\s|```|~~~|\||\$\$)/.test(line)) {
    return `\\${line}`
  }
  return line
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function codeSpan(text: string): string {
  const runs = text.match(/`+/g) ?? []
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0)
  const fence = '`'.repeat(Math.max(1, longest + 1))
  const padded = text.startsWith('`') || text.endsWith('`') ? ` ${text} ` : text
  return `${fence}${padded}${fence}`
}

function renderInline(
  nodes: RichDocRichText,
  singleLine: boolean,
  losses: RichDocLoss[],
  blockId: string,
  blockType: string
): string {
  return nodes
    .map((node) => {
      if (node.type === 'mention') {
        const cleanLabel = node.label.replace(/[\[\]]/g, '')
        const cleanId = node.userId.replace(/[()\s]/g, '')
        if (cleanLabel !== node.label || cleanId !== node.userId) {
          pushLoss(losses, {
            code: 'markdown/export-loss',
            message: 'Mention sanitized for portable encoding.',
            blockId,
            blockType,
          })
        }
        return `@[${cleanLabel}](user:${cleanId})`
      }
      let out = singleLine
        ? collapseWhitespace(node.text)
        : escapeInline(node.text)
      if (singleLine) out = escapeInline(out)
      const marks = node.marks ?? []
      const has = (type: RichDocMark['type']): boolean =>
        marks.some((mark) => mark.type === type)
      if (has('code'))
        out = codeSpan(singleLine ? collapseWhitespace(node.text) : node.text)
      if (has('strike')) out = `~~${out}~~`
      if (has('italic')) out = `_${out}_`
      if (has('bold')) out = `**${out}**`
      const link = marks.find((mark) => mark.type === 'link')
      if (link?.type === 'link') out = `[${out}](${link.href})`
      return out
    })
    .join('')
}

function renderRichTextBlock(
  content: RichDocRichText,
  losses: RichDocLoss[],
  blockId: string,
  blockType: string
): string {
  return renderInline(content, false, losses, blockId, blockType)
    .split('\n')
    .map(escapeLineStart)
    .join('\n')
}

function quoteLines(text: string): string {
  return text
    .split('\n')
    .map((line) => (line.length > 0 ? `> ${line}` : '>'))
    .join('\n')
}

function linkTitleAttr(value: string): string {
  return collapseWhitespace(value).replace(/"/g, "'")
}

const CALLOUT_ALERTS: Record<string, string> = {
  info: 'NOTE',
  success: 'TIP',
  warning: 'WARNING',
  danger: 'CAUTION',
  neutral: 'NOTE',
}

function fenceFor(source: string): string {
  const runs = source.match(/`+/g) ?? []
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0)
  return '`'.repeat(Math.max(3, longest + 1))
}

interface ExportListItem {
  content: RichDocRichText
  children: ExportListItem[]
}

function exportListItems(
  items: ExportListItem[],
  losses: RichDocLoss[],
  blockId: string,
  blockType: string,
  renderMarker: (item: ExportListItem, index: number, depth: number) => string,
  depth: number
): string[] {
  const lines: string[] = []
  items.forEach((item, index) => {
    const text = renderInline(item.content, true, losses, blockId, blockType)
    lines.push(
      `${'  '.repeat(depth)}${renderMarker(item, index, depth)}${text}`
    )
    const children = item.children ?? []
    if (children.length > 0) {
      lines.push(
        ...exportListItems(
          children,
          losses,
          blockId,
          blockType,
          renderMarker,
          depth + 1
        )
      )
    }
  })
  return lines
}

function exportBlockProse(
  block: RichDocBlock,
  losses: RichDocLoss[],
  options: RichDocExportOptions
): string[] {
  const { id, type } = block
  const data = block.data as Record<string, unknown>
  const text = (value: unknown): string =>
    renderRichTextBlock((value ?? []) as RichDocRichText, losses, id, type)
  const single = (value: unknown): string =>
    renderInline((value ?? []) as RichDocRichText, true, losses, id, type)
  const degraded = (message: string): void => {
    pushLoss(losses, {
      code: 'markdown/export-loss',
      message,
      blockId: id,
      blockType: type,
    })
  }

  switch (type) {
    case 'exhibit': {
      if (block.type !== 'exhibit') return []
      degraded(
        'Exhibit exported as a projection; re-import yields plain blocks.'
      )
      const resolved = resolveExhibit(block)
      const content = resolved
        ? resolved.definition.toMarkdown(resolved.data)
        : [
            block.data.projection?.title ?? 'Exhibit unavailable',
            block.data.projection?.text,
          ]
            .filter((s): s is string => Boolean(s))
            .map(escapeInline)
            .join('\n\n')
      return [
        [
          content,
          block.data.caption && escapeInline(block.data.caption),
          block.data.evidence &&
            [
              block.data.evidence.kind,
              block.data.evidence.source,
              block.data.evidence.asOf,
            ]
              .filter((s): s is string => Boolean(s))
              .map(escapeInline)
              .join(' · '),
        ]
          .filter(Boolean)
          .join('\n\n'),
      ]
    }
    case 'paragraph':
      return [text(data.content)]
    case 'heading':
      return [`${'#'.repeat(data.level as number)} ${single(data.content)}`]
    case 'bulleted-list':
      return [
        exportListItems(
          data.items as ExportListItem[],
          losses,
          id,
          type,
          () => '- ',
          0
        ).join('\n'),
      ]
    case 'numbered-list': {
      const start = (data.start as number | undefined) ?? 1
      return [
        exportListItems(
          data.items as ExportListItem[],
          losses,
          id,
          type,
          (_item, index, depth) =>
            depth === 0 ? `${start + index}. ` : `${index + 1}. `,
          0
        ).join('\n'),
      ]
    }
    case 'checklist':
      return [
        exportListItems(
          data.items as ExportListItem[],
          losses,
          id,
          type,
          (item) =>
            (item as unknown as { checked?: boolean }).checked === true
              ? '- [x] '
              : '- [ ] ',
          0
        ).join('\n'),
      ]
    case 'quote': {
      const lines = quoteLines(text(data.content))
      if (typeof data.attribution === 'string') {
        degraded(
          'Quote attribution exported inline; re-import merges it into content.'
        )
        return [`${lines}\n> — ${escapeInline(data.attribution)}`]
      }
      return [lines]
    }
    case 'divider':
      return ['---']
    case 'callout': {
      const alert = CALLOUT_ALERTS[data.tone as string] ?? 'NOTE'
      if (data.tone === 'neutral') {
        degraded('Neutral callout exported as NOTE; tone normalized.')
      }
      const body = text(data.content)
      if (data.title !== undefined) {
        degraded(
          'Callout title exported as bold lead; re-import merges it into content.'
        )
        return [quoteLines(`[!${alert}] **${single(data.title)}**\n${body}`)]
      }
      return [quoteLines(`[!${alert}]\n${body}`)]
    }
    case 'code': {
      const fence = fenceFor(data.source as string)
      const info = [
        (data.language as string | undefined) ?? '',
        (data.filename as string | undefined) ?? '',
      ]
      const infoString =
        info[0] && info[1]
          ? `${info[0]}:${info[1]}`
          : (info[0] ?? info[1] ?? '')
      return [`${fence}${infoString}\n${data.source as string}\n${fence}`]
    }
    case 'table': {
      const columns = data.columns as {
        header: RichDocRichText
        align?: string
      }[]
      const rows = data.rows as { cells: RichDocRichText[] }[]
      const header = `| ${columns.map((column) => single(column.header)).join(' | ')} |`
      const delimiter = `| ${columns
        .map((column) =>
          column.align === 'center'
            ? ':---:'
            : column.align === 'right'
              ? '---:'
              : column.align === 'left'
                ? ':---'
                : '---'
        )
        .join(' | ')} |`
      const body = rows.map(
        (row) => `| ${row.cells.map((cell) => single(cell)).join(' | ')} |`
      )
      if (data.caption !== undefined) {
        degraded(
          'Table caption exported as emphasis; re-import yields a paragraph.'
        )
        return [
          [header, delimiter, ...body].join('\n') +
            `\n\n*${single(data.caption)}*`,
        ]
      }
      return [[header, delimiter, ...body].join('\n')]
    }
    case 'image': {
      const alt = escapeInline(
        collapseWhitespace((data.alt as string | undefined) ?? '')
      )
      if (data.width !== undefined || data.height !== undefined) {
        degraded('Image dimensions have no Markdown encoding; dropped.')
      }
      if (data.caption !== undefined) {
        degraded(
          'Image caption exported as emphasis; re-import yields a paragraph.'
        )
        return [`![${alt}](${data.url as string})\n\n*${single(data.caption)}*`]
      }
      return [`![${alt}](${data.url as string})`]
    }
    case 'attachment': {
      const filename = escapeInline((data.filename as string) ?? '')
      degraded('Attachment exported as a link; re-import yields a paragraph.')
      if (data.byteSize !== undefined || data.mimeType !== undefined) {
        degraded('Attachment size/type metadata dropped in Markdown.')
      }
      return [`[${filename}](${data.url as string})`]
    }
    case 'bookmark': {
      const title = data.title as string | undefined
      const label = title ? escapeInline(title) : (data.url as string)
      degraded('Bookmark exported as a link; re-import yields a paragraph.')
      const parts = [`[${label}](${data.url as string})`]
      if (data.description !== undefined) {
        degraded(
          'Bookmark description exported as a quote; re-import yields a quote block.'
        )
        parts.push(quoteLines(escapeInline(data.description as string)))
      }
      if (data.siteName !== undefined) {
        degraded('Bookmark site name dropped in Markdown.')
      }
      return [parts.join('\n\n')]
    }
    case 'mermaid': {
      const fence = fenceFor(data.source as string)
      const parts = [`${fence}mermaid\n${data.source as string}\n${fence}`]
      if (data.title !== undefined || data.description !== undefined) {
        degraded(
          'Mermaid title/description exported as prose; re-import yields paragraphs.'
        )
        if (data.title !== undefined) parts.push(text(data.title))
        if (data.description !== undefined) parts.push(text(data.description))
      }
      return [parts.join('\n\n')]
    }
    case 'reference': {
      const fallback = data.fallback as { title: string; summary?: string }
      const summary =
        typeof fallback.summary === 'string'
          ? linkTitleAttr(fallback.summary)
          : undefined
      if (summary !== undefined && summary !== fallback.summary) {
        degraded('Reference summary sanitized for link-title encoding.')
      }
      return [
        `[${escapeInline(fallback.title)}](876:${data.targetType as string}/${data.targetId as string}${summary ? ` "${summary}"` : ''})`,
      ]
    }
    case 'dependency': {
      const kinds = {
        blocks: 'Blocks',
        'blocked-by': 'Blocked by',
        'relates-to': 'Related to',
      } as const
      const kind =
        (kinds as Record<string, string>)[data.kind as string] ?? 'Related to'
      const line =
        `${kind}: [${escapeInline(data.fallbackTitle as string)}]` +
        `(876:${data.targetType as string}/${data.targetId as string})`
      if (data.note !== undefined) {
        degraded(
          'Dependency note exported as a quote; re-import yields a quote block.'
        )
        return [`${line}\n\n${quoteLines(text(data.note))}`]
      }
      return [line]
    }
    case 'decision': {
      degraded('Decision exported as prose; re-import yields plain blocks.')
      const parts = [
        `**Decision (${data.status as string}):** ${single(data.title)}`,
        text(data.content),
      ]
      if (Array.isArray(data.options))
        parts.push(
          (data.options as { label: string; description?: string }[])
            .map(
              (o) =>
                `- ${escapeInline(o.label)}${o.description ? `: ${escapeInline(o.description)}` : ''}`
            )
            .join('\n')
        )
      if (data.decidedBy !== undefined || data.decidedAt !== undefined) {
        const when =
          typeof data.decidedAt === 'number'
            ? new Date(data.decidedAt * 1000).toISOString().slice(0, 10)
            : undefined
        parts.push(
          `Decided${data.decidedBy ? ` by ${escapeInline(data.decidedBy as string)}` : ''}${when ? ` on ${when}` : ''}.`
        )
      }
      return [parts.join('\n\n')]
    }
    case 'risk': {
      degraded('Risk exported as prose; re-import yields plain blocks.')
      const parts = [
        `**Risk [${data.severity as string}]:** ${single(data.title)}`,
        text(data.content),
      ]
      if (data.mitigation !== undefined) {
        parts.push(`**Mitigation:** ${text(data.mitigation)}`)
      }
      return [parts.join('\n\n')]
    }
    case 'assumption': {
      degraded('Assumption exported as prose; re-import yields plain blocks.')
      const kind = data.kind === 'unknown' ? 'Unknown' : 'Assumption'
      return [`**${kind} (${data.status as string}):** ${text(data.content)}`]
    }
    case 'acceptance-criteria': {
      degraded(
        'Acceptance criteria exported as a task list; re-import yields a checklist.'
      )
      const items = (
        data.items as { content: RichDocRichText; status: string }[]
      ).map((item) => {
        const box = item.status === 'passed' ? '- [x]' : '- [ ]'
        const suffix =
          item.status === 'pending' || item.status === 'passed'
            ? ''
            : ` (${item.status})`
        return `${box} ${single(item.content)}${suffix}`
      })
      return [`**Acceptance criteria:**\n\n${items.join('\n')}`]
    }
    case 'verification': {
      degraded(
        'Verification checks exported as a task list; re-import yields a checklist.'
      )
      const items = (
        data.items as { content: RichDocRichText; status: string }[]
      ).map((item) => {
        const box = item.status === 'passed' ? '- [x]' : '- [ ]'
        const suffix =
          item.status === 'pending' || item.status === 'passed'
            ? ''
            : ` (${item.status})`
        return `${box} ${single(item.content)}${suffix}`
      })
      return [`**Verification:**\n\n${items.join('\n')}`]
    }
    case 'code-reference': {
      degraded(
        'Code reference exported as prose; re-import yields plain blocks.'
      )
      const fallback = data.fallback as { title: string; snippet?: string }
      const lines = [
        `**Code reference:** \`${data.path as string}\`` +
          (typeof data.startLine === 'number'
            ? `#L${data.startLine}${typeof data.endLine === 'number' ? `-L${data.endLine}` : ''}`
            : '') +
          (typeof data.symbol === 'string'
            ? ` (${escapeInline(data.symbol)})`
            : ''),
      ]
      if (typeof data.repository === 'string' || typeof data.ref === 'string') {
        lines.push(
          [data.repository, data.ref]
            .filter((part): part is string => typeof part === 'string')
            .map((part) => `\`${part}\``)
            .join(' @ ')
        )
      }
      lines.push(escapeInline(fallback.title))
      if (typeof fallback.snippet === 'string') {
        const fence = fenceFor(fallback.snippet)
        lines.push(`${fence}\n${fallback.snippet}\n${fence}`)
      }
      return [lines.join('\n\n')]
    }
    case 'file-reference': {
      degraded(
        'File reference exported as prose; re-import yields plain blocks.'
      )
      const fallback = data.fallback as { title: string; snippet?: string }
      const lines = [
        `**File reference:** \`${data.path as string}\`` +
          (typeof data.symbol === 'string'
            ? ` (${escapeInline(data.symbol)})`
            : ''),
        escapeInline(fallback.title),
      ]
      if (typeof fallback.snippet === 'string') {
        const fence = fenceFor(fallback.snippet)
        lines.push(`${fence}\n${fallback.snippet}\n${fence}`)
      }
      return [lines.join('\n\n')]
    }
    case 'timeline': {
      degraded('Timeline exported as bullets; re-import yields plain blocks.')
      const entries = (
        data.entries as {
          label: RichDocRichText
          at?: number
          status?: string
        }[]
      ).map((entry) => {
        const when =
          typeof entry.at === 'number'
            ? `${new Date(entry.at * 1000).toISOString().slice(0, 10)}: `
            : ''
        const status = entry.status ? ` (${entry.status})` : ''
        return `- ${when}${single(entry.label)}${status}`
      })
      const head =
        data.title !== undefined
          ? `**Timeline:** ${single(data.title)}\n\n`
          : '**Timeline:**\n\n'
      return [`${head}${entries.join('\n')}`]
    }
    case 'architecture': {
      degraded(
        'Architecture exported as bullets; re-import yields plain blocks.'
      )
      const nodes = (
        data.nodes as { key: string; label: string; kind?: string }[]
      ).map(
        (node) =>
          `- \`${node.key}\`: ${escapeInline(node.label)}${node.kind ? ` (${node.kind})` : ''}`
      )
      const flows = (
        (data.flows ?? []) as { from: string; to: string; label?: string }[]
      ).map(
        (flow) =>
          `- \`${flow.from}\` → \`${flow.to}\`${flow.label ? `: ${escapeInline(flow.label)}` : ''}`
      )
      const parts = [
        data.title !== undefined
          ? `**Architecture:** ${single(data.title)}`
          : '**Architecture:**',
      ]
      if (data.summary !== undefined) parts.push(text(data.summary))
      parts.push(...nodes)
      if (flows.length > 0) parts.push(`Flows:\n\n${flows.join('\n')}`)
      return [parts.join('\n\n')]
    }
    case 'comparison': {
      degraded(
        'Comparison exported as headings and bullets; re-import yields plain blocks.'
      )
      const parts = [
        data.title !== undefined
          ? `**Comparison:** ${single(data.title)}`
          : '**Comparison:**',
      ]
      for (const column of data.columns as {
        heading: RichDocRichText
        items: RichDocRichText[]
      }[]) {
        parts.push(`### ${single(column.heading)}`)
        for (const item of column.items) parts.push(`- ${single(item)}`)
      }
      return [parts.join('\n\n')]
    }
    case 'before-after': {
      degraded(
        'Before/after exported as labeled prose; re-import yields plain blocks.'
      )
      const before = data.before as { label?: string; content: RichDocRichText }
      const after = data.after as { label?: string; content: RichDocRichText }
      const parts = [
        data.title !== undefined
          ? `**Before/after:** ${single(data.title)}`
          : '**Before/after:**',
        `**${escapeInline(before.label ?? 'Before')}:** ${text(before.content)}`,
        `**${escapeInline(after.label ?? 'After')}:** ${text(after.content)}`,
      ]
      return [parts.join('\n\n')]
    }
    case 'implementation-sequence': {
      degraded(
        'Implementation sequence exported as a numbered list; re-import yields a plain list.'
      )
      const steps = (
        data.steps as {
          label: RichDocRichText
          detail?: RichDocRichText
          status?: string
        }[]
      ).map((step, index) => {
        const status = step.status ? ` (${step.status})` : ''
        const detail =
          step.detail !== undefined ? `: ${single(step.detail)}` : ''
        return `${index + 1}. ${single(step.label)}${status}${detail}`
      })
      const head =
        data.title !== undefined
          ? `**Sequence:** ${single(data.title)}\n\n`
          : '**Sequence:**\n\n'
      return [`${head}${steps.join('\n')}`]
    }
    case 'api-sample': {
      degraded(
        'API sample exported as prose and fences; re-import yields plain blocks.'
      )
      const parts = [
        data.title !== undefined
          ? `**API sample:** ${single(data.title)}`
          : '**API sample:**',
      ]
      if (data.method !== undefined || data.endpoint !== undefined) {
        parts.push(
          `**${escapeInline((data.method as string | undefined) ?? 'GET')}** \`${(data.endpoint as string | undefined) ?? '/'}\``
        )
      }
      const language = data.language as string | undefined
      for (const key of ['request', 'response'] as const) {
        if (typeof data[key] === 'string' && (data[key] as string).length > 0) {
          const fence = fenceFor(data[key] as string)
          parts.push(
            `**${key[0]?.toUpperCase()}${key.slice(1)}:**\n\n${fence}${language ?? ''}\n${data[key] as string}\n${fence}`
          )
        }
      }
      return [parts.join('\n\n')]
    }
    case 'ui-mockup': {
      degraded('UI mockup exported as prose; re-import yields plain blocks.')
      const parts = [
        `**UI mockup (${data.viewport as string}):**${data.title !== undefined ? ` ${single(data.title)}` : ''}`,
      ]
      if (data.description !== undefined) parts.push(text(data.description))
      for (const annotation of (data.annotations ?? []) as {
        label: string
        note?: string
      }[]) {
        parts.push(
          `- ${escapeInline(annotation.label)}${annotation.note ? `: ${escapeInline(annotation.note)}` : ''}`
        )
      }
      return [parts.join('\n\n')]
    }
    case 'change-summary': {
      degraded(
        'Change summary exported as bullets; re-import yields plain blocks.'
      )
      const changes = (
        data.changes as { kind: string; summary: RichDocRichText }[]
      ).map((change) => `- (${change.kind}) ${single(change.summary)}`)
      const head =
        data.title !== undefined
          ? `**Changes:** ${single(data.title)}\n\n`
          : '**Changes:**\n\n'
      return [`${head}${changes.join('\n')}`]
    }
    case 'interactive-html': {
      degraded(
        'Interactive artifact exported as metadata; scripts never export.'
      )
      const open =
        typeof options.artifactUrl === 'function'
          ? options.artifactUrl(
              data.artifactId as string,
              data.artifactVersion as number
            )
          : null
      const lines = [
        `**Interactive artifact (v${data.artifactVersion as number}):** ${escapeInline(data.title as string)}`,
      ]
      if (typeof data.description === 'string')
        lines.push(escapeInline(data.description))
      if (typeof data.previewUrl === 'string') {
        lines.push(
          `![${escapeInline(data.title as string)}](${data.previewUrl})`
        )
      }
      if (open) lines.push(`[Open artifact](${open})`)
      return [lines.join('\n\n')]
    }
    default:
      return []
  }
}

/**
 * Export RichDoc to Markdown. Returns the document plus every degraded
 * construct; an empty loss list means a fully reversible export. The input
 * must be a valid RichDoc; single-line positions treat newlines as spaces.
 */
export function exportMarkdown(
  doc: RichDoc,
  options: RichDocExportOptions = {}
): RichDocExportResult {
  const losses: RichDocLoss[] = []
  const parts: string[] = []
  for (const block of doc.blocks) {
    for (const part of exportBlockProse(block, losses, options)) {
      if (part.trim().length > 0) parts.push(part)
    }
  }
  return { markdown: parts.length > 0 ? `${parts.join('\n\n')}\n` : '', losses }
}

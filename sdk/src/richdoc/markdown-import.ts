import { createRichDocBlockId } from './ids.js'
import type { RichDoc, RichDocBlock, RichDocRichText } from './schema.js'
import { isAllowedRichDocUrl } from './urls.js'
import {
  pushLoss,
  type RichDocLoss,
  type RichDocImportResult,
  type RichDocMarkdownOptions,
} from './markdown-contracts.js'
import { parseRichText, unescapeMarkdown } from './markdown-inline.js'
import { exhibitCatalog } from '../exhibits/catalog.js'
import { richDocExhibitDataSchema } from './schema.js'

type IdFactory = () => string

// Block parsing: line-based subset with tracked line numbers.

interface BlockContext {
  losses: RichDocLoss[]
  definitions: ReadonlyMap<string, { href: string; title?: string }>
  createId: IdFactory
  sourceIssues?: SourceCompileIssue[]
}

export interface SourceCompileIssue {
  line: number
  fenceId: string
  message: string
}

const FENCE_PATTERN = /^(\s{0,3})(`{3,}|~{3,})\s*([^~\s][^\n]*)?\s*$/
const HEADING_PATTERN = /^(#{1,6})\s+(.+?)\s*#*\s*$/
const HR_PATTERN = /^\s{0,3}((?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})\s*$/
const QUOTE_PATTERN = /^(\s{0,3})>\s?(.*)$/
const LIST_PATTERN = /^(\s*)((?:[-+*])|(?:\d{1,9}[.)]))\s+(.*)$/
const TASK_PATTERN = /^\[([ xX])\]\s+(.*)$/
const TABLE_DELIMITER_PATTERN =
  /^\s{0,3}\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)+\|?\s*$/
const LINK_DEFINITION_PATTERN =
  /^\s{0,3}\[([^\][\n]+)\]:\s*(\S+)(?:\s+(?:"([^"\n]*)"|'([^'\n]*)'))?\s*$/
const STANDALONE_IMAGE_PATTERN =
  /^\s*!\[([^\]\n]*)\]\(\s*(\S+?)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)\s*$/
const HTML_BLOCK_PATTERN = /^\s{0,3}<(?!!--)[A-Za-z][^>\n]*>/
const HTML_COMMENT_PATTERN = /^\s{0,3}<!--/
const FOOTNOTE_DEF_PATTERN = /^\s{0,3}\[\^[^\]]+\]:/
const MATH_FENCE_PATTERN = /^\s{0,3}\$\$/
const ALERT_PATTERN =
  /^\s{0,3}>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/
const PORTABLE_LINK_PATTERN =
  /^\s*\[([^\]\n]+)\]\(\s*(876:[^)\s]+)\s*(?:"([^"\n]*)")?\s*\)\s*$/
const DEPENDENCY_PATTERN =
  /^\s*(Blocks|Blocked by|Related to):\s*\[([^\]\n]+)\]\(\s*(876:[^)\s]+)\s*\)\s*$/
const SETEXT_PATTERN = /^\s{0,3}(=+|-+)\s*$/

const PORTABLE_TARGET_PATTERN =
  /^876:(goal|issue|software-entity|run)\/([^/\s][^\s]*)$/

type PortableTarget = 'goal' | 'issue' | 'software-entity' | 'run'

function parsePortableTarget(
  href: string
): { targetType: PortableTarget; targetId: string } | null {
  const match = PORTABLE_TARGET_PATTERN.exec(href)
  if (!match?.[1] || !match[2]) return null
  return { targetType: match[1] as PortableTarget, targetId: match[2] }
}

const ALERT_TONES: Record<string, 'info' | 'success' | 'warning' | 'danger'> = {
  NOTE: 'info',
  TIP: 'success',
  IMPORTANT: 'info',
  WARNING: 'warning',
  CAUTION: 'danger',
}

function expandTabs(line: string): string {
  return line.replace(/\t/g, '  ')
}

function collectDefinitions(
  lines: string[]
): Map<string, { href: string; title?: string }> {
  const definitions = new Map<string, { href: string; title?: string }>()
  let inFence = false
  for (const raw of lines) {
    if (FENCE_PATTERN.test(raw)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const match = LINK_DEFINITION_PATTERN.exec(expandTabs(raw))
    if (match?.[1] && match[2]) {
      definitions.set(match[1].trim().toLowerCase(), {
        href: match[2],
        title: match[3] ?? match[4],
      })
    }
  }
  return definitions
}

interface ListItemInput {
  content: string
  line: number
  checked: boolean | null
  ordered: boolean
  children: ListItemInput[]
}

interface ParsedList {
  ordered: boolean
  items: ListItemInput[]
  next: number
}

function parseListAt(
  lines: string[],
  start: number,
  baseIndent: number,
  losses: RichDocLoss[]
): ParsedList | null {
  const first = LIST_PATTERN.exec(expandTabs(lines[start] as string))
  if (!first || (first[1] as string).length < baseIndent) return null
  const ordered = /^\d/.test(first[2] as string)
  const items: ListItemInput[] = []
  let index = start
  let listStart: number | null = null

  while (index < lines.length) {
    const expanded = expandTabs(lines[index] as string)
    if (expanded.trim().length === 0) {
      // A blank line ends a tight list unless another item follows.
      let lookahead = index + 1
      while (
        lookahead < lines.length &&
        expandTabs(lines[lookahead] as string).trim().length === 0
      )
        lookahead += 1
      const next =
        lookahead < lines.length
          ? LIST_PATTERN.exec(expandTabs(lines[lookahead] as string))
          : null
      if (!next || (next[1] as string).length < baseIndent) break
      index = lookahead
      continue
    }
    const match = LIST_PATTERN.exec(expanded)
    if (!match) {
      // Continuation line for the current item.
      const current = items[items.length - 1]
      const indent = /^ */.exec(expanded)?.[0].length ?? 0
      if (current && indent >= baseIndent + 2) {
        current.content += `\n${expanded.trim()}`
        index += 1
        continue
      }
      break
    }
    const indent = (match[1] as string).length
    if (indent < baseIndent) break
    if (indent > baseIndent) {
      const current = items[items.length - 1]
      if (!current) break
      const nested = parseListAt(lines, index, indent, losses)
      if (!nested) break
      if (nested.ordered !== ordered) {
        pushLoss(losses, {
          code: 'markdown/degraded',
          message:
            'Mixed nested list markers normalized to the parent list type.',
          line: index + 1,
        })
      }
      current.children.push(...nested.items)
      index = nested.next
      continue
    }
    const markerOrdered = /^\d/.test(match[2] as string)
    if (markerOrdered !== ordered) break
    if (ordered && listStart === null) {
      listStart = Number.parseInt(match[2] as string, 10)
    }
    const task = TASK_PATTERN.exec(match[3] as string)
    items.push({
      content: task?.[2] ?? (match[3] as string),
      line: index + 1,
      checked: task ? task[1] !== ' ' : null,
      ordered,
      children: [],
    })
    index += 1
  }

  return { ordered, items, next: index }
}

function listHasTasks(items: ListItemInput[]): boolean {
  return items.some(
    (item) => item.checked !== null || listHasTasks(item.children)
  )
}

function listAllTasks(items: ListItemInput[]): boolean {
  return items.every(
    (item) => item.checked !== null && listAllTasks(item.children)
  )
}

function toListItem(
  item: ListItemInput,
  ctx: BlockContext,
  checklist: boolean
): Record<string, unknown> {
  const content = parseRichText(
    item.content.replace(/\n/g, ' '),
    ctx.losses,
    item.line,
    ctx.definitions
  )
  const children = item.children.map((child) =>
    toListItem(child, ctx, checklist)
  )
  if (checklist) {
    return {
      id: ctx.createId(),
      content,
      checked: item.checked ?? false,
      children,
    }
  }
  return { id: ctx.createId(), content, children }
}

function makeBlock(
  ctx: BlockContext,
  type: string,
  data: Record<string, unknown>
): RichDocBlock {
  return { id: ctx.createId(), type, data } as RichDocBlock
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\||\|$/g, '')
  const cells: string[] = []
  let current = ''
  let index = 0
  while (index < trimmed.length) {
    const char = trimmed[index] as string
    if (char === '\\' && index + 1 < trimmed.length) {
      current += trimmed.slice(index, index + 2)
      index += 2
      continue
    }
    if (char === '|') {
      cells.push(current.trim())
      current = ''
      index += 1
      continue
    }
    current += char
    index += 1
  }
  cells.push(current.trim())
  return cells
}

function parseTableAlign(
  cell: string
): 'left' | 'center' | 'right' | undefined {
  const trimmed = cell.trim()
  const left = trimmed.startsWith(':')
  const right = trimmed.endsWith(':')
  if (left && right) return 'center'
  if (right) return 'right'
  if (left) return 'left'
  return undefined
}

interface BlockParse {
  block: RichDocBlock | null
  next: number
}

function parseTableAt(
  lines: string[],
  start: number,
  ctx: BlockContext
): BlockParse | null {
  if (start + 1 >= lines.length) return null
  const headerLine = expandTabs(lines[start] as string)
  const delimiterLine = expandTabs(lines[start + 1] as string)
  if (!headerLine.includes('|') || !TABLE_DELIMITER_PATTERN.test(delimiterLine))
    return null
  const headers = splitTableRow(headerLine)
  const aligns = splitTableRow(delimiterLine).map(parseTableAlign)
  const rows: { cells: RichDocRichText[] }[] = []
  let index = start + 2
  while (index < lines.length) {
    const expanded = expandTabs(lines[index] as string)
    if (expanded.trim().length === 0 || !expanded.includes('|')) break
    const cells = splitTableRow(expanded)
    while (cells.length < headers.length) cells.push('')
    if (cells.length > headers.length) {
      pushLoss(ctx.losses, {
        code: 'markdown/degraded',
        message: 'Table row had extra cells; extras merged into the last cell.',
        line: index + 1,
      })
      const merged = cells.splice(headers.length - 1).join(' | ')
      cells[headers.length - 1] = merged
    }
    rows.push({
      cells: cells.map((cell) =>
        parseRichText(cell, ctx.losses, index + 1, ctx.definitions)
      ),
    })
    index += 1
  }
  return {
    block: makeBlock(ctx, 'table', {
      columns: headers.map((header, column) => ({
        header: parseRichText(header, ctx.losses, start + 1, ctx.definitions),
        ...(aligns[column] ? { align: aligns[column] } : {}),
      })),
      rows,
    }),
    next: index,
  }
}

function parseQuoteAt(
  lines: string[],
  start: number,
  ctx: BlockContext
): BlockParse {
  const inner: string[] = []
  const firstLine = start + 1
  let index = start
  while (index < lines.length) {
    const expanded = expandTabs(lines[index] as string)
    const match = QUOTE_PATTERN.exec(expanded)
    if (!match) break
    inner.push(match[2] as string)
    index += 1
  }
  const alert = ALERT_PATTERN.exec(expandTabs(lines[start] as string))
  if (alert?.[1]) {
    const tone = ALERT_TONES[alert[1]] ?? 'info'
    const content = parseRichText(
      inner.slice(1).join('\n'),
      ctx.losses,
      firstLine,
      ctx.definitions
    )
    return {
      block: makeBlock(ctx, 'callout', { tone, content }),
      next: index,
    }
  }
  // Nested quotes collapse to one level with a loss entry.
  const nested = inner.some((line) => line.trimStart().startsWith('>'))
  if (nested) {
    pushLoss(ctx.losses, {
      code: 'markdown/degraded',
      message: 'Nested quote flattened to a single level.',
      line: firstLine,
    })
  }
  const content = parseRichText(
    inner.map((line) => line.replace(/^>\s?/, '')).join('\n'),
    ctx.losses,
    firstLine,
    ctx.definitions
  )
  return { block: makeBlock(ctx, 'quote', { content }), next: index }
}

function parseFenceAt(
  lines: string[],
  start: number,
  ctx: BlockContext
): BlockParse | null {
  const open = FENCE_PATTERN.exec(expandTabs(lines[start] as string))
  if (!open) return null
  const fence = open[2] as string
  const info = (open[3] ?? '').trim()
  const fenceChar = fence[0] as string
  const closer = new RegExp(`^\\s{0,3}${fenceChar}{${fence.length},}\\s*$`)
  const body: string[] = []
  let index = start + 1
  let closed = false
  while (index < lines.length) {
    if (closer.test(expandTabs(lines[index] as string))) {
      closed = true
      index += 1
      break
    }
    body.push(lines[index] as string)
    index += 1
  }
  if (!closed) {
    pushLoss(ctx.losses, {
      code: 'markdown/degraded',
      message: 'Unclosed fenced block runs to end of input.',
      line: start + 1,
    })
  }
  const exhibit = /^exhibit\s+(\S+)$/.exec(info)
  if (ctx.sourceIssues && exhibit) {
    const fenceId = exhibit[1] as string
    const definition = Object.hasOwn(exhibitCatalog, fenceId)
      ? exhibitCatalog[fenceId]
      : undefined
    const issue = (message: string) =>
      ctx.sourceIssues?.push({ line: start + 1, fenceId, message })
    if (!definition) {
      issue(`Unknown exhibit or block: ${fenceId}.`)
      return { block: null, next: index }
    }
    let value: unknown
    try {
      value = JSON.parse(body.join('\n'))
    } catch {
      issue('Invalid JSON.')
      return { block: null, next: index }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      issue('Expected a JSON object.')
      return { block: null, next: index }
    }
    const { $caption, $evidence, $width, ...data } = value as Record<
      string,
      unknown
    >
    const parsed = definition.schema.safeParse(data)
    if (!parsed.success) {
      for (const problem of parsed.error.issues)
        issue(`${problem.path.join('.')}: ${problem.message}`)
      return { block: null, next: index }
    }
    const blockData =
      definition.carrier === 'exhibit'
        ? {
            exhibit: fenceId,
            version: definition.version,
            data: parsed.data,
            ...($caption !== undefined ? { caption: $caption } : {}),
            ...($evidence !== undefined ? { evidence: $evidence } : {}),
            ...($width !== undefined ? { width: $width } : {}),
          }
        : data
    if (definition.carrier === 'exhibit') {
      const envelope = richDocExhibitDataSchema.safeParse(blockData)
      if (!envelope.success) {
        for (const problem of envelope.error.issues)
          issue(`${problem.path.join('.')}: ${problem.message}`)
        return { block: null, next: index }
      }
    }
    return {
      block: makeBlock(
        ctx,
        definition.carrier === 'exhibit' ? 'exhibit' : fenceId,
        blockData
      ),
      next: index,
    }
  }
  const [language, ...filenameParts] = info.split(':')
  const filename =
    filenameParts.length > 0 ? filenameParts.join(':').trim() : undefined
  if (language === 'mermaid') {
    if (filename) {
      pushLoss(ctx.losses, {
        code: 'markdown/degraded',
        message: 'Mermaid info tag dropped; kept the diagram source.',
        line: start + 1,
        snippet: info.slice(0, 120),
      })
    }
    return {
      block: makeBlock(ctx, 'mermaid', {
        source: body.join('\n'),
      }),
      next: index,
    }
  }
  if (language && !/^[A-Za-z0-9+#_.-]+$/.test(language)) {
    pushLoss(ctx.losses, {
      code: 'markdown/degraded',
      message:
        'Code info string is not a portable language tag; kept as plain code.',
      line: start + 1,
      snippet: info.slice(0, 120),
    })
    return {
      block: makeBlock(ctx, 'code', {
        source: body.join('\n'),
        ...(filename ? { filename } : {}),
      }),
      next: index,
    }
  }
  return {
    block: makeBlock(ctx, 'code', {
      ...(language ? { language } : {}),
      source: body.join('\n'),
      ...(filename ? { filename } : {}),
    }),
    next: index,
  }
}

function parseIndentedCodeAt(
  lines: string[],
  start: number,
  ctx: BlockContext
): BlockParse | null {
  const body: string[] = []
  let index = start
  while (index < lines.length) {
    const expanded = expandTabs(lines[index] as string)
    if (expanded.trim().length === 0) {
      body.push('')
      index += 1
      continue
    }
    const indent = /^ */.exec(expanded)?.[0].length ?? 0
    if (indent < 4) break
    body.push(expanded.slice(4))
    index += 1
  }
  while (body.length > 0 && body[body.length - 1] === '') body.pop()
  if (body.length === 0) return null
  return {
    block: makeBlock(ctx, 'code', { source: body.join('\n') }),
    next: index,
  }
}

function parsePortableLinkAt(
  line: string,
  ctx: BlockContext
): RichDocBlock | null {
  const dependency = DEPENDENCY_PATTERN.exec(line)
  if (dependency?.[1] && dependency[2] && dependency[3]) {
    const target = parsePortableTarget(dependency[3])
    if (!target) return null
    const kinds = {
      Blocks: 'blocks',
      'Blocked by': 'blocked-by',
      'Related to': 'relates-to',
    } as const
    return makeBlock(ctx, 'dependency', {
      targetType: target.targetType,
      targetId: target.targetId,
      kind: kinds[dependency[1] as keyof typeof kinds],
      fallbackTitle: unescapeMarkdown(dependency[2]),
    })
  }
  const portable = PORTABLE_LINK_PATTERN.exec(line)
  if (portable?.[1] && portable[2]) {
    const target = parsePortableTarget(portable[2])
    if (!target) return null
    return makeBlock(ctx, 'reference', {
      targetType: target.targetType,
      targetId: target.targetId,
      fallback: {
        title: unescapeMarkdown(portable[1]),
        ...(portable[3] ? { summary: unescapeMarkdown(portable[3]) } : {}),
      },
    })
  }
  return null
}

function isFrontmatterStart(lines: string[], start: number): boolean {
  if (start !== 0) return false
  if (expandTabs(lines[0] as string).trim() !== '---') return false
  return lines.some(
    (line, index) => index > 0 && expandTabs(line).trim() === '---'
  )
}

function skipFrontmatter(lines: string[], ctx: BlockContext): number {
  let index = 1
  while (
    index < lines.length &&
    expandTabs(lines[index] as string).trim() !== '---'
  )
    index += 1
  pushLoss(ctx.losses, {
    code: 'markdown/unsupported-block',
    message: 'Frontmatter skipped; document metadata is not content.',
    line: 1,
  })
  return Math.min(index + 1, lines.length)
}

function skipHtmlBlock(
  lines: string[],
  start: number,
  ctx: BlockContext
): number {
  if (HTML_COMMENT_PATTERN.test(expandTabs(lines[start] as string))) {
    let index = start
    while (index < lines.length && !(lines[index] as string).includes('-->'))
      index += 1
    pushLoss(ctx.losses, {
      code: 'markdown/unsupported-block',
      message: 'HTML comment dropped.',
      line: start + 1,
    })
    return Math.min(index + 1, lines.length)
  }
  let index = start + 1
  while (
    index < lines.length &&
    expandTabs(lines[index] as string).trim().length > 0
  )
    index += 1
  pushLoss(ctx.losses, {
    code: 'markdown/unsupported-block',
    message: 'Raw HTML block dropped; inline text inside is not recovered.',
    line: start + 1,
    snippet: (lines[start] as string).slice(0, 120),
  })
  return index
}

/**
 * Import Markdown to RichDoc. Returns the document plus every unsupported or
 * degraded construct; an empty loss list means a clean import. Callers
 * validate the result with validateRichDoc: Markdown losses and RichDoc
 * bound violations are reported separately, never merged silently.
 */
export function importMarkdown(
  markdown: string,
  options: RichDocMarkdownOptions = {},
  sourceIssues?: SourceCompileIssue[]
): RichDocImportResult {
  const createId = options.createId ?? createRichDocBlockId
  const losses: RichDocLoss[] = []
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const definitions = collectDefinitions(lines)
  const ctx: BlockContext = { losses, definitions, createId, sourceIssues }
  const blocks: RichDocBlock[] = []
  let index = 0

  // Skip link definitions wherever they appear.
  const isDefinitionLine = (line: string): boolean =>
    LINK_DEFINITION_PATTERN.test(expandTabs(line))

  while (index < lines.length) {
    const raw = lines[index] as string
    const expanded = expandTabs(raw)
    const trimmed = expanded.trim()
    const lineNumber = index + 1

    if (trimmed.length === 0 || isDefinitionLine(raw)) {
      index += 1
      continue
    }

    if (isFrontmatterStart(lines, index)) {
      index = skipFrontmatter(lines, ctx)
      continue
    }

    if (
      HTML_COMMENT_PATTERN.test(expanded) ||
      HTML_BLOCK_PATTERN.test(expanded)
    ) {
      index = skipHtmlBlock(lines, index, ctx)
      continue
    }

    if (MATH_FENCE_PATTERN.test(expanded)) {
      pushLoss(losses, {
        code: 'markdown/unsupported-block',
        message: 'Math block dropped.',
        line: lineNumber,
      })
      index += 1
      let closed = false
      while (index < lines.length) {
        if (MATH_FENCE_PATTERN.test(expandTabs(lines[index] as string))) {
          closed = true
          index += 1
          break
        }
        index += 1
      }
      if (!closed) break
      continue
    }

    if (FOOTNOTE_DEF_PATTERN.test(expanded)) {
      pushLoss(losses, {
        code: 'markdown/unsupported-block',
        message: 'Footnote definition dropped.',
        line: lineNumber,
      })
      index += 1
      continue
    }

    if (HR_PATTERN.test(expanded)) {
      // A '---' line directly under text is a setext heading, handled with
      // the paragraph branch; elsewhere it is a divider.
      blocks.push(makeBlock(ctx, 'divider', {}))
      index += 1
      continue
    }

    const fence = parseFenceAt(lines, index, ctx)
    if (fence) {
      if (fence.block) blocks.push(fence.block)
      index = fence.next
      continue
    }

    const heading = HEADING_PATTERN.exec(expanded)
    if (heading?.[1] && heading[2]) {
      const level = (heading[1] as string).length
      if (level > 3) {
        pushLoss(losses, {
          code: 'markdown/degraded',
          message: `Heading level ${level} demoted to level 3.`,
          line: lineNumber,
        })
      }
      blocks.push(
        makeBlock(ctx, 'heading', {
          level: Math.min(level, 3),
          content: parseRichText(heading[2], losses, lineNumber, definitions),
        })
      )
      index += 1
      continue
    }

    if (QUOTE_PATTERN.test(expanded) || ALERT_PATTERN.test(expanded)) {
      const quote = parseQuoteAt(lines, index, ctx)
      if (quote.block) blocks.push(quote.block)
      index = quote.next
      continue
    }

    const table = parseTableAt(lines, index, ctx)
    if (table) {
      if (table.block) blocks.push(table.block)
      index = table.next
      continue
    }

    const list = LIST_PATTERN.test(expanded)
      ? parseListAt(lines, index, /^ */.exec(expanded)?.[0].length ?? 0, losses)
      : null
    if (list && list.items.length > 0) {
      const checklist = listHasTasks(list.items)
      if (checklist && list.ordered) {
        pushLoss(losses, {
          code: 'markdown/degraded',
          message: 'Ordered task list imported as an unordered checklist.',
          line: lineNumber,
        })
      }
      if (checklist) {
        if (!listAllTasks(list.items)) {
          pushLoss(losses, {
            code: 'markdown/degraded',
            message: 'Plain items in a task list defaulted to unchecked boxes.',
            line: lineNumber,
          })
        }
        blocks.push(
          makeBlock(ctx, 'checklist', {
            items: list.items.map((item) => toListItem(item, ctx, true)),
          })
        )
      } else if (list.ordered) {
        const startMatch = /^(\d{1,9})[.)]/.exec(
          expandTabs(lines[index] as string).trim()
        )
        const listStart = startMatch
          ? Number.parseInt(startMatch[1] as string, 10)
          : 1
        blocks.push(
          makeBlock(ctx, 'numbered-list', {
            items: list.items.map((item) => toListItem(item, ctx, false)),
            ...(listStart !== 1 ? { start: listStart } : {}),
          })
        )
      } else {
        blocks.push(
          makeBlock(ctx, 'bulleted-list', {
            items: list.items.map((item) => toListItem(item, ctx, false)),
          })
        )
      }
      index = list.next
      continue
    }

    const standaloneImage = STANDALONE_IMAGE_PATTERN.exec(expanded)
    if (standaloneImage?.[1] !== undefined && standaloneImage[2]) {
      const url = standaloneImage[2]
      if (isAllowedRichDocUrl(url, 'media')) {
        blocks.push(
          makeBlock(ctx, 'image', {
            url,
            alt: unescapeMarkdown(standaloneImage[1]),
          })
        )
      } else {
        pushLoss(losses, {
          code: 'markdown/unsupported-block',
          message: 'Image dropped: only absolute https sources are allowed.',
          line: lineNumber,
          snippet: url.slice(0, 120),
        })
      }
      index += 1
      continue
    }

    const portable = parsePortableLinkAt(expanded, ctx)
    if (portable) {
      blocks.push(portable)
      index += 1
      continue
    }

    const indent = /^ */.exec(expanded)?.[0].length ?? 0
    if (indent >= 4) {
      const code = parseIndentedCodeAt(lines, index, ctx)
      if (code?.block) {
        blocks.push(code.block)
        index = code.next
        continue
      }
    }

    // Paragraph: gather until a blank line or another block construct.
    const paragraphLines: string[] = []
    const paragraphStart = lineNumber
    let sawHardBreak = false
    let setextLevel: 1 | 2 | null = null
    while (index < lines.length) {
      const expanded = expandTabs(lines[index] as string)
      if (expanded.trim().length === 0 || isDefinitionLine(expanded)) break
      // A contiguous === or --- run directly under text is a setext
      // underline, not a divider or paragraph text.
      if (paragraphLines.length > 0) {
        const underline = SETEXT_PATTERN.exec(expanded)
        if (underline?.[1]) {
          setextLevel = underline[1].startsWith('=') ? 1 : 2
          index += 1
          break
        }
      }
      if (
        FENCE_PATTERN.test(expanded) ||
        HEADING_PATTERN.test(expanded) ||
        QUOTE_PATTERN.test(expanded) ||
        LIST_PATTERN.test(expanded) ||
        HTML_BLOCK_PATTERN.test(expanded) ||
        HTML_COMMENT_PATTERN.test(expanded) ||
        MATH_FENCE_PATTERN.test(expanded) ||
        FOOTNOTE_DEF_PATTERN.test(expanded) ||
        HR_PATTERN.test(expanded) ||
        STANDALONE_IMAGE_PATTERN.test(expanded) ||
        PORTABLE_LINK_PATTERN.test(expanded) ||
        DEPENDENCY_PATTERN.test(expanded)
      )
        break
      if (/ {2}\s*$|\\\s*$/.test(expanded)) sawHardBreak = true
      paragraphLines.push(expanded.replace(/ {2}\s*$|\\\s*$/, '').trim())
      index += 1
    }
    if (/\[\^[^\]]+\]/.test(paragraphLines.join('\n'))) {
      pushLoss(losses, {
        code: 'markdown/unsupported-inline',
        message: 'Footnote reference kept as literal text.',
        line: paragraphStart,
      })
    }
    if (sawHardBreak && paragraphLines.length > 0) {
      pushLoss(losses, {
        code: 'markdown/degraded',
        message: 'Hard line break imported as a space; breaks are soft.',
        line: paragraphStart,
      })
    }
    if (setextLevel !== null && paragraphLines.length > 0) {
      blocks.push(
        makeBlock(ctx, 'heading', {
          level: setextLevel,
          content: parseRichText(
            paragraphLines.join(' '),
            losses,
            paragraphStart,
            definitions
          ),
        })
      )
    } else if (paragraphLines.length > 0) {
      blocks.push(
        makeBlock(ctx, 'paragraph', {
          content: parseRichText(
            paragraphLines.join('\n'),
            losses,
            paragraphStart,
            definitions
          ),
        })
      )
    }
  }

  return {
    doc: { schema: '876.richdoc', version: 1, blocks } as RichDoc,
    losses,
  }
}

export function compilePlanSource(
  markdown: string,
  options: RichDocMarkdownOptions = {}
) {
  const issues: SourceCompileIssue[] = []
  const result = importMarkdown(markdown, options, issues)
  return { ...result, issues }
}

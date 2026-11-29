import {
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  type DocsFieldTier,
  type DocsPageDetail,
  type DocsUnitKind,
} from '@876/projects/contracts'

import {
  buildDocsPageView,
  isDocsPageHidden,
  isEmptyDocsValue,
  type DocsViewBlock,
} from './docs-page-view.js'
import { docsPageHref } from './docs-tree.js'
import {
  docsFieldTier,
  humanizeFieldName,
  templateColumns,
  type DocsUnitMeta,
} from './docs-units.js'
import {
  extractPlainText,
  isMarkdocTagNode,
  prepareMarkdocTree,
  type ExtractedCodeTabItem,
  type ExtractedSequenceStepItem,
  type ExtractedStateItem,
  type ExtractedTransitionItem,
  type MarkdocRenderNode,
  type MarkdocTagNode,
} from './markdoc/sanitize.js'

export type DocsMarkdownExportOptions = {
  /**
   * Caller has `docs.maintain` permission. Gates `{% visibility for="maintainers" %}`
   * blocks and maintainer-tier fields/sections (spec §4.1 #5, §4.2 #18).
   */
  canMaintain?: boolean
}

/**
 * Canonical `.md` URL for a Docs page (spec §2, §5.4).
 * When `origin` is provided, returns an absolute URL; otherwise path-absolute.
 */
export function docsMarkdownHref(
  projectId: string,
  pageKey: string,
  origin?: string | null
): string {
  const base = `/api/projects/${encodeURIComponent(projectId)}/docs/markdown`
  const normalizedKey = pageKey.endsWith('.md') ? pageKey.slice(0, -3) : pageKey
  const path = `${docsPageHref(base, normalizedKey)}.md`
  const trimmedOrigin = origin?.trim().replace(/\/+$/, '') ?? ''
  return trimmedOrigin ? `${trimmedOrigin}${path}` : path
}

/**
 * Whether a page may be exported as Markdown or listed in `llms.txt`:
 * archived pages, non-internal visibility pages, stubs, unpublished pages,
 * and empty reader views are never exported.
 */
export function isDocsPageExportable(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): boolean {
  if (
    detail.page.lifecycle === 'archived' ||
    detail.page.archivedAt != null ||
    detail.page.visibility !== 'internal'
  ) {
    return false
  }
  return !isDocsPageHidden(detail, unit)
}

// ---------------------------------------------------------------------------
// Tier helpers (matching docs.reads.tiers.ts / docs-tiers.ts)
// ---------------------------------------------------------------------------

const MAINTAINER_ONLY_FIELD_NAMES: ReadonlySet<string> = (() => {
  const maintainer = new Set<string>()
  const shown = new Set<string>()
  for (const kind of DOCS_UNIT_KINDS) {
    for (const field of DOCS_TEMPLATES[kind].fields) {
      ;(field.tier === 'maintainer' ? maintainer : shown).add(field.name)
    }
  }
  return new Set([...maintainer].filter((name) => !shown.has(name)))
})()

function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z]/g, '')
}

function maintainerSectionKeys(kind: DocsUnitKind | null): Set<string> {
  if (!kind) return new Set()
  const bySection = new Map<string, DocsFieldTier[]>()
  for (const field of DOCS_TEMPLATES[kind].fields) {
    bySection.set(field.section, [
      ...(bySection.get(field.section) ?? []),
      field.tier,
    ])
  }
  return new Set(
    [...bySection]
      .filter(([, tiers]) => tiers.every((tier) => tier === 'maintainer'))
      .map(([title]) => titleKey(title))
  )
}

function isMaintainerField(kind: DocsUnitKind | null, name: string): boolean {
  if (kind) {
    const declared = DOCS_TEMPLATES[kind].fields.find((f) => f.name === name)
    if (declared) return declared.tier === 'maintainer'
  }
  return (
    docsFieldTier(kind, name) === 'maintainer' ||
    MAINTAINER_ONLY_FIELD_NAMES.has(name)
  )
}

// ---------------------------------------------------------------------------
// Markdoc AST -> deterministic plain Markdown serializer (spec §4.1 #5)
// ---------------------------------------------------------------------------

const LOCATION_LABELS: Record<string, string> = {
  path: 'Path parameters',
  query: 'Query parameters',
  header: 'Header parameters',
  body: 'Body parameters',
  arg: 'Arguments',
  flag: 'Flags',
  env: 'Environment',
  prop: 'Props',
}

const LOCATION_ORDER = [
  'path',
  'query',
  'header',
  'body',
  'arg',
  'flag',
  'env',
  'prop',
] as const

const CALLOUT_LABELS: Record<string, string> = {
  note: 'Note',
  caution: 'Caution',
  warning: 'Warning',
  mistake: 'Common mistake',
  tip: 'Tip',
  preview: 'Preview',
  regional: 'Regional considerations',
}

function inlineCode(text: string): string {
  const matches = text.match(/`+/g) ?? []
  const maxRun = matches.reduce((max, run) => Math.max(max, run.length), 0)
  const delim = '`'.repeat(maxRun + 1)
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : ''
  return `${delim}${pad}${text}${pad}${delim}`
}

function fencedCode(language: string, code: string): string {
  const matches = code.match(/`+/g) ?? []
  const maxRun = matches.reduce((max, run) => Math.max(max, run.length), 0)
  const fence = '`'.repeat(Math.max(3, maxRun + 1))
  const lang = language.trim()
  return `${fence}${lang}\n${code}\n${fence}`
}

function escapeTableCell(text: string): string {
  return text
    .replace(/\|/g, '\\|')
    .replace(/\r?\n+/g, ' ')
    .trim()
}

function indentLines(text: string, prefix: string): string {
  return text
    .split('\n')
    .map((line) => (line.length > 0 ? `${prefix}${line}` : ''))
    .join('\n')
}

function normalizeBlocks(blocks: readonly string[]): string {
  return blocks
    .map((block) => block.trim())
    .filter((block) => block.length > 0)
    .join('\n\n')
}

function serializeInline(
  node: MarkdocRenderNode,
  canMaintain: boolean
): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) {
    return node.map((item) => serializeInline(item, canMaintain)).join('')
  }
  if (!isMarkdocTagNode(node)) return ''

  switch (node.name) {
    case 'br':
      return '  \n'
    case 'code':
      return inlineCode(extractPlainText(node.children))
    case 'strong':
      return `**${serializeInline(node.children, canMaintain)}**`
    case 'em':
      return `*${serializeInline(node.children, canMaintain)}*`
    case 's':
    case 'del':
      return `~~${serializeInline(node.children, canMaintain)}~~`
    case 'a': {
      const label = serializeInline(node.children, canMaintain).trim()
      const href =
        typeof node.attributes.href === 'string'
          ? node.attributes.href.trim()
          : ''
      if (!href) return label
      return `[${label || href}](${href})`
    }
    case 'img': {
      const src =
        typeof node.attributes.src === 'string' ? node.attributes.src.trim() : ''
      if (!src) return ''
      const alt =
        typeof node.attributes.alt === 'string' ? node.attributes.alt.trim() : ''
      return `![${alt}](${src})`
    }
    case 'Decision':
      return serializeDecision(node, canMaintain)
    case 'Source':
      return serializeSource(node)
    case 'Visibility':
      return shouldIncludeVisibility(node.attributes.for, canMaintain)
        ? serializeInline(node.children, canMaintain)
        : ''
    default:
      return serializeInline(node.children, canMaintain)
  }
}

function shouldIncludeVisibility(
  audience: unknown,
  canMaintain: boolean
): boolean {
  if (audience === 'all' || audience === 'agents') return true
  if (audience === 'maintainers') return canMaintain
  // 'humans' and any unrecognized value are stripped on Markdown/AI exports.
  return false
}

function collectVisibleChildren(
  nodes: readonly MarkdocRenderNode[],
  canMaintain: boolean
): MarkdocRenderNode[] {
  const out: MarkdocRenderNode[] = []
  for (const node of nodes) {
    if (Array.isArray(node)) {
      out.push(...collectVisibleChildren(node, canMaintain))
      continue
    }
    if (isMarkdocTagNode(node) && node.name === 'Visibility') {
      if (shouldIncludeVisibility(node.attributes.for, canMaintain)) {
        out.push(...collectVisibleChildren(node.children, canMaintain))
      }
      continue
    }
    out.push(node)
  }
  return out
}

function serializeSource(node: MarkdocTagNode): string {
  const path =
    typeof node.attributes.path === 'string' ? node.attributes.path.trim() : ''
  if (!path) return ''
  const symbol =
    typeof node.attributes.symbol === 'string' && node.attributes.symbol.trim()
      ? `#${node.attributes.symbol.trim()}`
      : ''
  const line =
    typeof node.attributes.line === 'number' ? `:${node.attributes.line}` : ''
  const role =
    typeof node.attributes.role === 'string' && node.attributes.role.trim()
      ? ` (${node.attributes.role.trim()})`
      : ''
  return `Source: ${inlineCode(`${path}${symbol}${line}`)}${role}`
}

function serializeDecision(node: MarkdocTagNode, canMaintain: boolean): string {
  const id =
    typeof node.attributes.id === 'string' ? node.attributes.id.trim() : ''
  if (!id) return ''
  const plan =
    typeof node.attributes.plan === 'string' && node.attributes.plan.trim()
      ? node.attributes.plan.trim()
      : null
  const status =
    typeof node.attributes.status === 'string' && node.attributes.status.trim()
      ? node.attributes.status.trim()
      : null
  const meta = [plan, status].filter(Boolean).join(', ')
  const inlineLabel = serializeInline(node.children, canMaintain).trim()
  const summary =
    inlineLabel ||
    (typeof node.attributes.summary === 'string'
      ? node.attributes.summary.trim()
      : '')
  return `Decision ${id}${meta ? ` (${meta})` : ''}${summary ? `: ${summary}` : ''}`
}

function serializeTableNode(
  node: MarkdocTagNode,
  canMaintain: boolean
): string {
  const rows: string[][] = []
  const collectRows = (current: MarkdocRenderNode) => {
    if (Array.isArray(current)) {
      for (const item of current) collectRows(item)
      return
    }
    if (!isMarkdocTagNode(current)) return
    if (current.name === 'tr') {
      const cells: string[] = []
      for (const cellNode of current.children) {
        if (
          isMarkdocTagNode(cellNode) &&
          (cellNode.name === 'th' || cellNode.name === 'td')
        ) {
          cells.push(
            escapeTableCell(serializeInline(cellNode.children, canMaintain))
          )
        }
      }
      if (cells.length > 0) rows.push(cells)
      return
    }
    for (const child of current.children) collectRows(child)
  }
  collectRows(node.children)
  if (rows.length === 0) return ''
  const width = rows.reduce((max, r) => Math.max(max, r.length), 0)
  const pad = (r: string[]) =>
    Array.from({ length: width }, (_, index) => r[index] ?? '')
  const header = pad(rows[0]!)
  const divider = Array.from({ length: width }, () => '---')
  const body = rows.slice(1).map(pad)
  return [
    `| ${header.join(' | ')} |`,
    `| ${divider.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n')
}

function serializeListNode(
  node: MarkdocTagNode,
  canMaintain: boolean,
  depth = 0
): string {
  const ordered = node.name === 'ol'
  const start =
    ordered && typeof node.attributes.start === 'number'
      ? node.attributes.start
      : 1
  const indent = '  '.repeat(depth)
  const lines: string[] = []
  let index = 0
  for (const child of node.children) {
    if (!isMarkdocTagNode(child) || child.name !== 'li') continue
    const marker = ordered ? `${start + index}. ` : '- '
    index += 1
    const nestedLists: string[] = []
    const contentBlocks: string[] = []
    for (const itemChild of child.children) {
      if (
        isMarkdocTagNode(itemChild) &&
        (itemChild.name === 'ul' || itemChild.name === 'ol')
      ) {
        nestedLists.push(serializeListNode(itemChild, canMaintain, depth + 1))
      } else if (isMarkdocTagNode(itemChild) && itemChild.name === 'p') {
        const text = serializeInline(itemChild.children, canMaintain).trim()
        if (text) contentBlocks.push(text)
      } else if (typeof itemChild === 'string' || typeof itemChild === 'number') {
        const text = String(itemChild).trim()
        if (text) contentBlocks.push(text)
      } else {
        const block = serializeBlock(itemChild, canMaintain)
        if (block) contentBlocks.push(block)
      }
    }
    const first = contentBlocks[0] ?? ''
    const rest = contentBlocks.slice(1)
    lines.push(`${indent}${marker}${first}`)
    for (const block of rest) {
      lines.push(indentLines(block, `${indent}  `))
    }
    for (const nested of nestedLists) {
      if (nested) lines.push(nested)
    }
  }
  return lines.join('\n')
}

function serializeAttributeNode(
  node: MarkdocTagNode,
  canMaintain: boolean,
  depth = 0
): string {
  const indent = '  '.repeat(depth)
  const name =
    typeof node.attributes.name === 'string' ? node.attributes.name : ''
  const type =
    typeof node.attributes.type === 'string' ? node.attributes.type : ''
  const meta: string[] = []
  if (type) meta.push(type)
  if (node.attributes.required === true) meta.push('required')
  if (node.attributes.nullable === true) meta.push('nullable')
  if (node.attributes.expandable === true) meta.push('expandable')
  if (node.attributes.includable === true) meta.push('includable')
  if (typeof node.attributes.in === 'string' && node.attributes.in.trim()) {
    meta.push(`in: ${node.attributes.in.trim()}`)
  }
  if (node.attributes.secret === true) {
    meta.push('secret')
    meta.push('default: <SECRET_VALUE>')
  } else if (
    node.attributes.default !== undefined &&
    node.attributes.default !== null
  ) {
    meta.push(`default: ${String(node.attributes.default)}`)
  }
  if (node.attributes.pii === true) meta.push('PII')
  if (node.attributes.deprecated === true) meta.push('deprecated')
  if (node.attributes.secondary === true) meta.push('secondary')

  const enumNodes: MarkdocTagNode[] = []
  const nestedAttrs: MarkdocTagNode[] = []
  const bodyNodes: MarkdocRenderNode[] = []
  for (const child of collectVisibleChildren(node.children, canMaintain)) {
    if (isMarkdocTagNode(child) && child.name === 'EnumValue') {
      enumNodes.push(child)
    } else if (isMarkdocTagNode(child) && child.name === 'Attribute') {
      nestedAttrs.push(child)
    } else if (isMarkdocTagNode(child) && child.name === 'p') {
      const kept: MarkdocRenderNode[] = []
      for (const pChild of collectVisibleChildren(child.children, canMaintain)) {
        if (isMarkdocTagNode(pChild) && pChild.name === 'EnumValue') {
          enumNodes.push(pChild)
        } else {
          kept.push(pChild)
        }
      }
      if (kept.length > 0) {
        bodyNodes.push({ ...child, children: kept })
      }
    } else {
      bodyNodes.push(child)
    }
  }

  const bodyText = normalizeBlocks(
    bodyNodes.map((child) => serializeBlock(child, canMaintain))
  )
  const firstParagraphSingleLine =
    bodyText && !bodyText.includes('\n') ? bodyText : null
  const header = `${indent}- ${inlineCode(name)}${meta.length > 0 ? ` (${meta.join(', ')})` : ''}${firstParagraphSingleLine ? `: ${firstParagraphSingleLine}` : ''}`
  const lines = [header]
  if (bodyText && !firstParagraphSingleLine) {
    lines.push(indentLines(bodyText, `${indent}  `))
  }
  for (const enumNode of enumNodes) {
    const val =
      typeof enumNode.attributes.value === 'string'
        ? enumNode.attributes.value
        : ''
    const isDefault = enumNode.attributes.default === true
    const desc = serializeInline(enumNode.children, canMaintain).trim()
    lines.push(
      `${indent}  - ${inlineCode(val)}${isDefault ? ' (default)' : ''}${desc && desc !== val ? `: ${desc}` : ''}`
    )
  }
  for (const nested of nestedAttrs) {
    lines.push(serializeAttributeNode(nested, canMaintain, depth + 1))
  }
  return lines.join('\n')
}

function serializeAttributeListNode(
  node: MarkdocTagNode,
  canMaintain: boolean
): string {
  const attrs = collectVisibleChildren(node.children, canMaintain).filter(
    (child): child is MarkdocTagNode =>
      isMarkdocTagNode(child) && child.name === 'Attribute'
  )
  if (attrs.length === 0) return ''
  const locations = Array.isArray(node.attributes.locations)
    ? (node.attributes.locations as string[])
    : []
  const orderedLocations = LOCATION_ORDER.filter((loc) =>
    locations.includes(loc)
  )
  const shouldGroup =
    orderedLocations.length > 1 &&
    attrs.every((item) => typeof item.attributes.in === 'string')

  if (shouldGroup) {
    const groups: string[] = []
    for (const loc of orderedLocations) {
      const groupItems = attrs.filter((item) => item.attributes.in === loc)
      if (groupItems.length === 0) continue
      groups.push(
        [
          `#### ${LOCATION_LABELS[loc] ?? loc}`,
          '',
          ...groupItems.map((item) =>
            serializeAttributeNode(item, canMaintain, 0)
          ),
        ].join('\n')
      )
    }
    return groups.join('\n\n')
  }
  return attrs.map((item) => serializeAttributeNode(item, canMaintain, 0)).join('\n')
}

function serializeCodeBlockNode(node: MarkdocTagNode): string {
  const language =
    typeof node.attributes.language === 'string'
      ? node.attributes.language
      : 'text'
  const code =
    typeof node.attributes.code === 'string'
      ? node.attributes.code
      : extractPlainText(node.children).replace(/\n$/, '')
  const title =
    typeof node.attributes.title === 'string' && node.attributes.title.trim()
      ? node.attributes.title.trim()
      : node.attributes.kind === 'response'
        ? 'Response'
        : null
  const variant =
    node.attributes.variant === 'local-development'
      ? ' (Local development)'
      : node.attributes.variant === 'legacy'
        ? ' (Legacy)'
        : ''
  const parts: string[] = []
  if (title) parts.push(`**${title}${variant}**`)
  parts.push(fencedCode(language, code))
  return parts.join('\n\n')
}

function serializeCodeTabsNode(node: MarkdocTagNode): string {
  const tabs = Array.isArray(node.attributes.tabs)
    ? (node.attributes.tabs as ExtractedCodeTabItem[])
    : []
  const parts: string[] = []
  if (typeof node.attributes.title === 'string' && node.attributes.title.trim()) {
    parts.push(`#### ${node.attributes.title.trim()}`)
  }
  for (const tab of tabs) {
    const label =
      tab.title?.trim() || (tab.kind === 'response' ? 'Response' : tab.language)
    const variant =
      tab.variant === 'local-development'
        ? ' (Local development)'
        : tab.variant === 'legacy'
          ? ' (Legacy)'
          : ''
    parts.push(`**${label}${variant}**\n\n${fencedCode(tab.language, tab.code)}`)
  }
  return parts.join('\n\n')
}

function serializeBlock(
  node: MarkdocRenderNode,
  canMaintain: boolean
): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node).trim()
  }
  if (Array.isArray(node)) {
    return normalizeBlocks(node.map((child) => serializeBlock(child, canMaintain)))
  }
  if (!isMarkdocTagNode(node)) return ''

  switch (node.name) {
    case 'article':
    case 'div':
    case 'section':
      return normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(node.name.slice(1))
      const text = serializeInline(node.children, canMaintain).trim()
      return text ? `${'#'.repeat(level)} ${text}` : ''
    }
    case 'p':
      return serializeInline(node.children, canMaintain).trim()
    case 'hr':
      return '---'
    case 'pre': {
      const language =
        typeof node.attributes['data-language'] === 'string'
          ? node.attributes['data-language']
          : ''
      const code = extractPlainText(node.children).replace(/\n$/, '')
      return fencedCode(language, code)
    }
    case 'blockquote': {
      const inner = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      if (!inner) return ''
      return inner
        .split('\n')
        .map((line) => (line.length > 0 ? `> ${line}` : '>'))
        .join('\n')
    }
    case 'ul':
    case 'ol':
      return serializeListNode(node, canMaintain, 0)
    case 'table':
      return serializeTableNode(node, canMaintain)

    // --- Allowlisted Markdoc tags (spec §4.2) ---
    case 'Visibility': {
      if (!shouldIncludeVisibility(node.attributes.for, canMaintain)) return ''
      return normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
    }
    case 'Endpoint': {
      const method = String(node.attributes.method ?? '').toUpperCase()
      const path = String(node.attributes.path ?? '')
      const badges = [
        node.attributes.audience === 'internal' ? '[internal]' : null,
        node.attributes.deprecated === true ? '(deprecated)' : null,
      ].filter(Boolean)
      const header = [
        `${inlineCode(`${method} ${path}`)}${badges.length > 0 ? ` ${badges.join(' ')}` : ''}`,
        typeof node.attributes.auth === 'string' && node.attributes.auth.trim()
          ? `Auth: ${node.attributes.auth.trim()}`
          : null,
        typeof node.attributes.dataScope === 'string' &&
        node.attributes.dataScope.trim()
          ? `Data scope: ${node.attributes.dataScope.trim()}`
          : null,
      ]
        .filter((line): line is string => line !== null)
        .join('\n\n')
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      return normalizeBlocks([header, body])
    }
    case 'Method': {
      const signature = String(
        node.attributes.signature ?? node.attributes.name ?? ''
      )
      const meta = [
        typeof node.attributes.package === 'string' &&
        node.attributes.package.trim()
          ? `Package: ${inlineCode(node.attributes.package.trim())}`
          : null,
        typeof node.attributes.since === 'string' && node.attributes.since.trim()
          ? `Available since: ${node.attributes.since.trim()}`
          : null,
        node.attributes.deprecated === true ? 'Deprecated' : null,
      ].filter(Boolean)
      const header = [
        inlineCode(signature),
        meta.length > 0 ? meta.join(' · ') : null,
      ]
        .filter((line): line is string => line !== null)
        .join('\n\n')
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      return normalizeBlocks([header, body])
    }
    case 'AttributeList':
      return serializeAttributeListNode(node, canMaintain)
    case 'Attribute':
      return serializeAttributeNode(node, canMaintain, 0)
    case 'Returns': {
      const parts = ['**Returns**']
      if (node.attributes.status !== undefined) {
        parts.push(inlineCode(String(node.attributes.status)))
      }
      if (typeof node.attributes.type === 'string' && node.attributes.type.trim()) {
        parts.push(inlineCode(node.attributes.type.trim()))
      }
      const header = parts.join(' ')
      const desc =
        typeof node.attributes.description === 'string' &&
        node.attributes.description.trim()
          ? node.attributes.description.trim()
          : null
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      const includeDesc = desc && body !== desc ? desc : null
      return normalizeBlocks([header, includeDesc ?? '', body])
    }
    case 'Errors': {
      const title =
        typeof node.attributes.title === 'string' && node.attributes.title.trim()
          ? node.attributes.title.trim()
          : 'Errors'
      const items = collectVisibleChildren(node.children, canMaintain)
        .map((child) => serializeBlock(child, canMaintain))
        .filter(Boolean)
      if (items.length === 0) return ''
      return normalizeBlocks([`### ${title}`, items.join('\n')])
    }
    case 'ErrorItem': {
      const code = String(node.attributes.code ?? '')
      const meta: string[] = []
      if (typeof node.attributes.status === 'number') {
        meta.push(`HTTP ${node.attributes.status}`)
      }
      meta.push(
        node.attributes.retryable === true ? 'retryable' : 'not retryable'
      )
      if (
        typeof node.attributes.domain === 'string' &&
        node.attributes.domain.trim()
      ) {
        meta.push(node.attributes.domain.trim())
      }
      if (node.attributes.state === 'deprecated') meta.push('deprecated')
      if (
        typeof node.attributes.renamedTo === 'string' &&
        node.attributes.renamedTo.trim()
      ) {
        meta.push(`renamed to ${inlineCode(node.attributes.renamedTo.trim())}`)
      }
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      const singleLine = body && !body.includes('\n') ? body : null
      const head = `- ${inlineCode(code)} (${meta.join(', ')})${singleLine ? `: ${singleLine}` : ''}`
      return body && !singleLine
        ? `${head}\n${indentLines(body, '  ')}`
        : head
    }
    case 'CodeTabs':
      return serializeCodeTabsNode(node)
    case 'CodeBlock':
      return serializeCodeBlockNode(node)
    case 'Callout': {
      const typeKey =
        typeof node.attributes.type === 'string' ? node.attributes.type : 'note'
      const typeLabel = CALLOUT_LABELS[typeKey] ?? 'Note'
      const title =
        typeof node.attributes.title === 'string' && node.attributes.title.trim()
          ? `: ${node.attributes.title.trim()}`
          : ''
      const region =
        typeof node.attributes.region === 'string' &&
        node.attributes.region.trim()
          ? ` (${node.attributes.region.trim()})`
          : ''
      const inner = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      const combined = `**${typeLabel}${title}${region}**${inner ? `\n\n${inner}` : ''}`
      return combined
        .split('\n')
        .map((line) => (line.length > 0 ? `> ${line}` : '>'))
        .join('\n')
    }
    case 'Steps': {
      const variant =
        typeof node.attributes.variant === 'string'
          ? node.attributes.variant
          : 'numbered'
      const steps = collectVisibleChildren(node.children, canMaintain).filter(
        (child): child is MarkdocTagNode =>
          isMarkdocTagNode(child) && child.name === 'Step'
      )
      return steps
        .map((step, index) => {
          const title = String(step.attributes.title ?? `Step ${index + 1}`)
          const scope =
            typeof step.attributes.scope === 'string'
              ? ` [${step.attributes.scope}]`
              : ''
          const destructive =
            step.attributes.destructive === true ? ' (destructive)' : ''
          const prefix = variant === 'checklist' ? '- [ ] ' : `${index + 1}. `
          const body = normalizeBlocks(
            step.children.map((child) => serializeBlock(child, canMaintain))
          )
          const head = `${prefix}**${title}**${scope}${destructive}`
          return body ? `${head}\n\n${indentLines(body, '   ')}` : head
        })
        .join('\n\n')
    }
    case 'Tabs': {
      const tabs = collectVisibleChildren(node.children, canMaintain).filter(
        (child): child is MarkdocTagNode =>
          isMarkdocTagNode(child) && child.name === 'Tab'
      )
      return tabs
        .map((tab) => {
          const label = String(tab.attributes.label ?? 'Tab')
          const body = normalizeBlocks(
            tab.children.map((child) => serializeBlock(child, canMaintain))
          )
          return normalizeBlocks([`#### ${label}`, body])
        })
        .filter(Boolean)
        .join('\n\n')
    }
    case 'Entity': {
      const name = String(node.attributes.name ?? '')
      const kind = String(node.attributes.kind ?? '')
      const entityKey = String(node.attributes.entityKey ?? '')
      const owner =
        typeof node.attributes.owner === 'string' && node.attributes.owner.trim()
          ? `, owner: ${node.attributes.owner.trim()}`
          : ''
      const header = `**${name}** (${kind}, ${inlineCode(entityKey)}${owner})`
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      return normalizeBlocks([header, body])
    }
    case 'StateMachine': {
      const title =
        typeof node.attributes.title === 'string' && node.attributes.title.trim()
          ? node.attributes.title.trim()
          : `${String(node.attributes.entity ?? 'Entity')} lifecycle`
      const initial = String(node.attributes.initial ?? '')
      const states = Array.isArray(node.attributes.states)
        ? (node.attributes.states as ExtractedStateItem[])
        : []
      const transitions = Array.isArray(node.attributes.transitions)
        ? (node.attributes.transitions as ExtractedTransitionItem[])
        : []
      const parts = [`### ${title}`, `Initial state: ${inlineCode(initial)}`]
      if (states.length > 0) {
        parts.push(
          [
            '| State | Label | Notes |',
            '| --- | --- | --- |',
            ...states.map((s) => {
              const notes = [
                s.terminal ? 'Terminal' : null,
                s.computedBadge ? `Badge: ${s.computedBadge}` : null,
                s.description || null,
              ]
                .filter(Boolean)
                .join(' · ')
              return `| ${inlineCode(s.id)} | ${escapeTableCell(s.label)} | ${escapeTableCell(notes)} |`
            }),
          ].join('\n')
        )
      }
      const allowed = transitions.filter((t) => t.allowed)
      if (allowed.length > 0) {
        parts.push(
          [
            '| From | To | Event | Condition | Side effects |',
            '| --- | --- | --- | --- | --- |',
            ...allowed.map(
              (t) =>
                `| ${inlineCode(t.from)} | ${inlineCode(t.to)} | ${escapeTableCell(t.event)} | ${escapeTableCell(t.condition ?? '')} | ${escapeTableCell(t.sideEffects ?? '')} |`
            ),
          ].join('\n')
        )
      }
      const disallowed = transitions.filter((t) => !t.allowed)
      if (disallowed.length > 0) {
        parts.push(
          [
            '#### Changes that are not allowed',
            '',
            '| From | To | Event | Reason |',
            '| --- | --- | --- | --- |',
            ...disallowed.map(
              (t) =>
                `| ${inlineCode(t.from)} | ${inlineCode(t.to)} | ${escapeTableCell(t.event)} | ${escapeTableCell(t.reason)} |`
            ),
          ].join('\n')
        )
      }
      return parts.join('\n\n')
    }
    case 'SideEffects': {
      const title =
        typeof node.attributes.title === 'string' && node.attributes.title.trim()
          ? node.attributes.title.trim()
          : 'Side effects'
      const asyncSuffix = node.attributes.async === true ? ' (async)' : ''
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      return normalizeBlocks([`**${title}${asyncSuffix}**`, body])
    }
    case 'Rule': {
      const name = String(node.attributes.name ?? '')
      const regions = Array.isArray(node.attributes.regions)
        ? (node.attributes.regions as string[])
        : []
      const regionText =
        regions.length > 0 ? ` (Applies in: ${regions.join(', ')})` : ''
      const statusText =
        canMaintain && typeof node.attributes.status === 'string'
          ? ` [${node.attributes.status}]`
          : ''
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      return normalizeBlocks([`**${name}**${regionText}${statusText}`, body])
    }
    case 'Source':
      return serializeSource(node)
    case 'Decision':
      return serializeDecision(node, canMaintain)
    case 'Sequence': {
      const title = String(node.attributes.title ?? 'Sequence')
      const actors = Array.isArray(node.attributes.actors)
        ? (node.attributes.actors as Array<{ id: string; label: string }>)
        : []
      const steps = Array.isArray(node.attributes.steps)
        ? (node.attributes.steps as ExtractedSequenceStepItem[])
        : []
      const parts = [`### ${title}`]
      if (actors.length > 0) {
        parts.push(
          `Actors: ${actors.map((a) => `${a.label} (${inlineCode(a.id)})`).join(', ')}`
        )
      }
      if (steps.length > 0) {
        parts.push(
          steps
            .map(
              (step, index) =>
                `${index + 1}. ${inlineCode(step.from)} -> ${inlineCode(step.to)}: ${step.label}${step.sync ? '' : ' (async)'}${step.note ? ` — ${step.note}` : ''}`
            )
            .join('\n')
        )
      }
      if (
        typeof node.attributes.caption === 'string' &&
        node.attributes.caption.trim()
      ) {
        parts.push(node.attributes.caption.trim())
      }
      return parts.join('\n\n')
    }
    case 'UnderTheHood': {
      const title =
        typeof node.attributes.title === 'string' && node.attributes.title.trim()
          ? node.attributes.title.trim()
          : 'Under the hood'
      const target =
        typeof node.attributes.targetEntity === 'string' &&
        node.attributes.targetEntity.trim()
          ? `Target entity: ${inlineCode(node.attributes.targetEntity.trim())}`
          : ''
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      return normalizeBlocks([`### ${title}`, target, body])
    }
    case 'UsedBy': {
      const title =
        typeof node.attributes.title === 'string' && node.attributes.title.trim()
          ? node.attributes.title.trim()
          : 'Used by'
      const targets = Array.isArray(node.attributes.targets)
        ? (node.attributes.targets as string[])
        : []
      const body = normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
      const targetList =
        !body && targets.length > 0
          ? targets.map((t) => `- ${inlineCode(t)}`).join('\n')
          : ''
      return normalizeBlocks([`### ${title}`, targetList, body])
    }
    default:
      return normalizeBlocks(
        node.children.map((child) => serializeBlock(child, canMaintain))
      )
  }
}

/**
 * Walks the sanitized Markdoc AST deterministically to emit clean plain
 * Markdown for AI/agent consumption (spec §4.1 #5, §4.2 #18):
 * - `{% visibility for="all" %}` and `for="agents"` are included.
 * - `{% visibility for="humans" %}` is stripped.
 * - `{% visibility for="maintainers" %}` is included only when `canMaintain` is true.
 * - Nested `{% attribute %}` trees flatten to indented bullets.
 */
export function serializeMarkdocToMarkdown(
  markdown: string,
  options: DocsMarkdownExportOptions = {}
): string {
  if (!markdown || !markdown.trim()) return ''
  const tree = prepareMarkdocTree(markdown)
  return serializeBlock(tree, options.canMaintain === true)
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// ---------------------------------------------------------------------------
// Structured fields serialization
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function scalarText(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' || typeof value === 'number')
    return String(value)
  return JSON.stringify(value)
}

function cell(value: unknown): string {
  if (isEmptyDocsValue(value)) return ''
  return scalarText(value).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
}

function table(rows: Record<string, unknown>[], declared: string[]): string {
  const columns = [...declared]
  for (const row of rows)
    for (const key of Object.keys(row))
      if (!columns.includes(key)) columns.push(key)
  return [
    `| ${columns.map(humanizeFieldName).join(' | ')} |`,
    `| ${columns.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${columns.map((c) => cell(row[c])).join(' | ')} |`),
  ].join('\n')
}

function isInline(name: string, value: unknown): boolean {
  return (
    !Array.isArray(value) &&
    !isRecord(value) &&
    (String(value).length < 80 || name === 'path' || name === 'method')
  )
}

function fieldMarkdown(
  name: string,
  value: unknown,
  type: string | undefined
): string {
  const label = humanizeFieldName(name)
  if (Array.isArray(value)) {
    if (value.every(isRecord))
      return `### ${label}\n\n${table(value as Record<string, unknown>[], templateColumns(type) ?? [])}`
    return `### ${label}\n\n${value.map((item) => `- ${scalarText(item)}`).join('\n')}`
  }
  if (isRecord(value))
    return `### ${label}\n\n${Object.entries(value)
      .map(
        ([key, entry]) => `- ${humanizeFieldName(key)}: ${scalarText(entry)}`
      )
      .join('\n')}`
  return `### ${label}\n\n${scalarText(value)}`
}

function blockFieldsMarkdown(
  block: DocsViewBlock,
  kind: ReturnType<typeof buildDocsPageView>['kind'],
  canMaintain: boolean
): string[] {
  const order = kind ? DOCS_TEMPLATES[kind].fields : []
  const allowedNames = Object.keys(block.fields).filter(
    (name) => canMaintain || !isMaintainerField(kind, name)
  )
  const orderedNames = [
    ...order
      .map((field) => field.name)
      .filter((name) => allowedNames.includes(name)),
    ...allowedNames.filter(
      (name) => !order.some((field) => field.name === name)
    ),
  ]
  const inline = orderedNames.filter((name) =>
    isInline(name, block.fields[name])
  )
  const parts: string[] = []
  if (inline.length > 0)
    parts.push(
      inline
        .map(
          (name) =>
            `- ${humanizeFieldName(name)}: ${scalarText(block.fields[name])}`
        )
        .join('\n')
    )
  for (const name of orderedNames.filter((name) => !inline.includes(name)))
    parts.push(
      fieldMarkdown(
        name,
        block.fields[name],
        order.find((field) => field.name === name)?.type
      )
    )
  return parts
}

/**
 * The page as deterministic plain Markdown, built from the reader's view and
 * serialized from the Markdoc AST:
 * - Archived pages and non-internal visibility pages return `''`.
 * - Maintainer-tier fields/sections and `{% visibility for="maintainers" %}`
 *   are included only when `options.canMaintain` is true.
 * - `{% visibility for="humans" %}` is stripped; `for="agents"` and `for="all"`
 *   are included.
 */
export function docsPageMarkdown(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined,
  options: DocsMarkdownExportOptions = {}
): string {
  if (
    detail.page.lifecycle === 'archived' ||
    detail.page.archivedAt != null ||
    detail.page.visibility !== 'internal'
  ) {
    return ''
  }
  const canMaintain = options.canMaintain === true
  const visibleDetail: DocsPageDetail = {
    ...detail,
    sections: detail.sections.filter(
      (section) =>
        section.visibility === 'internal'
    ),
  }
  const view = buildDocsPageView(visibleDetail, unit)
  const hiddenSections = canMaintain
    ? new Set<string>()
    : maintainerSectionKeys(view.kind)

  const parts = [`# ${detail.page.title}`]
  if (detail.page.summary) parts.push(detail.page.summary)
  if (view.lede) {
    const lede = [
      ...view.lede.operations.map(
        (operation) => `\`${operation.method} ${operation.path}\``
      ),
      view.lede.auth,
      view.lede.dataScope,
    ].filter((line): line is string => !!line)
    if (lede.length) parts.push(lede.join('\n\n'))
  }
  for (const block of view.blocks) {
    if (!canMaintain && hiddenSections.has(titleKey(block.title))) continue
    const fieldParts = blockFieldsMarkdown(block, view.kind, canMaintain)
    const prose = block.prose?.bodyMarkdown
      ? serializeMarkdocToMarkdown(block.prose.bodyMarkdown, { canMaintain })
      : ''
    if (fieldParts.length === 0 && !prose) continue
    parts.push(`## ${block.title}`)
    parts.push(...fieldParts)
    if (prose) parts.push(prose)
  }
  for (const section of [...view.extras, ...view.superseded]) {
    if (!canMaintain && hiddenSections.has(titleKey(section.title))) continue
    if (!section.bodyMarkdown) continue
    const serialized = serializeMarkdocToMarkdown(section.bodyMarkdown, {
      canMaintain,
    })
    if (!serialized) continue
    parts.push(`## ${section.title}`, serialized)
  }
  return `${parts.join('\n\n')}\n`
}

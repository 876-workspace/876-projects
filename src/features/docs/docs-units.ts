import {
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  type DocsUnitKind,
} from '@876/projects/contracts'
import type { DocsNavPage } from '@876/projects/contracts'

/**
 * Reader-side view of a documentation unit. The page contract does not carry
 * unit fields, so they are joined in from the docs readiness rows (and from
 * the page itself when a newer contract exposes them).
 */
export type DocsUnitStatus = 'stub' | 'draft' | 'verified' | 'stale'

export type DocsUnitMeta = {
  kind: DocsUnitKind | null
  unitKey: string | null
  status: DocsUnitStatus | null
}

export function isDocsUnitKind(value: unknown): value is DocsUnitKind {
  return (
    typeof value === 'string' &&
    (DOCS_UNIT_KINDS as readonly string[]).includes(value)
  )
}

export function isDocsUnitStatus(value: unknown): value is DocsUnitStatus {
  return (
    value === 'stub' ||
    value === 'draft' ||
    value === 'verified' ||
    value === 'stale'
  )
}

/** Read optional unit fields off a page-shaped object without trusting them. */
export function unitMetaFromPage(page: object): DocsUnitMeta | null {
  const raw = page as Record<string, unknown>
  const kind = isDocsUnitKind(raw.unitKind) ? raw.unitKind : null
  const unitKey = typeof raw.unitKey === 'string' ? raw.unitKey : null
  const status = isDocsUnitStatus(raw.unitStatus) ? raw.unitStatus : null
  if (!kind && !unitKey && !status) return null
  return { kind, unitKey, status }
}

/** Container segment of a `kind:container/name` unit key. */
export function containerFromUnitKey(unitKey: string | null): string | null {
  if (!unitKey) return null
  const rest = unitKey.slice(unitKey.indexOf(':') + 1)
  const slash = rest.lastIndexOf('/')
  return slash > 0 ? rest.slice(0, slash) : null
}

export const DOCS_UNIT_SECTION_LABELS = [
  'Overview',
  'Features',
  'Workflows',
  'Business rules',
  'Integrations',
  'SDK',
  'Endpoints',
  'Data models',
  'Events',
  'Metric or analytics report',
  'Jobs',
  'Configuration',
  'Errors',
  'Components',
  'Modules',
  'Decisions',
  'Guides',
] as const
export type DocsUnitSectionLabel = (typeof DOCS_UNIT_SECTION_LABELS)[number]

const KIND_SECTION: Record<DocsUnitKind, DocsUnitSectionLabel> = {
  overview: 'Overview',
  architecture: 'Overview',
  feature: 'Features',
  workflow: 'Workflows',
  'business-rule': 'Business rules',
  integration: 'Integrations',
  'sdk-resource': 'SDK',
  'sdk-method': 'SDK',
  metric: 'Metric or analytics report',
  'analytics-report': 'Metric or analytics report',
  'cli-command': 'SDK',
  endpoint: 'Endpoints',
  'data-model': 'Data models',
  event: 'Events',
  job: 'Jobs',
  config: 'Configuration',
  error: 'Errors',
  component: 'Components',
  module: 'Modules',
  symbol: 'Modules',
  decision: 'Decisions',
  concept: 'Guides',
  'how-to': 'Guides',
}

export function docsUnitSectionLabel(kind: DocsUnitKind): DocsUnitSectionLabel {
  return KIND_SECTION[kind]
}

// ---------------------------------------------------------------------------
// Nav grouping

export type DocsNavEntity = {
  id: string
  name: string
  kind: string
  parentEntityId: string | null
}

export type DocsUnitNavPage = DocsNavPage & { unit: DocsUnitMeta }

export type DocsNavSection = {
  label: DocsUnitSectionLabel
  pages: DocsUnitNavPage[]
}

export type DocsNavGroup = {
  id: string
  name: string
  sections: DocsNavSection[]
  children: DocsNavGroup[]
}

const UNMAPPED_ID = '__unmapped__'

function compareNavPages(a: DocsNavPage, b: DocsNavPage) {
  const orderA = a.navigationOrder ?? Number.MAX_SAFE_INTEGER
  const orderB = b.navigationOrder ?? Number.MAX_SAFE_INTEGER
  return orderA - orderB || a.title.localeCompare(b.title)
}

function sectionsFor(pages: DocsUnitNavPage[]): DocsNavSection[] {
  const byLabel = new Map<DocsUnitSectionLabel, DocsUnitNavPage[]>()
  for (const page of pages) {
    const label = docsUnitSectionLabel(page.unit.kind ?? 'concept')
    byLabel.set(label, [...(byLabel.get(label) ?? []), page])
  }
  return DOCS_UNIT_SECTION_LABELS.flatMap((label) => {
    const list = byLabel.get(label)
    return list ? [{ label, pages: [...list].sort(compareNavPages) }] : []
  })
}

/**
 * Group unit pages for the left nav: entity tree (parent chain from the
 * Software map), then kind sections. Pages whose entity is unknown fall back
 * to their unit-key container, then to `Unmapped`.
 */
export function groupUnitPagesForNav(
  pages: readonly DocsUnitNavPage[],
  entities: readonly DocsNavEntity[]
): DocsNavGroup[] {
  const entityById = new Map(entities.map((entity) => [entity.id, entity]))
  const direct = new Map<string, DocsUnitNavPage[]>()
  const containers = new Map<string, DocsUnitNavPage[]>()
  const unmapped: DocsUnitNavPage[] = []
  for (const page of pages) {
    if (page.entityId && entityById.has(page.entityId)) {
      direct.set(page.entityId, [...(direct.get(page.entityId) ?? []), page])
      continue
    }
    const container = containerFromUnitKey(page.unit.unitKey)
    if (container) {
      containers.set(container, [...(containers.get(container) ?? []), page])
    } else unmapped.push(page)
  }

  // Entities that carry pages, plus every ancestor so the tree stays connected.
  const included = new Set<string>()
  for (const id of direct.keys()) {
    const seen = new Set<string>()
    let current: string | null = id
    while (current && !seen.has(current) && entityById.has(current)) {
      seen.add(current)
      included.add(current)
      current = entityById.get(current)?.parentEntityId ?? null
    }
  }
  const childrenOf = new Map<string, string[]>()
  const roots: string[] = []
  for (const id of included) {
    const parentId = entityById.get(id)?.parentEntityId ?? null
    if (parentId && included.has(parentId) && parentId !== id) {
      childrenOf.set(parentId, [...(childrenOf.get(parentId) ?? []), id])
    } else roots.push(id)
  }
  const build = (id: string, trail: Set<string>): DocsNavGroup => {
    const next = new Set(trail).add(id)
    return {
      id,
      name: entityById.get(id)?.name ?? id,
      sections: sectionsFor(direct.get(id) ?? []),
      children: (childrenOf.get(id) ?? [])
        .filter((child) => !next.has(child))
        .map((child) => build(child, next))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }
  }
  // A cycle among parents leaves no root; surface its members as roots.
  const rootIds =
    roots.length > 0 || included.size === 0 ? roots : [...included]
  const groups = rootIds
    .map((id) => build(id, new Set()))
    .sort((a, b) => a.name.localeCompare(b.name))
  for (const [container, list] of [...containers].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    groups.push({
      id: `container:${container}`,
      name: container,
      sections: sectionsFor(list),
      children: [],
    })
  }
  if (unmapped.length > 0) {
    groups.push({
      id: UNMAPPED_ID,
      name: 'Unmapped',
      sections: sectionsFor(unmapped),
      children: [],
    })
  }
  return groups
}

export function groupContainsPage(
  group: DocsNavGroup,
  pageId: string
): boolean {
  return (
    group.sections.some((section) =>
      section.pages.some((page) => page.id === pageId)
    ) || group.children.some((child) => groupContainsPage(child, pageId))
  )
}

// ---------------------------------------------------------------------------
// Structured fields

export type DocsFieldsParse =
  { ok: true; fields: Record<string, unknown> } | { ok: false }

const FIELDS_FENCE = /^\s*```(?:json)?[^\S\n]*\n([\s\S]*?)\n?```\s*$/

/** Parse the `fields` section (a fenced JSON object); never throws. */
export function parseFieldsMarkdown(markdown: string): DocsFieldsParse {
  const match = FIELDS_FENCE.exec(markdown)
  const body = match ? match[1] : markdown
  try {
    const value: unknown = JSON.parse(body ?? '')
    if (value && typeof value === 'object' && !Array.isArray(value))
      return { ok: true, fields: value as Record<string, unknown> }
  } catch {
    // fall through to raw display
  }
  return { ok: false }
}

/** Columns declared by a template type like `{name,type,required}[]`. */
export function templateColumns(type: string | undefined): string[] | null {
  const match = /^\{([^{}:]+)\}\[\]$/.exec(type ?? '')
  if (!match) return null
  return (match[1] ?? '')
    .split(',')
    .map((column) => column.trim())
    .filter(Boolean)
}

export function templateFieldType(
  kind: DocsUnitKind | null,
  name: string
): string | undefined {
  return kind
    ? DOCS_TEMPLATES[kind].fields.find((field) => field.name === name)?.type
    : undefined
}

/** Best template match by field-name overlap, or null when ambiguous. */
export function inferUnitKind(
  fields: Record<string, unknown>
): DocsUnitKind | null {
  const names = Object.keys(fields)
  if (names.length === 0) return null
  let best: DocsUnitKind | null = null
  let bestScore = 0
  let tie = false
  for (const kind of DOCS_UNIT_KINDS) {
    const templateNames = DOCS_TEMPLATES[kind].fields.map((f) => f.name)
    const hits = names.filter((name) => templateNames.includes(name)).length
    const score = hits / Math.max(names.length, templateNames.length)
    if (score > bestScore) {
      best = kind
      bestScore = score
      tie = false
    } else if (score === bestScore && score > 0) tie = true
  }
  return !tie && bestScore >= 0.6 ? best : null
}

export function humanizeFieldName(name: string): string {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export const BUSINESS_RULE_STATUS = {
  specified: { label: 'Specified', tone: 'good' },
  observed: { label: 'Observed in code', tone: 'warn' },
  undefined: { label: 'Undecided', tone: 'bad' },
} as const

// ---------------------------------------------------------------------------
// Code panel

export type DocsCodeExample = {
  language: string
  title: string
  code: string
}

/** Examples to show in the right-hand code panel; empty for other kinds. */
export function codeExamplesFromFields(
  kind: DocsUnitKind | null,
  fields: Record<string, unknown>
): DocsCodeExample[] {
  if (kind === 'endpoint') {
    const example = fields.example
    return typeof example === 'string' && example.trim()
      ? [{ language: 'text', title: 'Example', code: example }]
      : []
  }
  if (kind !== 'sdk-method' || !Array.isArray(fields.examples)) return []
  return fields.examples.flatMap((entry, index): DocsCodeExample[] => {
    if (!entry || typeof entry !== 'object') return []
    const { language, title, code } = entry as Record<string, unknown>
    if (typeof code !== 'string' || !code.trim()) return []
    return [
      {
        language:
          typeof language === 'string' && language.trim() ? language : 'text',
        title:
          typeof title === 'string' && title.trim()
            ? title
            : `Example ${index + 1}`,
        code,
      },
    ]
  })
}

// ---------------------------------------------------------------------------
// Exhibit fences in section markdown

export type DocsMarkdownSegment =
  | { type: 'markdown'; text: string }
  | { type: 'exhibit'; id: string; body: string }

/** Split markdown at ```exhibit <type> fences (unclosed fences stay text). */
export function splitExhibitFences(markdown: string): DocsMarkdownSegment[] {
  const lines = markdown.split('\n')
  const segments: DocsMarkdownSegment[] = []
  let buffer: string[] = []
  const flush = () => {
    if (buffer.length > 0)
      segments.push({ type: 'markdown', text: buffer.join('\n') })
    buffer = []
  }
  for (let i = 0; i < lines.length; i++) {
    const open = /^```exhibit\s+(\S+)\s*$/.exec(lines[i] ?? '')
    if (!open) {
      buffer.push(lines[i] ?? '')
      continue
    }
    let end = -1
    for (let j = i + 1; j < lines.length; j++) {
      if (/^```\s*$/.test(lines[j] ?? '')) {
        end = j
        break
      }
    }
    if (end === -1) {
      buffer.push(lines[i] ?? '')
      continue
    }
    flush()
    segments.push({
      type: 'exhibit',
      id: open[1] as string,
      body: lines.slice(i + 1, end).join('\n'),
    })
    i = end
  }
  flush()
  return segments
}

import {
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  type DocsFieldTier,
  type DocsUnitKind,
} from '@876/projects/contracts'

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

/**
 * The tier of a field (D05): where the article shows it. A field the template
 * does not name (a custom field) is a reader field.
 */
export function docsFieldTier(
  kind: DocsUnitKind | null,
  name: string
): DocsFieldTier {
  return (
    (kind
      ? DOCS_TEMPLATES[kind].fields.find((field) => field.name === name)?.tier
      : undefined) ?? 'reader'
  )
}

/**
 * What a reader calls a field: the template's `label` (D05). Only a custom
 * field with no label falls back to the mechanical splitting of its name.
 */
export function docsFieldLabel(
  kind: DocsUnitKind | null,
  name: string
): string {
  const label = kind
    ? DOCS_TEMPLATES[kind].fields.find((field) => field.name === name)?.label
    : undefined
  return label ?? humanizeFieldName(name)
}

// ---------------------------------------------------------------------------
// Keys shown as names (D05: never a raw key in the reader tier)

const UNIT_KEY = /^([a-z][a-z0-9-]*):(\S+)$/

/** A documentation unit key such as `business-rule:apps/billing-api/late-fees`. */
export function isDocsUnitKey(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = UNIT_KEY.exec(value)
  return !!match && isDocsUnitKind(match[1])
}

/**
 * A readable name for a unit key or an entity key: the last part of it, in
 * sentence case ("late-fees" is "Late fees"). Used only when no page title or
 * entity name is known.
 */
export function docsKeyName(key: string): string {
  const match = UNIT_KEY.exec(key)
  const path = match && isDocsUnitKind(match[1]) ? (match[2] ?? key) : key
  const last =
    path
      .split(/[\\/]/)
      .filter((part) => part !== '' && part !== '.' && part !== '..')
      .pop() ?? key
  return humanizeFieldName(last.replace(/\.[a-z]+$/, '').replace(/[:]/g, ' '))
}

/** Where a key leads: the page title, and the page when it is readable. */
export type DocsKeyReference = { title: string; pageKey: string | null }
export type DocsKeyReferences = ReadonlyMap<string, DocsKeyReference>

/** References for the unit keys of the project's readable pages. */
export function docsKeyReferencesFromPages(
  pages: readonly {
    key: string
    title: string
    unitKey?: string | null
    unitStatus?: string | null
    lifecycle?: string | null
  }[]
): DocsKeyReferences {
  const references = new Map<string, DocsKeyReference>()
  for (const page of pages) {
    if (page.unitStatus === 'stub' || page.lifecycle === 'archived') continue
    const reference = { title: page.title, pageKey: page.key }
    references.set(page.key, reference)
    if (page.unitKey) references.set(page.unitKey, reference)
  }
  return references
}

// ---------------------------------------------------------------------------
// Reference unit classifications & code panel

export const CALLABLE_UNIT_KINDS = [
  'endpoint',
  'sdk-method',
  'symbol',
  'cli-command',
] as const

export const OBJECT_UNIT_KINDS = ['sdk-resource', 'data-model'] as const

export const REFERENCE_UNIT_KINDS = [
  ...CALLABLE_UNIT_KINDS,
  ...OBJECT_UNIT_KINDS,
] as const

export function isCallableUnitKind(kind: DocsUnitKind | null): boolean {
  return (
    kind !== null && (CALLABLE_UNIT_KINDS as readonly string[]).includes(kind)
  )
}

export function isObjectUnitKind(kind: DocsUnitKind | null): boolean {
  return (
    kind !== null && (OBJECT_UNIT_KINDS as readonly string[]).includes(kind)
  )
}

export function isReferenceUnitKind(kind: DocsUnitKind | null): boolean {
  return (
    kind !== null && (REFERENCE_UNIT_KINDS as readonly string[]).includes(kind)
  )
}

export type DocsCodeExample = {
  language: string
  title: string
  code: string
  method?: string
  path?: string
  call?: string
  response?: string
}

function formatExampleValue(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value === 'string') {
    return value.trim() ? value : undefined
  }
  if (typeof value === 'object') {
    if (Array.isArray(value) && value.length === 0) return undefined
    if (!Array.isArray(value) && Object.keys(value).length === 0)
      return undefined
    return JSON.stringify(value, null, 2)
  }
  return String(value)
}

function extractFieldResponse(
  fields: Record<string, unknown>
): string | undefined {
  const direct =
    formatExampleValue(fields.response) ??
    formatExampleValue(fields.responseExample)
  if (direct) return direct
  const responses = fields.responses
  if (responses && typeof responses === 'object' && !Array.isArray(responses)) {
    for (const entry of Object.values(responses as Record<string, unknown>)) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const rec = entry as Record<string, unknown>
        const ex = formatExampleValue(rec.example ?? rec.body)
        if (ex) return ex
      }
    }
  }
  const returns = fields.returns
  if (returns && typeof returns === 'object' && !Array.isArray(returns)) {
    const rec = returns as Record<string, unknown>
    const ex = formatExampleValue(rec.example)
    if (ex) return ex
  }
  return undefined
}

function parseExamplesList(
  raw: unknown,
  defaults: {
    defaultLanguage: string
    method?: string
    path?: string
    call?: string
    fallbackResponse?: string
  }
): DocsCodeExample[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry, index): DocsCodeExample[] => {
    if (!entry || typeof entry !== 'object') return []
    const rec = entry as Record<string, unknown>
    const code = typeof rec.code === 'string' ? rec.code : ''
    if (!code.trim()) return []
    const language =
      typeof rec.language === 'string' && rec.language.trim()
        ? rec.language
        : defaults.defaultLanguage
    const title =
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title
        : `Example ${index + 1}`
    const response =
      formatExampleValue(rec.response ?? rec.returns ?? rec.output) ??
      defaults.fallbackResponse
    return [
      {
        language,
        title,
        code,
        ...(defaults.method ? { method: defaults.method } : {}),
        ...(defaults.path ? { path: defaults.path } : {}),
        ...(defaults.call ? { call: defaults.call } : {}),
        ...(response ? { response } : {}),
      },
    ]
  })
}

/** Examples to show in the right-hand code panel; empty for other kinds. */
export function codeExamplesFromFields(
  kind: DocsUnitKind | null,
  fields: Record<string, unknown>
): DocsCodeExample[] {
  if (kind === 'endpoint') {
    const method =
      typeof fields.method === 'string' && fields.method.trim()
        ? fields.method.trim().toUpperCase()
        : undefined
    const path =
      typeof fields.path === 'string' && fields.path.trim()
        ? fields.path.trim()
        : undefined
    const fallbackResponse = extractFieldResponse(fields)
    const fromList = parseExamplesList(fields.examples, {
      defaultLanguage: 'text',
      method,
      path,
      fallbackResponse,
    })
    const example =
      typeof fields.example === 'string' && fields.example.trim()
        ? fields.example
        : undefined
    if (example) {
      const first: DocsCodeExample = {
        language: /^curl\b/i.test(example.trim()) ? 'curl' : 'text',
        title: 'Example',
        code: example,
        ...(method ? { method } : {}),
        ...(path ? { path } : {}),
        ...(fallbackResponse ? { response: fallbackResponse } : {}),
      }
      return [first, ...fromList]
    }
    if (fromList.length > 0) return fromList
    if (method || path) {
      return [
        {
          language: 'text',
          title: 'Request',
          code: '',
          ...(method ? { method } : {}),
          ...(path ? { path } : {}),
          ...(fallbackResponse ? { response: fallbackResponse } : {}),
        },
      ]
    }
    return []
  }

  if (kind === 'sdk-method' || kind === 'symbol' || kind === 'cli-command') {
    const rawCall = kind === 'cli-command' ? fields.usage : fields.signature
    const call =
      typeof rawCall === 'string' && rawCall.trim() ? rawCall.trim() : undefined
    const fallbackResponse = extractFieldResponse(fields)
    const defaultLanguage = kind === 'cli-command' ? 'sh' : 'text'
    const fromList = parseExamplesList(fields.examples, {
      defaultLanguage,
      call,
      fallbackResponse,
    })
    if (fromList.length > 0) return fromList
    const singleExample = formatExampleValue(fields.example)
    if (singleExample) {
      return [
        {
          language: defaultLanguage,
          title: 'Example',
          code: singleExample,
          ...(call ? { call } : {}),
          ...(fallbackResponse ? { response: fallbackResponse } : {}),
        },
      ]
    }
    if (call) {
      return [
        {
          language: defaultLanguage,
          title: 'Usage',
          code: '',
          call,
          ...(fallbackResponse ? { response: fallbackResponse } : {}),
        },
      ]
    }
    return []
  }

  if (kind === 'sdk-resource' || kind === 'data-model') {
    const direct = formatExampleValue(fields.example ?? fields.objectExample)
    if (direct) {
      return [{ language: 'json', title: 'Example', code: direct }]
    }
    if (Array.isArray(fields.examples) && fields.examples.length > 0) {
      const fromList = parseExamplesList(fields.examples, {
        defaultLanguage: 'json',
      })
      if (fromList.length > 0) return [fromList[0]!]
      const firstFormatted = formatExampleValue(fields.examples[0])
      if (firstFormatted) {
        return [{ language: 'json', title: 'Example', code: firstFormatted }]
      }
    }
    return []
  }

  return []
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

import type { CallToolResult } from '@modelcontextprotocol/server'

/** What `view: summary` keeps from a result's `structuredContent`. */
const KEEP = new Set([
  'id',
  'key',
  'identifier',
  'number',
  'title',
  'name',
  'term',
  'statement',
  'text',
  'summary',
  'path',
  'entityId',
  'entityKey',
  'entityName',
  'kind',
  'unitKey',
  'suggestedUnitKey',
  'status',
  'state',
  'intent',
  'observed',
  'verified',
  'reason',
  'priority',
  'assignee',
  'updatedAt',
  'url',
  'count',
  'total',
  'totalCount',
  'memberIssueTotalCount',
  'hasMore',
  'has_more',
  'nextCursor',
  'nextStartingAfter',
])
/** A list's total count and paging fields, which `fields` never drops. */
const LIST_FACTS = [
  'count',
  'total',
  'totalCount',
  'total_count',
  'memberIssueTotalCount',
  'commentTotalCount',
  'postTotalCount',
  'hasMore',
  'has_more',
  'nextCursor',
  'next_cursor',
  'nextStartingAfter',
]
/** Kept when null: "nobody" and "no more pages" are answers. */
const KEEP_NULL = new Set(['assignee', 'nextStartingAfter'])
const MAX_DEPTH = 2
const MAX_TEXT = 1500
const TEXT_SUFFIX = '… (view: "detail" for more)'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isScalar = (value: unknown) =>
  ['string', 'number', 'boolean'].includes(typeof value)

/** Keep the summary keys of an object, recursing into objects and arrays of objects. */
function pick(value: unknown, depth: number): unknown {
  if (Array.isArray(value)) {
    if (depth > MAX_DEPTH) return undefined
    const items = value
      .map((item) => (isObject(item) ? pick(item, depth) : undefined))
      .filter((item) => item !== undefined)
    return items.length ? items : undefined
  }
  if (!isObject(value)) return undefined
  const kept: Json = {}
  for (const [key, child] of Object.entries(value)) {
    if (KEEP.has(key) && isScalar(child)) kept[key] = child
    else if (KEEP_NULL.has(key) && child === null) kept[key] = null
    else if (KEEP.has(key) && isObject(child)) {
      const inner = pick(child, depth + 1)
      if (inner !== undefined) kept[key] = inner
    } else if (depth < MAX_DEPTH && (isObject(child) || Array.isArray(child))) {
      const inner = pick(child, depth + 1)
      if (inner !== undefined) kept[key] = inner
    }
  }
  return Object.keys(kept).length ? kept : undefined
}

const labelOf = (value: unknown): string | undefined => {
  if (isScalar(value)) return String(value)
  if (isObject(value)) return labelOf(value.key ?? value.name)
  return undefined
}

const isRecord = (value: Json) =>
  [
    'id',
    'key',
    'identifier',
    'number',
    'title',
    'name',
    'entityKey',
    'entityId',
  ].some((key) => key in value)

/** Records (objects with an identity) in the order they appear. */
function records(value: unknown, found: Json[] = []): Json[] {
  if (Array.isArray(value)) value.forEach((item) => records(item, found))
  else if (isObject(value)) {
    if (isRecord(value)) found.push(value)
    else Object.values(value).forEach((child) => records(child, found))
  }
  return found
}

/** `{key|id} — {title|name} ({status|state})` (plus kind/reason when present, e.g. docs gaps) */
export function recordLine(record: Json): string {
  const head = labelOf(
    record.key ??
      record.identifier ??
      record.entityKey ??
      record.id ??
      record.entityId
  )
  const title = labelOf(
    record.title ??
      record.name ??
      record.entityName ??
      record.term ??
      record.statement ??
      record.text ??
      record.summary ??
      record.path
  )
  const kind = labelOf(record.kind)
  const status = labelOf(record.status ?? record.state ?? record.intent)
  const reason = labelOf(record.reason)
  // Member rows carry an assignee; show who and how urgent.
  const owner =
    'assignee' in record
      ? [
          labelOf(record.priority),
          record.assignee ? `@${labelOf(record.assignee)}` : 'unassigned',
        ]
          .filter(Boolean)
          .join(', ')
      : undefined
  const badge =
    record.entityKey !== undefined && kind
      ? [kind, status].filter(Boolean).join(', ')
      : status
  return [
    head,
    title && head && title !== head ? `— ${title}` : head ? undefined : title,
    badge && `(${badge})`,
    owner && `· ${owner}`,
    record.entityKey !== undefined && reason ? `— ${reason}` : undefined,
  ]
    .filter(Boolean)
    .join(' ')
}

/** Copy only the value at a dot path; arrays keep one entry per element. */
function projectPath(value: unknown, path: string[]): unknown {
  if (path.length === 0) return value
  if (Array.isArray(value)) return value.map((item) => projectPath(item, path))
  if (!isObject(value)) return undefined
  const [head, ...rest] = path
  if (!(head! in value)) return undefined
  const inner = projectPath(value[head!], rest)
  return inner === undefined ? undefined : { [head!]: inner }
}

function merge(a: unknown, b: unknown): unknown {
  if (Array.isArray(a) && Array.isArray(b))
    return a.map((item, index) => merge(item, b[index]))
  if (isObject(a) && isObject(b)) {
    const out: Json = { ...a }
    for (const [key, value] of Object.entries(b))
      out[key] = key in out ? merge(out[key], value) : value
    return out
  }
  return b === undefined ? a : b
}

const render = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? '')

/** The count, paging fields and empty lists of a result, so none reads as none. */
function listFacts(structured: Json): Json {
  return Object.fromEntries(
    Object.entries(structured).filter(
      ([key, value]) =>
        LIST_FACTS.includes(key) || (Array.isArray(value) && value.length === 0)
    )
  )
}

/**
 * Keep only the listed keys (dot paths) of a structured result. A field that
 * is not a key of the envelope itself (a list result such as `{ steps: [...] }`)
 * applies to each record in the envelope's arrays instead.
 */
export function selectFields(
  structured: Json,
  fields: readonly string[]
): Json {
  const own = fields.filter((field) => field.split('.')[0]! in structured)
  const inner = fields.filter((field) => !own.includes(field))
  let out: unknown = {}
  for (const field of own) {
    const found = projectPath(structured, field.split('.'))
    if (found !== undefined) out = merge(out, found)
  }
  if (inner.length) {
    for (const [key, value] of Object.entries(structured)) {
      if (key in (out as Json)) continue
      // A single wrapped record ({ run: {...} }) gets the same projection as a list item.
      if (isObject(value)) {
        const picked = selectFields(value, inner)
        if (Object.keys(picked).length) (out as Json)[key] = picked
        continue
      }
      if (!Array.isArray(value)) continue
      const items = value
        .map((item) => (isObject(item) ? selectFields(item, inner) : item))
        .filter((item) => !isObject(item) || Object.keys(item).length > 0)
      if (items.length) (out as Json)[key] = items
    }
  }
  return out as Json
}

export type Projection = {
  view?: 'summary' | 'detail'
  fields?: readonly string[]
  /** Items kept per array in `summary` and `fields` (the first `limit`). */
  limit?: number
  /** A list read: `fields` also keeps the count, paging fields and empty lists. */
  list?: boolean
}

function trimArrays(value: unknown, limit: number): unknown {
  if (Array.isArray(value))
    return value.slice(0, limit).map((v) => trimArrays(v, limit))
  if (isObject(value))
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, trimArrays(v, limit)])
    )
  return value
}

/**
 * The part of a result's content the wrapper chain appended after the tool's
 * own text (live-guidance and notice lines, troubleshooting cards). They
 * survive every projection and follow the projected text.
 */
export const appendedContent = (result: CallToolResult) =>
  (result.content ?? []).slice(1)

const mainText = (result: CallToolResult): string => {
  const first = (result.content ?? [])[0]
  return first && first.type === 'text' ? first.text : ''
}

/** Project a successful result; errors and `detail` pass through unchanged. */
export function projectResult(
  result: CallToolResult,
  projection: Projection
): CallToolResult {
  if (result.isError) return result
  const structured = isObject(result.structuredContent)
    ? result.structuredContent
    : undefined
  const view = projection.view ?? 'summary'
  const fields = projection.fields?.length ? projection.fields : undefined
  if (!fields && view === 'detail') return result

  let text: string
  let content: Json | undefined
  if (fields && structured) {
    content = {
      ...selectFields(
        projection.limit === undefined
          ? structured
          : (trimArrays(structured, projection.limit) as Json),
        fields
      ),
      ...(projection.list ? listFacts(structured) : {}),
    }
    text = Object.entries(content)
      .map(([key, value]) => `${key}: ${render(value)}`)
      .join('\n')
  } else if (structured) {
    const limited =
      projection.limit === undefined
        ? structured
        : (trimArrays(structured, projection.limit) as Json)
    content = (pick(limited, 0) as Json | undefined) ?? {}
    const lines = records(content).map(recordLine).filter(Boolean)
    text = lines.length
      ? lines.join('\n')
      : Object.entries(content)
          .map(([key, value]) => `${key}: ${render(value)}`)
          .join('\n')
  } else {
    const body = mainText(result)
    text =
      body.length > MAX_TEXT ? `${body.slice(0, MAX_TEXT)}${TEXT_SUFFIX}` : body
  }
  return {
    ...result,
    content: [{ type: 'text', text }, ...appendedContent(result)],
    ...(content ? { structuredContent: content } : {}),
  }
}

/** Put the §5.1 first line and a blank line before the body of a result. */
export function withFirstLine(
  result: CallToolResult,
  line: string
): CallToolResult {
  const [first, ...rest] = result.content ?? []
  const body = first && first.type === 'text' ? first.text : ''
  return {
    ...result,
    content: [
      { type: 'text', text: body ? `${line}\n\n${body}` : line },
      ...rest,
    ],
  }
}

/** How many records a result holds (one for a plain text result). */
export function recordCount(raw: unknown, projected: CallToolResult): number {
  const structured = projected.structuredContent ?? raw
  if (structured === undefined || structured === null)
    return mainText(projected) ? 1 : 0
  return records(structured).length
}

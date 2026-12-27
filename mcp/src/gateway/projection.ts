import type { CallToolResult } from '@modelcontextprotocol/server'

import { closestField } from '../lenient.js'
import { gatewayError } from './resolve.js'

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
  'updatedAt',
  'url',
  'count',
  'total',
  'totalCount',
  'hasMore',
  'has_more',
  'nextCursor',
  'sourceFolder',
])
const MAX_DEPTH = 2
/** Entries a summary shows of a list inside a record (D02). */
const FIRST_CHILDREN = 5
/** Records a detail read keeps of each list inside a record (D02). */
const DETAIL_CHILDREN = 50
const MAX_PLAIN_VALUES = 20
/** Longest summary of a list row, and longest text of a child or plain value. */
const MAX_ROW_TEXT = 160
const MAX_VALID_NAMES = 15
const MAX_TEXT = 1500
const TEXT_SUFFIX = '… (view: "detail" for more)'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isScalar = (value: unknown) =>
  ['string', 'number', 'boolean'].includes(typeof value)

/** How the summary view treats arrays of records, by the kind of read. */
type Lists =
  /** A read of one record: its lists are counted and not included (D02). */
  | { kind: 'children'; resource: string; envelope: Json; primary: Json }
  /** A list read: each record is one short row. */
  | { kind: 'rows'; resource: string }

const isRecordList = (value: unknown[]) =>
  value.some((item) => isObject(item) && isRecord(item))

const cut = (value: unknown, max = MAX_ROW_TEXT) =>
  typeof value === 'string' && value.length > max
    ? `${value.slice(0, max - 1)}…`
    : value

/**
 * The call that lists every child: the child resource, and which field of the
 * parent fills each filter. `issue list` matches `goal` and `parent` by id
 * only, so those rows send the id and not the key.
 */
const CHILD_CALLS: Readonly<
  Record<
    string,
    Record<string, readonly [string, Readonly<Record<string, string>>]>
  >
> = {
  goal: {
    issues: ['issue', { goal: 'id' }],
    members: ['issue', { goal: 'id' }],
  },
  issue: {
    children: ['issue', { parent: 'id' }],
    subIssues: ['issue', { parent: 'id' }],
    comments: ['issue_comment', { issue: 'id' }],
  },
  run: {
    steps: ['run_step', { run: 'id' }],
    tasks: ['run_task', { run: 'id' }],
  },
  plan: { phases: ['plan_phase', { project: 'projectId', plan: 'id' }] },
}

/** A total the answer names after its list, beside `total` and `totalCount`. */
const LIST_TOTALS: Readonly<Record<string, string>> = {
  comments: 'commentTotalCount',
  issues: 'memberIssueTotalCount',
}

function childCall(
  resource: string,
  list: string,
  parent: Json
): string | undefined {
  const row = CHILD_CALLS[resource]?.[list]
  if (!row) return undefined
  const [child, filters] = row
  const parts = Object.entries(filters).map(([name, field]) =>
    typeof parent[field] === 'string'
      ? `${name}: ${JSON.stringify(parent[field])}`
      : undefined
  )
  if (parts.includes(undefined)) return undefined
  return `projects_read ${child} list { ${parts.join(', ')} }`
}

type Listed = { count: number; first: Json[]; more?: string }

const isListed = (value: Json) =>
  typeof value.count === 'number' && Array.isArray(value.first)

function childEntry(item: Json): Json {
  const entry = {
    key: labelOf(item.key ?? item.identifier ?? item.number ?? item.id),
    title: cut(labelOf(item.title ?? item.name)),
    status: labelOf(item.status ?? item.state),
  }
  return Object.fromEntries(
    Object.entries(entry).filter(([, value]) => value !== undefined)
  )
}

function listedChildren(
  items: unknown[],
  name: string,
  owner: Json,
  lists: Extract<Lists, { kind: 'children' }>
): Listed {
  const named = LIST_TOTALS[name]
  const onlyList =
    Object.values(owner).filter((v) => Array.isArray(v) && isRecordList(v))
      .length === 1
  const total =
    (named ? (owner[named] ?? lists.envelope[named]) : undefined) ??
    (onlyList ? (owner.total ?? owner.totalCount) : undefined)
  const count =
    typeof total === 'number' ? Math.max(total, items.length) : items.length
  const more =
    count > FIRST_CHILDREN &&
    (owner === lists.envelope || owner === lists.primary)
      ? childCall(lists.resource, name, lists.primary)
      : undefined
  return {
    count,
    first: items.filter(isObject).slice(0, FIRST_CHILDREN).map(childEntry),
    ...(more ? { more } : {}),
  }
}

/** Resources whose key or identifier reads the record, so a row needs no id. */
const KEY_READS = new Set([
  'issue',
  'goal',
  'project',
  'software_entity',
  'setting',
  'lifecycle',
])

/** One record of a list read; a record without a name keeps today's summary. */
function listRow(record: Json, resource: string, depth: number): unknown {
  const nameField = ['key', 'identifier'].find((f) => isScalar(record[f]))
  const titleField = ['title', 'name'].find((f) => isScalar(record[f]))
  if ((!nameField && !titleField) || record.entityKey !== undefined)
    return pick(record, depth)
  const row: Json = {}
  if (!(nameField && KEY_READS.has(resource)) && isScalar(record.id))
    row.id = record.id
  if (nameField) row[nameField] = record[nameField]
  if (titleField) row[titleField] = record[titleField]
  // Under its own name; a state object gives only its label.
  const standing = record.status !== undefined ? 'status' : 'state'
  const label = labelOf(record[standing])
  if (label !== undefined) row[standing] = label
  for (const field of ['priority', 'url', 'updatedAt'])
    if (isScalar(record[field])) row[field] = record[field]
  if (typeof record.summary === 'string') row.summary = cut(record.summary)
  if (record.sourceFolder !== undefined) row.sourceFolder = record.sourceFolder
  return capRecord(row)
}

/** Keep the summary keys of an object, recursing into objects and arrays of objects. */
function pick(
  value: unknown,
  depth: number,
  lists?: Lists,
  name = '',
  owner: Json = {}
): unknown {
  if (Array.isArray(value)) {
    if (lists?.kind === 'children') {
      if (isRecordList(value)) return listedChildren(value, name, owner, lists)
      if (!value.length)
        return CHILD_CALLS[lists.resource]?.[name]
          ? { count: 0, first: [] }
          : undefined
      if (value.every((item) => isScalar(item)))
        return value.slice(0, MAX_PLAIN_VALUES).map((item) => cut(item))
    }
    if (depth > MAX_DEPTH) return undefined
    const rows = lists?.kind === 'rows' && isRecordList(value) ? lists : null
    const items = value
      .map((item) =>
        !isObject(item)
          ? undefined
          : rows
            ? listRow(item, rows.resource, depth)
            : pick(item, depth, lists)
      )
      .filter((item) => item !== undefined)
    return items.length ? items : undefined
  }
  if (!isObject(value)) return undefined
  const kept: Json = {}
  for (const [key, child] of Object.entries(value)) {
    // A Plan with no folder says so.
    if (key === 'sourceFolder' && child === null) kept[key] = null
    else if (KEEP.has(key) && isScalar(child)) kept[key] = child
    else if (KEEP.has(key) && isObject(child)) {
      const inner = pick(child, depth + 1, lists)
      if (inner !== undefined) kept[key] = inner
    } else if (
      (depth < MAX_DEPTH && (isObject(child) || Array.isArray(child))) ||
      (lists?.kind === 'children' && Array.isArray(child))
    ) {
      const inner = pick(child, depth + 1, lists, key, value)
      if (inner !== undefined) kept[key] = inner
    }
  }
  if (!Object.keys(kept).length) return undefined
  return isRecord(kept) ? capRecord(kept) : kept
}

/** One record in summary view stays within this many characters of JSON. */
export const MAX_SUMMARY_RECORD = 1500

/** Shortens the longest texts of a record until it fits the summary limit. */
function capRecord(record: Json): Json {
  let size = JSON.stringify(record).length
  while (size > MAX_SUMMARY_RECORD) {
    const longest = Object.entries(record)
      .filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
      )
      .sort((a, b) => b[1].length - a[1].length)[0]
    if (!longest || longest[1].length <= TEXT_SUFFIX.length + 20) break
    const keep = Math.max(
      20,
      longest[1].length - (size - MAX_SUMMARY_RECORD) - TEXT_SUFFIX.length
    )
    record[longest[0]] = `${longest[1].slice(0, keep)}${TEXT_SUFFIX}`
    size = JSON.stringify(record).length
  }
  return record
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
  else if (isObject(value) && !isListed(value)) {
    if (isRecord(value)) found.push(value)
    else
      Object.entries(value).forEach(([key, child]) => {
        if (key !== 'unknownFields') records(child, found)
      })
  }
  return found
}

/** The counted lists of a summary as text, so both forms of an answer agree. */
function listLines(value: unknown, name = ''): string[] {
  if (Array.isArray(value))
    return value.flatMap((item) => listLines(item, name))
  if (!isObject(value)) return []
  if (!isListed(value))
    return Object.entries(value).flatMap(([key, child]) =>
      listLines(child, key)
    )
  const { count, first, more } = value as Listed
  return [
    `${name}: ${count}`,
    ...first.map((entry) => `  ${recordLine(entry)}`),
    ...(more ? [`  More: ${more}`] : []),
  ]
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
  const badge =
    record.entityKey !== undefined && kind
      ? [kind, status].filter(Boolean).join(', ')
      : status
  return [
    head,
    title && head && title !== head ? `— ${title}` : head ? undefined : title,
    badge && `(${badge})`,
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
      // A single wrapped record ({ run: {...} }) gets the same projection as a list item.
      if (isObject(value)) {
        const picked = selectFields(value, inner)
        // Added to what a dot path such as `run.title` already took from it.
        if (Object.keys(picked).length)
          (out as Json)[key] = merge((out as Json)[key], picked)
        continue
      }
      if (!Array.isArray(value) || key in (out as Json)) continue
      const items = value
        .map((item) => (isObject(item) ? selectFields(item, inner) : item))
        .filter((item) => !isObject(item) || Object.keys(item).length > 0)
      if (items.length) (out as Json)[key] = items
    }
  }
  return out as Json
}

const hasPath = (value: unknown, path: string[]): boolean => {
  if (!path.length) return true
  if (Array.isArray(value)) return value.some((item) => hasPath(item, path))
  const [head, ...rest] = path
  return isObject(value) && head! in value && hasPath(value[head!], rest)
}

/** Looks where `selectFields` looks for a name that is not in the envelope. */
const hasDeep = (value: Json, path: string[]): boolean =>
  Object.values(value).some((child) =>
    (Array.isArray(child) ? child : [child]).some(
      (item) => isObject(item) && (hasPath(item, path) || hasDeep(item, path))
    )
  )

type UnknownField = { name: string; closest?: string }

/** The requested names that matched nothing, and the names the records have. */
function unknownFields(
  structured: Json,
  fields: readonly string[]
): { unknown: UnknownField[]; names: string[] } {
  const found = records(structured)
  // An answer without records, such as an empty list, has no names to check.
  if (!found.length) return { unknown: [], names: [] }
  const names = [
    ...new Set([
      ...found.flatMap((record) => Object.keys(record)),
      ...Object.keys(structured),
    ]),
  ]
  const unknown = fields
    .filter((field) => {
      const path = field.split('.')
      return path[0]! in structured
        ? !hasPath(structured, path)
        : !hasDeep(structured, path)
    })
    .map((name) => {
      const closest = closestField(name, names)
      return { name, ...(closest && closest !== name ? { closest } : {}) }
    })
  return { unknown, names }
}

export const UNKNOWN_FIELDS_LINE = 'Unknown fields: '

const unknownLine = (unknown: UnknownField[]) =>
  `${UNKNOWN_FIELDS_LINE}${unknown
    .map(({ name, closest }) =>
      closest ? `${name} (closest: ${closest})` : name
    )
    .join(', ')}`

export type Projection = {
  view?: 'summary' | 'detail'
  fields?: readonly string[]
  /** Items kept per array in `summary` and `fields` (the first `limit`). */
  limit?: number
  /** A read of one record of this resource: shorten the lists inside it. */
  record?: string
  /** A list read of this resource: return each record as a short row. */
  rows?: string
}

/** The record a one-record answer is about, when it has one. */
function primaryRecord(structured: Json, resource: string): Json | undefined {
  const named = structured[resource]
  if (isObject(named)) return named
  if (isRecord(structured)) return structured
  return Object.values(structured).find(
    (value): value is Json => isObject(value) && isRecord(value)
  )
}

/** A detail read keeps the first records of each list and says what was cut. */
function capChildren(result: CallToolResult, resource: string): CallToolResult {
  const structured = result.structuredContent
  if (!isObject(structured)) return result
  const primary = primaryRecord(structured, resource)
  if (!primary) return result
  const truncated: Record<string, number> = {}
  const more: Record<string, string> = {}
  const walk = (
    value: unknown,
    path: string,
    name: string,
    owner: unknown
  ): unknown => {
    if (Array.isArray(value)) {
      let items = value
      if (value.length > DETAIL_CHILDREN && isRecordList(value)) {
        truncated[path] = value.length
        const call =
          owner === structured || owner === primary
            ? childCall(resource, name, primary)
            : undefined
        if (call) more[path] = call
        items = value.slice(0, DETAIL_CHILDREN)
      }
      return items.map((item, i) => walk(item, `${path}.${i}`, name, value))
    }
    if (!isObject(value)) return value
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        walk(child, path ? `${path}.${key}` : key, key, value),
      ])
    )
  }
  const content = walk(structured, '', '', undefined) as Json
  if (!Object.keys(truncated).length) return result
  const lines = Object.entries(truncated).map(
    ([path, count]) =>
      `${path}: ${DETAIL_CHILDREN} of ${count} in the data.${more[path] ? ` More: ${more[path]}` : ''}`
  )
  const [first, ...rest] = result.content ?? []
  const body = first && first.type === 'text' ? first.text : ''
  return {
    ...result,
    content: [{ type: 'text', text: [body, ...lines].join('\n') }, ...rest],
    structuredContent: {
      ...content,
      truncated,
      ...(Object.keys(more).length ? { more } : {}),
    },
  }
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

/**
 * Project a successful result. Errors pass through unchanged, and so does
 * `detail`, apart from the long lists of a one-record read.
 */
export function projectResult(
  result: CallToolResult,
  projection: Projection
): CallToolResult {
  if (result.isError) return result
  const structured = isObject(result.structuredContent)
    ? result.structuredContent
    : undefined
  const view = projection.view ?? 'summary'
  const resource = projection.record ?? projection.rows
  const fields = projection.fields?.length
    ? projection.fields.map((field) =>
        field === 'key' && resource === 'issue' ? 'identifier' : field
      )
    : undefined
  if (!fields && view === 'detail')
    return projection.record ? capChildren(result, projection.record) : result

  let text: string
  let content: Json | undefined
  if (fields && structured) {
    const { unknown, names } = unknownFields(structured, fields)
    if (unknown.length === fields.length)
      return gatewayError(
        'validation/unknown-fields',
        `${unknownLine(unknown)}. Valid fields: ${names.slice(0, MAX_VALID_NAMES).join(', ')}.`
      )
    content = selectFields(
      projection.limit === undefined
        ? structured
        : (trimArrays(structured, projection.limit) as Json),
      fields
    )
    text = Object.entries(content)
      .map(([key, value]) => `${key}: ${render(value)}`)
      .join('\n')
    if (unknown.length) {
      content = { ...content, unknownFields: unknown }
      text = [text, unknownLine(unknown)].filter(Boolean).join('\n')
    }
  } else if (structured) {
    const primary = projection.record
      ? primaryRecord(structured, projection.record)
      : undefined
    const lists: Lists | undefined = primary
      ? {
          kind: 'children',
          resource: projection.record!,
          envelope: structured,
          primary,
        }
      : projection.rows
        ? { kind: 'rows', resource: projection.rows }
        : undefined
    // Children are counted before any limit, so a limit cannot lower a count.
    const limited =
      projection.limit === undefined || primary
        ? structured
        : (trimArrays(structured, projection.limit) as Json)
    content = (pick(limited, 0, lists) as Json | undefined) ?? {}
    // The cursor of a list inside the record stays beside it.
    if (primary && typeof structured.nextStartingAfter === 'string')
      content.nextStartingAfter = structured.nextStartingAfter
    const lines = records(content).map(recordLine).filter(Boolean)
    if (primary) lines.push(...listLines(content))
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

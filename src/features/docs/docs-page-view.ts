import {
  DOCS_TEMPLATES,
  type DocsPageDetail,
  type DocsSection,
  type DocsUnitKind,
} from '@876/projects/contracts'

import {
  codeExamplesFromFields,
  inferUnitKind,
  isCallableUnitKind,
  isObjectUnitKind,
  parseFieldsMarkdown,
  type DocsCodeExample,
  type DocsUnitMeta,
} from './docs-units.js'

/** One titled block of a page: the fields placed in it, then its prose. */
export type DocsViewBlock = {
  id: string
  title: string
  /** Non-empty stored fields whose template section is this block. */
  fields: Record<string, unknown>
  prose: DocsSection | null
}

export type DocsPageView = {
  kind: DocsUnitKind | null
  blocks: DocsViewBlock[]
  /** Sections the template does not name, in stored order. */
  extras: DocsSection[]
  examples: DocsPanelExample[]
  /**
   * What an endpoint page shows under its title instead of in a block: its
   * method and path line, and the auth and data scope sentences. Null for
   * other kinds.
   */
  lede: DocsEndpointLede | null
  /**
   * Stored prose that structured fields now say in rows: an endpoint's
   * request prose once it has structured `params`. It is kept, in How it's
   * built, never in the reading flow.
   */
  superseded: DocsSection[]
}

/** A code panel entry: an example plus the response statuses it documents. */
export type DocsPanelExample = DocsCodeExample & {
  /** Documented response status codes, shown when there is no example. */
  statuses?: string[]
}

export type DocsEndpointOperation = {
  method: string
  path: string
  /** The menu's anchor for one of several operations on a page (Phase 3). */
  anchor: string
}

export type DocsEndpointLede = {
  operations: DocsEndpointOperation[]
  auth: string | null
  dataScope: string | null
}

export type DocsTocEntry = { id: string; title: string }

const PLACEHOLDER_WORDS = 12

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** `''`, `[]`, `{}`, `null` and `undefined` carry nothing to show. */
export function isEmptyDocsValue(value: unknown): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  if (isRecord(value)) return Object.keys(value).length === 0
  return false
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  if (Array.isArray(value)) return value.map(textOf).join(' ')
  if (isRecord(value)) return Object.values(value).map(textOf).join(' ')
  return ''
}

/** Prose that says nothing: blank, `{}`, or a short pointer such as "See fields." */
export function isPlaceholderProse(markdown: string | null): boolean {
  const text = (markdown ?? '').trim()
  if (text === '' || text === '{}') return true
  return text.startsWith('See ') && text.split(/\s+/).length < PLACEHOLDER_WORDS
}

function sectionHasContent(section: DocsSection): boolean {
  return !!section.generated || !isPlaceholderProse(section.bodyMarkdown)
}

function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z]/g, '')
}

function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Stored fields of a page, with the legacy endpoint `scopes` shown as permissions. */
export function docsStoredFields(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): { fields: Record<string, unknown>; kind: DocsUnitKind | null } {
  const section = detail.sections.find((entry) => entry.key === 'fields')
  const parsed = section?.bodyMarkdown
    ? parseFieldsMarkdown(section.bodyMarkdown)
    : null
  const fields = parsed?.ok ? { ...parsed.fields } : {}
  const kind = unit?.kind ?? (parsed?.ok ? inferUnitKind(fields) : null)
  if (kind === 'endpoint' && 'scopes' in fields) {
    if (!('permissions' in fields)) fields.permissions = fields.scopes
    delete fields.scopes
  }
  return { fields, kind }
}

const CALLABLE_RIGHT_COLUMN_FIELDS = new Set([
  'method',
  'path',
  'signature',
  'usage',
  'example',
  'examples',
  'response',
  'responseExample',
])

/** Endpoint fields shown under the title (the lede), never in a block. */
const ENDPOINT_LEDE_FIELDS = new Set([
  'method',
  'path',
  'operations',
  'auth',
  'dataScope',
])

/** Template sections whose prose structured endpoint `params` replace. */
const ENDPOINT_PARAMETER_SECTIONS = new Set(['request', 'parameters'])

const OBJECT_RIGHT_COLUMN_FIELDS = new Set([
  'example',
  'examples',
  'objectExample',
])

/**
 * The page as a reader sees it: one block per template section in template
 * order (fields first, then prose), minus placeholders, repeats and empty
 * blocks; then the sections the template does not name. An archived page has
 * no view.
 */
export function buildDocsPageView(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsPageView {
  if (
    detail.page.lifecycle === 'archived' ||
    detail.page.archivedAt != null ||
    detail.page.visibility !== 'internal'
  )
    return {
      kind: null,
      blocks: [],
      extras: [],
      examples: [],
      lede: null,
      superseded: [],
    }
  const { fields, kind } = docsStoredFields(detail, unit)
  const examples: DocsPanelExample[] =
    kind === 'endpoint'
      ? docsEndpointExamples(fields, codeExamplesFromFields(kind, fields))
      : codeExamplesFromFields(kind, fields)
  const rightFields =
    examples.length > 0 && isCallableUnitKind(kind)
      ? CALLABLE_RIGHT_COLUMN_FIELDS
      : examples.length > 0 && isObjectUnitKind(kind)
        ? OBJECT_RIGHT_COLUMN_FIELDS
        : null
  const lede = kind === 'endpoint' ? docsEndpointLede(fields) : null
  const structuredParams =
    kind === 'endpoint' && docsParameterGroups(fields).groups.length > 0
  const prose = detail.sections.filter((section) => section.key !== 'fields')
  const used = new Set<string>()
  const superseded: DocsSection[] = []
  const blocks: DocsViewBlock[] = []
  if (kind) {
    const template = DOCS_TEMPLATES[kind]
    const templateSections =
      kind === 'sdk-resource' && !isEmptyDocsValue(fields.relations)
        ? ['Overview', 'The object', 'Relations', 'Methods']
        : kind === 'data-model' && !isEmptyDocsValue(fields.methods)
          ? ['Fields', 'Relations', 'Methods', 'Indexes', 'Constraints']
          : template.sections
    const hasPurpose = template.fields.some((field) => field.name === 'purpose')
    const sections = [
      ...(hasPurpose ? ['In plain words'] : []),
      ...templateSections.filter(
        (title) => !hasPurpose || title !== 'In plain words'
      ),
    ].flatMap((title) =>
      kind === 'feature' && title === 'Rules'
        ? ['The rules it follows', 'What it is built on']
        : [title]
    )
    for (const title of sections) {
      const blockFields: Record<string, unknown> = {}
      if (
        kind === 'data-model' &&
        title === 'Fields' &&
        !isEmptyDocsValue(fields.description)
      ) {
        blockFields.description = fields.description
      }
      for (const field of template.fields) {
        if (rightFields?.has(field.name)) continue
        if (kind === 'endpoint' && ENDPOINT_LEDE_FIELDS.has(field.name))
          continue
        const section =
          hasPurpose && field.name === 'purpose'
            ? 'In plain words'
            : kind === 'feature' && field.name === 'dependsOn'
              ? 'What it is built on'
              : kind === 'feature' && field.section === 'Rules'
                ? 'The rules it follows'
                : field.section
        if (section === title && !isEmptyDocsValue(fields[field.name]))
          blockFields[field.name] = fields[field.name]
      }
      if (
        kind === 'sdk-resource' &&
        title === 'Relations' &&
        !isEmptyDocsValue(fields.relations)
      ) {
        blockFields.relations = fields.relations
      }
      if (
        kind === 'data-model' &&
        title === 'Methods' &&
        !isEmptyDocsValue(fields.methods)
      ) {
        blockFields.methods = fields.methods
      }
      const match = prose.find(
        (section) =>
          !used.has(section.id) &&
          (titleKey(section.title) === titleKey(title) ||
            (kind === 'feature' &&
              title === 'The rules it follows' &&
              section.title === 'Rules'))
      )
      if (match) used.add(match.id)
      if (
        match &&
        structuredParams &&
        !match.generated &&
        ENDPOINT_PARAMETER_SECTIONS.has(titleKey(title)) &&
        sectionHasContent(match)
      ) {
        // Rows now say what this prose said; keep the prose in How it's built.
        superseded.push(match)
        if (Object.keys(blockFields).length === 0) continue
        blocks.push({
          id: slug(title),
          title,
          fields: blockFields,
          prose: null,
        })
        continue
      }
      const fieldText = Object.values(blockFields).map((value) =>
        normalizeText(textOf(value))
      )
      const text = normalizeText(match?.bodyMarkdown ?? '')
      const keepProse =
        !!match &&
        sectionHasContent(match) &&
        (!!match.generated ||
          !fieldText.some((entry) => entry === text || entry.includes(text)))
      if (Object.keys(blockFields).length === 0 && !keepProse) continue
      blocks.push({
        id: match && keepProse ? match.key : slug(title),
        title,
        fields: blockFields,
        prose: keepProse ? match! : null,
      })
    }
  }
  const extras = prose.filter(
    (section) => !used.has(section.id) && sectionHasContent(section)
  )
  return {
    kind,
    blocks,
    extras,
    examples,
    lede,
    superseded,
  }
}

export function docsPageTocEntries(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsTocEntry[] {
  const view = buildDocsPageView(detail, unit)
  return [
    ...view.blocks.map((block) => ({ id: block.id, title: block.title })),
    ...view.extras.map((section) => ({
      id: section.key,
      title: section.title,
    })),
  ]
}

/**
 * A page is hidden from readers when it is a stub, has no published revision,
 * is archived, or the reader view of it is empty. The summary and an
 * endpoint's lede (its operations, which carry the menu's `op-…` anchors, and
 * its auth and data scope sentences) are content: a page whose content is its
 * operations is shown.
 */
export function isDocsPageHidden(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): boolean {
  if (
    unit?.status === 'stub' ||
    detail.page.lifecycle === 'archived' ||
    detail.page.archivedAt != null ||
    detail.page.visibility !== 'internal'
  )
    return true
  if (!detail.page.publishedRevisionId) return true
  const view = buildDocsPageView(detail, unit)
  const { lede } = view
  return !(
    view.blocks.length > 0 ||
    view.extras.length > 0 ||
    view.examples.length > 0 ||
    !!lede?.operations.length ||
    !!lede?.auth ||
    !!lede?.dataScope ||
    !!detail.page.summary?.trim()
  )
}

// ---------------------------------------------------------------------------
// Reference article (D10 `endpoint` and `data-model`) and code panel (D08)

/** One row of a parameter or attribute list, already flattened by depth. */
export type DocsParameterRow = {
  name: string
  type: string | null
  required: boolean
  defaultValue: string | null
  description: string
  /** Allowed values, each with its meaning when one is stored. */
  values: { value: string; meaning: string | null }[]
  nullable: boolean
  expandable: boolean
  /** 0 for a top-level row; children sit under their parent, one deeper. */
  depth: number
  /** Secondary/less-common attributes folded behind "More attributes/parameters". */
  secondary?: boolean
  /** Masks default value and shows a Secret badge (DW-02). */
  secret?: boolean
  /** Marks personal/sensitive fields with a PII badge. */
  pii?: boolean
  /** Marks deprecated fields. */
  deprecated?: boolean
  /** Optional formatted constraint text (e.g. unique/range constraints). */
  constraints?: string | null
}

export const DOCS_PARAMETER_LOCATIONS = [
  'path',
  'query',
  'header',
  'body',
  'other',
] as const
export type DocsParameterLocation = (typeof DOCS_PARAMETER_LOCATIONS)[number]

export type DocsParameterGroup = {
  location: DocsParameterLocation
  /** "Path", "Query", "Header", "Body"; null when no row says where it goes. */
  title: string | null
  rows: DocsParameterRow[]
}

const LOCATION_TITLES: Record<DocsParameterLocation, string> = {
  path: 'Path',
  query: 'Query',
  header: 'Header',
  body: 'Body',
  other: 'Other',
}

const MAX_ROWS = 200
const MAX_DEPTH = 8

function textValue(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') return value.trim() === '' ? null : value
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  return JSON.stringify(value)
}

function allowedValues(row: Record<string, unknown>) {
  const raw = row.enum ?? row.values ?? row.allowedValues ?? row.options
  if (Array.isArray(raw))
    return raw.flatMap((entry) => {
      if (isRecord(entry)) {
        const value = textValue(entry.value ?? entry.name ?? entry.key)
        if (value === null) return []
        return [
          {
            value,
            meaning: textValue(
              entry.meaning ?? entry.description ?? entry.label
            ),
          },
        ]
      }
      const value = textValue(entry)
      return value === null ? [] : [{ value, meaning: null }]
    })
  if (isRecord(raw))
    return Object.entries(raw).map(([value, meaning]) => ({
      value,
      meaning: textValue(meaning),
    }))
  return []
}

function schemaTypeText(schema: Record<string, unknown>): string | null {
  if (typeof schema.type === 'string') {
    if (schema.type === 'array' && isRecord(schema.items)) {
      const inner = schemaTypeText(schema.items)
      return inner ? `array of ${inner}` : 'array'
    }
    return schema.type
  }
  if (Array.isArray(schema.type))
    return schema.type.filter((entry) => typeof entry === 'string').join(' | ')
  if (typeof schema.$ref === 'string') return schema.$ref.split('/').pop()!
  if (isRecord(schema.properties)) return 'object'
  return null
}

/** Child rows stored on a row: `children`, `properties` or nested `fields`. */
function childSource(row: Record<string, unknown>): unknown {
  if (Array.isArray(row.children) || isRecord(row.children)) return row.children
  if (isRecord(row.properties)) return row
  if (Array.isArray(row.properties)) return row.properties
  if (Array.isArray(row.fields)) return row.fields
  if (isRecord(row.items) && isRecord(row.items.properties)) return row.items
  return undefined
}

function pushRows(
  source: unknown,
  depth: number,
  out: DocsParameterRow[],
  requiredNames: readonly string[] = []
): void {
  if (depth > MAX_DEPTH) return
  // A JSON schema object: its properties are the rows.
  if (isRecord(source) && isRecord(source.properties)) {
    const required = Array.isArray(source.required)
      ? source.required.filter(
          (name): name is string => typeof name === 'string'
        )
      : []
    pushRows(
      Object.entries(source.properties).map(([name, schema]) => ({
        ...(isRecord(schema) ? schema : { type: textValue(schema) }),
        name,
      })),
      depth,
      out,
      required
    )
    return
  }
  // A record of name → type text or name → { type, description }.
  if (isRecord(source)) {
    pushRows(
      Object.entries(source).map(([name, entry]) =>
        isRecord(entry) ? { ...entry, name } : { name, type: textValue(entry) }
      ),
      depth,
      out
    )
    return
  }
  if (!Array.isArray(source)) return
  for (const entry of source) {
    if (out.length >= MAX_ROWS) return
    if (!isRecord(entry)) continue
    const name = textValue(entry.name ?? entry.key ?? entry.field ?? entry.long)
    if (name === null) continue
    const dotted = name.includes('.') ? name.split('.').length - 1 : 0
    out.push({
      name,
      type: textValue(entry.type) ?? schemaTypeText(entry),
      required:
        entry.required === true ||
        entry.required === 'required' ||
        requiredNames.includes(name),
      defaultValue: textValue(entry.default),
      description: textValue(entry.description ?? entry.meaning) ?? '',
      values: allowedValues(entry),
      nullable: entry.nullable === true,
      expandable: entry.expandable === true,
      depth: depth + dotted,
    })
    const children = childSource(entry)
    if (children !== undefined) pushRows(children, depth + dotted + 1, out)
  }
}

/**
 * Rows for a list of parameters or attributes: an array of rows, a JSON
 * schema with `properties`, or a record of name to type or row. Children
 * (`children`, `properties`, dotted names) follow their parent, one deeper.
 */
export function docsParameterRows(source: unknown): DocsParameterRow[] {
  const out: DocsParameterRow[] = []
  pushRows(source, 0, out)
  return out
}

function locationOf(value: unknown): DocsParameterLocation {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (text === 'path' || text === 'query' || text === 'header') return text
  if (text === 'body' || text === 'formdata' || text === 'form') return 'body'
  return 'other'
}

/**
 * An endpoint's parameters grouped Path, Query, Header, Body (D10), from
 * structured `params` and `requestBody`. `bodyText` is a `requestBody` stored
 * as prose, shown as written. No groups means no structured parameters.
 */
export function docsParameterGroups(fields: Record<string, unknown>): {
  groups: DocsParameterGroup[]
  bodyText: string | null
} {
  const byLocation = new Map<DocsParameterLocation, DocsParameterRow[]>()
  let located = false
  const params = Array.isArray(fields.params) ? fields.params : []
  for (const param of params) {
    if (!isRecord(param)) continue
    const location = locationOf(param.in)
    if (location !== 'other') located = true
    const rows = byLocation.get(location) ?? []
    rows.push(...docsParameterRows([param]))
    byLocation.set(location, rows)
  }
  let bodyText: string | null = null
  const body = fields.requestBody
  if (typeof body === 'string') bodyText = textValue(body)
  else if (!isEmptyDocsValue(body)) {
    const schema =
      isRecord(body) && isRecord(body.schema) ? body.schema : (body as unknown)
    const rows = docsParameterRows(schema)
    if (rows.length > 0) {
      located = true
      byLocation.set('body', [...(byLocation.get('body') ?? []), ...rows])
    }
  }
  const groups = DOCS_PARAMETER_LOCATIONS.flatMap(
    (location): DocsParameterGroup[] => {
      const rows = byLocation.get(location)
      if (!rows?.length) return []
      return [
        {
          location,
          title: located ? LOCATION_TITLES[location] : null,
          rows,
        },
      ]
    }
  )
  return { groups, bodyText }
}

export type DocsResponseRow = {
  status: string
  description: string
  rows: DocsParameterRow[]
}

const STATUS = /^(?:[1-5]\d\d|[1-5]XX|default)$/i

/** An endpoint's documented responses (Returns), in stored order. */
export function docsResponseRows(value: unknown): DocsResponseRow[] {
  const entries: [string, unknown][] = Array.isArray(value)
    ? value.flatMap((entry): [string, unknown][] =>
        isRecord(entry) && textValue(entry.status ?? entry.code) !== null
          ? [[textValue(entry.status ?? entry.code)!, entry]]
          : []
      )
    : isRecord(value)
      ? Object.entries(value)
      : []
  return entries.map(([status, entry]) => {
    if (!isRecord(entry))
      return { status, description: textValue(entry) ?? '', rows: [] }
    const schema = isRecord(entry.schema)
      ? entry.schema
      : isRecord(entry.properties)
        ? entry
        : (entry.fields ?? entry.attributes)
    return {
      status,
      description: textValue(entry.description ?? entry.meaning) ?? '',
      rows: schema === undefined ? [] : docsParameterRows(schema),
    }
  })
}

/** The response status codes an endpoint documents. */
export function docsResponseStatuses(value: unknown): string[] {
  return docsResponseRows(value)
    .map((row) => row.status)
    .filter((status) => STATUS.test(status))
}

export type DocsErrorRow = { code: string | null; when: string }

/**
 * An endpoint's errors: code and when it happens. A stored sentence is kept
 * as written (`code` null); it is never split into invented columns.
 */
export function docsErrorRows(value: unknown): DocsErrorRow[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry): DocsErrorRow[] => {
    if (isRecord(entry)) {
      const code = textValue(entry.code ?? entry.status ?? entry.name)
      const when =
        textValue(
          entry.when ??
            entry.condition ??
            entry.description ??
            entry.meaning ??
            entry.cause
        ) ?? ''
      return code === null && when === '' ? [] : [{ code, when }]
    }
    const text = textValue(entry)
    return text === null ? [] : [{ code: null, when: text }]
  })
}

function list(value: unknown): string[] {
  if (Array.isArray(value))
    return value.filter(
      (entry): entry is string => typeof entry === 'string' && !!entry.trim()
    )
  if (typeof value === 'string')
    return value
      .split(/[\n,]+/)
      .map((entry) => entry.trim())
      .filter(Boolean)
  return []
}

/** The menu's anchor for an operation (same rule as the API's catalog labels). */
export function docsOperationAnchor(method: string, path: string): string {
  const slugged = path
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `op-${method.toLowerCase()}-${slugged || 'root'}`
}

/**
 * The method and path pairs an endpoint page documents: `operations`, else
 * `method` and `path` (several when both list the same number of entries).
 * Mirrors `endpointOperations` in the API's catalog labels.
 */
export function docsEndpointOperations(
  fields: Record<string, unknown>
): DocsEndpointOperation[] {
  const withAnchor = (method: string, path: string) => ({
    method,
    path,
    anchor: docsOperationAnchor(method, path),
  })
  if (Array.isArray(fields.operations)) {
    const pairs = fields.operations.flatMap((entry) =>
      isRecord(entry) &&
      typeof entry.method === 'string' &&
      typeof entry.path === 'string'
        ? [withAnchor(entry.method.trim().toUpperCase(), entry.path.trim())]
        : []
    )
    if (pairs.length) return pairs
  }
  const methods = list(fields.method).map((method) => method.toUpperCase())
  const paths = list(fields.path)
  if (methods.length === 0 || paths.length === 0) return []
  if (paths.length === methods.length)
    return paths.map((path, index) => withAnchor(methods[index]!, path))
  if (methods.length === 1)
    return paths.map((path) => withAnchor(methods[0]!, path))
  return []
}

export function docsEndpointLede(
  fields: Record<string, unknown>
): DocsEndpointLede {
  return {
    operations: docsEndpointOperations(fields),
    auth: typeof fields.auth === 'string' ? textValue(fields.auth) : null,
    dataScope:
      typeof fields.dataScope === 'string' ? textValue(fields.dataScope) : null,
  }
}

const LOCAL_HOST = /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?\b/i
const LOCAL_LABEL = /\blocal development\b/i

/** Whether text points at a developer's own machine. */
export function isLocalDevelopmentUrl(text: string): boolean {
  return LOCAL_HOST.test(text)
}

/** An example is shown only when it is not local, or is labelled so (D08). */
function isShownExample(example: DocsCodeExample): boolean {
  return !isLocalDevelopmentUrl(example.code) || LOCAL_LABEL.test(example.title)
}

/**
 * A curl request built from the contract: method, path, required query and
 * header parameters as `<name>` placeholders, and the stored body example.
 * With no base URL it uses the path alone (D08: never an invented host).
 */
export function docsContractCurl(input: {
  method: string
  path: string
  baseUrl?: string | null
  query?: readonly string[]
  headers?: readonly string[]
  body?: unknown
}): string {
  const base = (input.baseUrl ?? '').trim().replace(/\/+$/, '')
  const path = input.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}')
  const query = (input.query ?? []).map((name) => `${name}=<${name}>`)
  const url = `${base}${path}${query.length ? `?${query.join('&')}` : ''}`
  const lines = [`curl -X ${input.method.toUpperCase()} '${url}'`]
  for (const header of input.headers ?? [])
    lines.push(`  -H '${header}: <${header}>'`)
  if (input.body !== undefined && input.body !== null) {
    const text =
      typeof input.body === 'string'
        ? input.body
        : JSON.stringify(input.body, null, 2)
    lines.push(`  -H 'Content-Type: application/json'`)
    lines.push(`  -d '${text}'`)
  }
  return lines.join(' \\\n')
}

/**
 * The code panel for an authored endpoint page (D08): stored examples that
 * are real (a `localhost` example shows only when titled Local development);
 * otherwise a curl request built from the contract when the page documents
 * one operation; each entry carries the documented response statuses.
 */
export function docsEndpointExamples(
  fields: Record<string, unknown>,
  stored: readonly DocsCodeExample[],
  baseUrl: string | null = null
): DocsPanelExample[] {
  const statuses = docsResponseStatuses(fields.responses)
  const withStatuses = (example: DocsCodeExample): DocsPanelExample =>
    statuses.length ? { ...example, statuses } : example
  const shown = stored.filter(
    (example) => example.code.trim() !== '' && isShownExample(example)
  )
  const operations = docsEndpointOperations(fields)
  const single = operations.length === 1 ? operations[0]! : null
  const header = single ? { method: single.method, path: single.path } : {}
  const response = stored.find(
    (example) => example.response && !isLocalDevelopmentUrl(example.response)
  )?.response
  if (shown.some((example) => example.language.toLowerCase() === 'curl'))
    return shown.map((example) => withStatuses({ ...header, ...example }))
  if (!single) return shown.map(withStatuses)
  const params = Array.isArray(fields.params)
    ? fields.params.filter(isRecord)
    : []
  const required = (location: string) =>
    params
      .filter(
        (param) =>
          locationOf(param.in) === location &&
          (param.required === true || param.required === 'required') &&
          typeof param.name === 'string'
      )
      .map((param) => String(param.name))
  const body = isRecord(fields.requestBody)
    ? fields.requestBody.example
    : undefined
  const curl: DocsPanelExample = withStatuses({
    language: 'curl',
    title: 'Request',
    code: docsContractCurl({
      method: single.method,
      path: single.path,
      baseUrl,
      query: required('query'),
      headers: required('header'),
      body,
    }),
    ...header,
    ...(response ? { response } : {}),
  })
  return [
    curl,
    ...shown.map((example) => withStatuses({ ...header, ...example })),
  ]
}

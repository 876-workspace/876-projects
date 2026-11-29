import {
  cliSnapshotSchema,
  configSnapshotSchema,
  dataSchemaSnapshotSchema,
  errorCatalogSnapshotSchema,
  jobRegistrySnapshotSchema,
  mcpRegistrySnapshotSchema,
  openApiSnapshotSchema,
  schemaSnapshotSchema,
  storybookSnapshotSchema,
  typeDocSnapshotSchema,
  typedocSnapshotSchema,
  type CliSnapshot,
  type ConfigSnapshot,
  type DataSchemaSnapshot,
  type DocGeneratorName,
  type ErrorCatalogSnapshot,
  type JobRegistrySnapshot,
  type McpOperationSnapshot,
  type McpRegistrySnapshot,
  type OpenApiOperationSnapshot,
  type OpenApiSnapshot,
  type SchemaSnapshot,
  type StorybookSnapshot,
  type TypeDocSnapshot,
  type TypedocSnapshot,
} from '@876/projects/contracts'

import { apiOperationLabel, mcpToolLabel } from './docs.catalog-labels.js'

/**
 * §3.1 / §3.3 #9 / §3.4 #15 structured reference projections and allowlisted
 * Markdoc emitters for every docs generator family.
 *
 * Pure, deterministic functions: snapshots are sorted canonically and never
 * fabricate URLs or hosts. Generated Markdoc uses only tags in
 * `MARKDOC_TAG_REGISTRY` so it validates cleanly and exports deterministically
 * via the Markdoc AST Markdown exporter.
 */

export type FormulaAttributeLocation =
  | 'path'
  | 'query'
  | 'header'
  | 'body'
  | 'arg'
  | 'flag'
  | 'env'
  | 'prop'

export type FormulaEnumValue = {
  value: string
  default?: boolean
  meaning?: string
}

export type FormulaAttribute = {
  name: string
  type: string
  required: boolean
  nullable: boolean
  expandable?: boolean
  in?: FormulaAttributeLocation
  default?: string | number | boolean
  secondary?: boolean
  secret?: boolean
  pii?: boolean
  deprecated?: boolean
  description: string
  enumValues: FormulaEnumValue[]
  children: FormulaAttribute[]
}

export type FormulaCodeSnippet = {
  language: string
  title: string
  kind: 'request' | 'response' | 'snippet'
  panel: 'aside' | 'inline'
  variant?: 'default' | 'local-development' | 'legacy'
  code: string
}

export type FormulaSourceRef = {
  path: string
  symbol?: string
  line?: number
  role: 'owner' | 'enforcer' | 'caller' | 'test'
}

export type OpenApiResourceObjectFormula = {
  name: string
  title: string
  description: string
  attributes: FormulaAttribute[]
  sampleJson: Record<string, unknown> | null
}

export type OpenApiOperationFormula = {
  operationId: string
  title: string
  method: string
  path: string
  summary: string
  auth: string
  dataScope: string | null
  deprecated: boolean
  scopes: string[]
  parameters: FormulaAttribute[]
  returns: Array<{
    status: string
    description: string
    attributes: FormulaAttribute[]
    errorCodes: string[]
    example?: string
  }>
  errors: Array<{
    code: string
    status?: number
    retryable: boolean
    trigger: string
  }>
  sideEffects: string[]
  codePanel: FormulaCodeSnippet[]
}

export type OpenApiFormulaOutput = {
  generator: 'openapi'
  title: string
  description: string | null
  servers: Array<{ url: string; local: boolean }>
  resourceObjects: OpenApiResourceObjectFormula[]
  operations: OpenApiOperationFormula[]
  bodyMarkdown: string
}

export type TypeDocSymbolFormula = {
  name: string
  kind: string
  signature: string
  package: string | null
  since: string | null
  async: boolean
  deprecated: boolean
  summary: string
  parameters: FormulaAttribute[]
  returns: {
    type: string
    description: string
    attributes: FormulaAttribute[]
  } | null
  errors: Array<{ code: string; when: string }>
  source: FormulaSourceRef | null
  codePanel: FormulaCodeSnippet[]
}

export type TypeDocFormulaOutput = {
  generator: 'typedoc'
  package: string | null
  symbols: TypeDocSymbolFormula[]
  bodyMarkdown: string
}

export type TypeDocCollectorFormulaOutput = {
  generator: 'typedoc'
  package: { name: string; version: string | null }
  resources: Array<{
    name: string
    title: string
    importPath: string
    attributes: FormulaAttribute[]
    methods: string[]
    sampleJson: Record<string, unknown> | null
  }>
  methods: TypeDocSymbolFormula[]
}

export type SchemaEntityFormula = {
  name: string
  title: string
  entityKey: string
  table: string | null
  owner: string | null
  description: string
  attributes: FormulaAttribute[]
  relations: Array<{
    field: string
    target: string
    onDelete: string | null
  }>
  indexes: string[]
  constraints: string[]
  dataHandling: string | null
  source: FormulaSourceRef | null
  codePanel: FormulaCodeSnippet[]
}

export type SchemaFormulaOutput = {
  generator: 'schema'
  models: SchemaEntityFormula[]
  bodyMarkdown: string
}

export type ErrorCatalogItemFormula = {
  code: string
  domain: string
  status: number | null
  retryable: boolean
  state: 'active' | 'deprecated' | 'renamed' | 'removed'
  renamedTo: string | null
  message: string
  meaning: string
  trigger: string
  recovery: string
  notes: string
  thrownBy: FormulaSourceRef[]
}

export type ErrorCatalogFormulaOutput = {
  generator: 'error-catalog'
  total: number
  documented: number
  domains: string[]
  errors: ErrorCatalogItemFormula[]
  bodyMarkdown: string
}

export type McpToolItemFormula = {
  name: string
  title: string
  description: string
  input: FormulaAttribute[]
  output: FormulaAttribute[]
  sequencing: string | null
  sideEffects: string[]
  codePanel: FormulaCodeSnippet[]
}

export type McpOperationItemFormula = {
  id: string
  resource: string
  action: string
  route: string
  effect: string
  cli: string | null
  summary: string
  input: FormulaAttribute[]
  codePanel: FormulaCodeSnippet[]
}

export type McpToolFormulaOutput = {
  generator: 'mcp-tool-registry'
  tools: McpToolItemFormula[]
  operations: McpOperationItemFormula[]
  bodyMarkdown: string
}

export type CliCommandFormula = {
  bin: string | null
  name: string
  usage: string
  description: string
  arguments: FormulaAttribute[]
  flags: FormulaAttribute[]
  env: FormulaAttribute[]
  exitCodes: Array<{ code: number; meaning: string }>
  codePanel: FormulaCodeSnippet[]
}

export type CliFormulaOutput = {
  generator: 'cli'
  bin: string | null
  commands: CliCommandFormula[]
  bodyMarkdown: string
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const MAX_SCHEMA_DEPTH = 8
const MAX_SCHEMA_ATTRIBUTES = 200
const LOCAL_HOST_RE =
  /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?\b/i
const STANDARD_HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function asTrimmedString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null
}

function isWorkspaceRelativePath(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) return false
  if (/^[A-Za-z]:/.test(trimmed)) return false
  if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(trimmed)) return false
  return true
}

function parseSourceRef(
  raw: string | null | undefined,
  role: FormulaSourceRef['role'] = 'owner'
): FormulaSourceRef | null {
  const text = asTrimmedString(raw)
  if (!text) return null
  const [rawPath, rest] = text.split('#')
  const path = rawPath?.trim() ?? ''
  if (!isWorkspaceRelativePath(path)) return null
  let symbol: string | undefined
  let line: number | undefined
  if (rest) {
    const colon = rest.lastIndexOf(':')
    if (colon > 0 && /^\d+$/.test(rest.slice(colon + 1))) {
      symbol = rest.slice(0, colon).trim() || undefined
      const parsedLine = Number(rest.slice(colon + 1))
      if (Number.isInteger(parsedLine) && parsedLine > 0) line = parsedLine
    } else if (/^\d+$/.test(rest.trim())) {
      const parsedLine = Number(rest.trim())
      if (Number.isInteger(parsedLine) && parsedLine > 0) line = parsedLine
    } else {
      symbol = rest.trim() || undefined
    }
  }
  return { path, ...(symbol ? { symbol } : {}), ...(line ? { line } : {}), role }
}

function resolveRef(
  input: unknown,
  document: unknown,
  depth = 0
): Record<string, unknown> | null {
  const rec = isRecord(input) ? input : null
  if (
    !rec ||
    typeof rec.$ref !== 'string' ||
    !rec.$ref.startsWith('#/') ||
    depth >= MAX_SCHEMA_DEPTH
  )
    return rec
  let resolved: unknown = document
  for (const segment of rec.$ref.slice(2).split('/')) {
    const key = segment.replace(/~1/g, '/').replace(/~0/g, '~')
    resolved = isRecord(resolved) ? resolved[key] : undefined
  }
  const target = resolveRef(resolved, document, depth + 1)
  return target ? { ...target, ...rec, $ref: undefined } : rec
}

function describeSchemaType(
  schema: Record<string, unknown>,
  depth = 0
): string {
  if (depth > MAX_SCHEMA_DEPTH) return 'unknown'
  if (typeof schema.$ref === 'string') return schema.$ref.split('/').at(-1)!
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return 'enum'
  if (schema.const !== undefined) return JSON.stringify(schema.const)
  if (Array.isArray(schema.type)) {
    const parts = schema.type.filter((item): item is string => typeof item === 'string')
    if (parts.length > 0) return parts.join(' | ')
  }
  if (schema.type === 'array') {
    const items = isRecord(schema.items) ? schema.items : null
    return items ? `${describeSchemaType(items, depth + 1)}[]` : 'array'
  }
  if (Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf)) {
    const variants = (schema.oneOf ?? schema.anyOf) as unknown[]
    return variants
      .slice(0, 10)
      .map((item) => (isRecord(item) ? describeSchemaType(item, depth + 1) : 'unknown'))
      .join(' | ')
  }
  if (typeof schema.type === 'string') return schema.type
  if (isRecord(schema.properties)) return 'object'
  return 'unknown'
}

function isSchemaNullable(schema: Record<string, unknown>): boolean {
  if (schema.nullable === true) return true
  if (Array.isArray(schema.type) && schema.type.includes('null')) return true
  return false
}

function scalarDefault(
  value: unknown
): string | number | boolean | undefined {
  if (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return value
  }
  return undefined
}

function sortObjectAttributes(
  attributes: readonly FormulaAttribute[]
): FormulaAttribute[] {
  return [...attributes].sort((a, b) => {
    if (a.name === 'id' && b.name !== 'id') return -1
    if (b.name === 'id' && a.name !== 'id') return 1
    return a.name.localeCompare(b.name)
  })
}

function extractSchemaAttributes(
  input: unknown,
  document: unknown,
  options: {
    location?: FormulaAttributeLocation
    sortIdFirst?: boolean
    depth?: number
    count?: { value: number }
  } = {}
): FormulaAttribute[] {
  const depth = options.depth ?? 0
  const count = options.count ?? { value: 0 }
  if (depth >= MAX_SCHEMA_DEPTH || count.value >= MAX_SCHEMA_ATTRIBUTES) {
    return []
  }
  const resolved = resolveRef(input, document ?? input)
  if (!resolved) return []
  const properties = isRecord(resolved.properties) ? resolved.properties : null
  if (!properties) return []
  const requiredSet = new Set(
    Array.isArray(resolved.required)
      ? resolved.required.filter((item): item is string => typeof item === 'string')
      : []
  )
  const out: FormulaAttribute[] = []
  for (const [name, rawProp] of Object.entries(properties)) {
    if (count.value >= MAX_SCHEMA_ATTRIBUTES) break
    count.value += 1
    const prop = resolveRef(rawProp, document ?? input) ?? {}
    const enumValues: FormulaEnumValue[] = Array.isArray(prop.enum)
      ? prop.enum
          .map((item) => String(item))
          .filter((item) => item.trim().length > 0)
          .map((value) => ({
            value,
            ...(prop.default !== undefined && String(prop.default) === value
              ? { default: true }
              : {}),
          }))
      : []
    const childSchema = isRecord(prop.properties)
      ? prop
      : prop.type === 'array' && isRecord(prop.items) && isRecord(prop.items.properties)
        ? prop.items
        : null
    const children = childSchema
      ? extractSchemaAttributes(childSchema, document ?? input, {
          sortIdFirst: options.sortIdFirst,
          depth: depth + 1,
          count,
        })
      : []
    out.push({
      name,
      type: describeSchemaType(prop),
      required: requiredSet.has(name),
      nullable: isSchemaNullable(prop),
      ...(prop.expandable === true ? { expandable: true } : {}),
      ...(options.location ? { in: options.location } : {}),
      ...(scalarDefault(prop.default) !== undefined
        ? { default: scalarDefault(prop.default) }
        : {}),
      ...(prop.deprecated === true ? { deprecated: true } : {}),
      description: asTrimmedString(prop.description) ?? '',
      enumValues,
      children,
    })
  }
  return options.sortIdFirst ? sortObjectAttributes(out) : out
}

function buildSchemaSampleJson(
  input: unknown,
  document: unknown,
  depth = 0
): unknown {
  if (depth > 5) return undefined
  const schema = resolveRef(input, document ?? input)
  if (!schema) return undefined
  if (schema.example !== undefined) return schema.example
  if (Array.isArray(schema.examples) && schema.examples.length > 0) {
    return schema.examples[0]
  }
  if (schema.default !== undefined) return schema.default
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0]
  const properties = isRecord(schema.properties) ? schema.properties : null
  if (properties) {
    const out: Record<string, unknown> = {}
    for (const [key, rawProp] of Object.entries(properties)) {
      const sample = buildSchemaSampleJson(rawProp, document ?? input, depth + 1)
      out[key] = sample !== undefined ? sample : `<${key}>`
    }
    return out
  }
  if (schema.type === 'string') return 'string'
  if (schema.type === 'integer' || schema.type === 'number') return 0
  if (schema.type === 'boolean') return false
  if (schema.type === 'array') return []
  return undefined
}

function buildAttributesSampleJson(
  attributes: readonly FormulaAttribute[]
): Record<string, unknown> | null {
  if (attributes.length === 0) return null
  const out: Record<string, unknown> = {}
  for (const attr of attributes) {
    if (attr.secret) {
      out[attr.name] = '<SECRET_VALUE>'
      continue
    }
    if (attr.default !== undefined) {
      out[attr.name] = attr.default
      continue
    }
    if (attr.enumValues.length > 0) {
      out[attr.name] = attr.enumValues[0]!.value
      continue
    }
    if (attr.children.length > 0) {
      out[attr.name] = buildAttributesSampleJson(attr.children) ?? {}
      continue
    }
    const lower = attr.type.toLowerCase()
    if (lower.endsWith('[]') || lower.startsWith('array')) out[attr.name] = []
    else if (lower === 'boolean' || lower === 'bool') out[attr.name] = false
    else if (
      lower === 'number' ||
      lower === 'int' ||
      lower === 'integer' ||
      lower === 'float' ||
      lower === 'bigint' ||
      lower === 'decimal'
    )
      out[attr.name] = 0
    else if (lower === 'json' || lower === 'object') out[attr.name] = {}
    else out[attr.name] = `<${attr.name}>`
  }
  return out
}

// ---------------------------------------------------------------------------
// Markdoc tag formatting helpers (allowlisted schema compliant)
// ---------------------------------------------------------------------------

function markdocAttr(key: string, value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return `${key}=${value}`
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    return `${key}=${value}`
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    return `${key}=${JSON.stringify(trimmed)}`
  }
  return null
}

function formatTagOpen(
  name: string,
  attrs: Record<string, unknown>,
  selfClosing = false
): string {
  const parts = Object.entries(attrs)
    .map(([key, value]) => markdocAttr(key, value))
    .filter((entry): entry is string => entry !== null)
  const attrText = parts.length > 0 ? ` ${parts.join(' ')}` : ''
  return selfClosing ? `{% ${name}${attrText} /%}` : `{% ${name}${attrText} %}`
}

function safeFence(language: string, code: string): string {
  const matches = code.match(/`+/g) ?? []
  const maxRun = matches.reduce((max, run) => Math.max(max, run.length), 0)
  const fence = '`'.repeat(Math.max(3, maxRun + 1))
  const lang = language.trim() || 'text'
  return `${fence}${lang}\n${code}\n${fence}`
}

function renderCodeSnippetMarkdoc(snippet: FormulaCodeSnippet): string {
  const open = formatTagOpen('code', {
    language: snippet.language,
    title: snippet.title,
    kind: snippet.kind,
    panel: snippet.panel,
    ...(snippet.variant && snippet.variant !== 'default'
      ? { variant: snippet.variant }
      : {}),
  })
  return [open, safeFence(snippet.language, snippet.code), '{% /code %}'].join(
    '\n'
  )
}

function renderCodePanelMarkdoc(snippets: readonly FormulaCodeSnippet[]): string {
  if (snippets.length === 0) return ''
  if (snippets.length === 1) return renderCodeSnippetMarkdoc(snippets[0]!)
  const lines = [formatTagOpen('code-tabs', { syncKey: 'codeLanguage' })]
  for (const snippet of snippets) lines.push(renderCodeSnippetMarkdoc(snippet))
  lines.push('{% /code-tabs %}')
  return lines.join('\n')
}

function renderSourceMarkdoc(source: FormulaSourceRef | null): string {
  if (!source || !isWorkspaceRelativePath(source.path)) return ''
  return formatTagOpen(
    'source',
    {
      path: source.path,
      ...(source.symbol ? { symbol: source.symbol } : {}),
      ...(source.line ? { line: source.line } : {}),
      role: source.role,
    },
    true
  )
}

function renderAttributeMarkdoc(
  attr: FormulaAttribute,
  depth = 0
): string {
  if (depth >= MAX_SCHEMA_DEPTH) return ''
  const indent = '  '.repeat(depth)
  const open = formatTagOpen('attribute', {
    name: attr.name,
    type: attr.type || 'unknown',
    ...(attr.required ? { required: true } : {}),
    ...(attr.nullable ? { nullable: true } : {}),
    ...(attr.expandable ? { expandable: true } : {}),
    ...(attr.in ? { in: attr.in } : {}),
    ...(attr.default !== undefined && !attr.secret
      ? { default: attr.default }
      : {}),
    ...(attr.secondary ? { secondary: true } : {}),
    ...(attr.secret ? { secret: true } : {}),
    ...(attr.pii ? { pii: true } : {}),
    ...(attr.deprecated ? { deprecated: true } : {}),
  })
  const lines = [`${indent}${open}`]
  if (attr.description) lines.push(`${indent}${attr.description}`)
  if (attr.description && attr.enumValues.length > 0) lines.push('')
  for (const enumVal of attr.enumValues) {
    const enumOpen = formatTagOpen('enum-value', {
      value: enumVal.value,
      ...(enumVal.default ? { default: true } : {}),
    })
    lines.push(
      `${indent}  ${enumOpen}${enumVal.meaning ?? enumVal.value}{% /enum-value %}`
    )
  }
  for (const child of attr.children) {
    const rendered = renderAttributeMarkdoc(child, depth + 1)
    if (rendered) lines.push(rendered)
  }
  lines.push(`${indent}{% /attribute %}`)
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// 1. OpenAPI generator (§3.1 #1 API resource object & §3.1 #2 API method)
// ---------------------------------------------------------------------------

function extractOpenApiServers(
  document: Record<string, unknown> | undefined
): Array<{ url: string; local: boolean }> {
  if (!Array.isArray(document?.servers)) return []
  const out: Array<{ url: string; local: boolean }> = []
  for (const raw of document.servers) {
    const server = isRecord(raw) ? raw : null
    const url = asTrimmedString(server?.url)?.replace(/\/+$/, '') ?? null
    if (!url) continue
    const local = LOCAL_HOST_RE.test(url)
    const description = asTrimmedString(server?.description) ?? ''
    if (local && !/\blocal development\b/i.test(description)) continue
    out.push({ url, local })
  }
  return out
}

function extractOpenApiAuth(
  operation: OpenApiOperationSnapshot,
  document: Record<string, unknown> | undefined
): string {
  if (asTrimmedString(operation.auth)) return operation.auth!.trim()
  const parts: string[] = []
  if (Array.isArray(operation.security) && operation.security.length > 0) {
    const schemes = operation.security
      .map((entry) => {
        const rec = isRecord(entry) ? entry : {}
        return Object.entries(rec)
          .map(([scheme, scopes]) =>
            Array.isArray(scopes) && scopes.length > 0
              ? `${scheme} (${scopes.join(', ')})`
              : scheme
          )
          .join(' + ')
      })
      .filter(Boolean)
    if (schemes.length > 0) parts.push(schemes.join(' or '))
  } else if (isRecord(document?.components) && isRecord(document.components.securitySchemes)) {
    const names = Object.keys(document.components.securitySchemes)
    if (names.length > 0) parts.push(names.join(', '))
  }
  if (operation.scopes && operation.scopes.length > 0) {
    parts.push(`Scopes: ${operation.scopes.join(', ')}`)
  }
  return parts.length > 0 ? parts.join(' · ') : 'Authenticated API credential'
}

function extractMediaExample(
  media: Record<string, unknown> | null,
  document: unknown
): unknown {
  if (!media) return undefined
  if (media.example !== undefined) return media.example
  if (Array.isArray(media.examples) && media.examples.length > 0) {
    const first = resolveRef(media.examples[0], document)
    return first && 'value' in first ? first.value : media.examples[0]
  }
  if (isRecord(media.examples)) {
    const first = Object.values(media.examples)[0]
    const resolved = resolveRef(first, document)
    return resolved && 'value' in resolved ? resolved.value : first
  }
  const schema = resolveRef(media.schema, document)
  if (schema?.example !== undefined) return schema.example
  if (Array.isArray(schema?.examples) && schema.examples.length > 0) {
    return schema.examples[0]
  }
  return undefined
}

function buildOpenApiCurlSnippet(
  operation: OpenApiOperationSnapshot,
  document: Record<string, unknown> | undefined,
  servers: ReadonlyArray<{ url: string; local: boolean }>
): FormulaCodeSnippet {
  const method = operation.method.toUpperCase()
  const chosen = servers.find((s) => !s.local) ?? servers[0] ?? null
  const baseUrl = chosen?.url ?? ''
  const path = operation.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}')
  const queryParts: string[] = []
  if (Array.isArray(operation.parameters)) {
    for (const raw of operation.parameters) {
      const param = resolveRef(raw, document) ?? {}
      if (param.in !== 'query' || param.required !== true) continue
      const name = asTrimmedString(param.name)
      if (!name) continue
      const schema = resolveRef(param.schema, document)
      const ex =
        param.example ??
        (Array.isArray(param.examples) ? param.examples[0] : undefined) ??
        schema?.example
      queryParts.push(`${name}=${ex !== undefined && ex !== null ? String(ex) : `<${name}>`}`)
    }
  }
  const url = `${baseUrl}${path}${queryParts.length > 0 ? `?${queryParts.join('&')}` : ''}`
  const lines = [`curl -X ${method} "${url}"`]
  const reqBody = resolveRef(operation.requestBody, document)
  const content = isRecord(reqBody?.content) ? reqBody.content : null
  const media = content
    ? (isRecord(content['application/json'])
        ? content['application/json']
        : isRecord(Object.values(content)[0])
          ? (Object.values(content)[0] as Record<string, unknown>)
          : null)
    : null
  const bodyExample = reqBody?.example ?? extractMediaExample(media, document)
  if (bodyExample !== undefined) {
    const bodyText =
      typeof bodyExample === 'string'
        ? bodyExample
        : JSON.stringify(bodyExample, null, 2)
    lines.push(`  -H "Content-Type: application/json"`)
    lines.push(`  -d '${bodyText}'`)
  }
  return {
    language: 'curl',
    title: chosen?.local ? 'Local development' : 'Request',
    kind: 'request',
    panel: 'aside',
    variant: chosen?.local ? 'local-development' : 'default',
    code: lines.join(' \\\n'),
  }
}

function normalizeOpenApiLocation(value: unknown): FormulaAttributeLocation {
  const lower = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (lower === 'path' || lower === 'query' || lower === 'header') return lower
  return 'body'
}

export function buildOpenApiFormula(
  snapshot: OpenApiSnapshot
): OpenApiFormulaOutput {
  const parsed = openApiSnapshotSchema.parse(snapshot)
  const doc = parsed.document
  const info = isRecord(doc?.info) ? doc.info : null
  const title = asTrimmedString(info?.title) ?? parsed.title
  const description = asTrimmedString(info?.description)
  const servers = extractOpenApiServers(doc)

  // §3.1 #1 API resource objects from document.components.schemas
  const schemasMap = isRecord(doc?.components) && isRecord(doc.components.schemas)
    ? doc.components.schemas
    : {}
  const resourceObjects: OpenApiResourceObjectFormula[] = Object.entries(schemasMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([name, rawSchema]) => {
      const resolved = resolveRef(rawSchema, doc)
      if (!resolved || !isRecord(resolved.properties)) return []
      const attributes = extractSchemaAttributes(resolved, doc, {
        sortIdFirst: true,
      })
      const rawSample = buildSchemaSampleJson(resolved, doc)
      const sampleJson = isRecord(rawSample)
        ? rawSample
        : buildAttributesSampleJson(attributes)
      return [
        {
          name,
          title: `The ${name} object`,
          description: asTrimmedString(resolved.description) ?? '',
          attributes,
          sampleJson,
        },
      ]
    })

  const sortedOps = [...parsed.operations].sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
  )
  const operations: OpenApiOperationFormula[] = sortedOps.map((operation) => {
    const methodUpper = operation.method.toUpperCase()
    const pathItem = isRecord(doc?.paths) && isRecord(doc.paths[operation.path])
      ? (doc.paths[operation.path] as Record<string, unknown>)
      : null
    const docOp = pathItem && isRecord(pathItem[operation.method.toLowerCase()])
      ? (pathItem[operation.method.toLowerCase()] as Record<string, unknown>)
      : null
    const label = apiOperationLabel({
      sidebarLabel: null,
      method: methodUpper,
      path: operation.path,
      operation: null,
      summary: operation.summary ?? null,
      title: operation.summary ?? operation.operationId,
      virtual: false,
    }).label
    const summary =
      asTrimmedString(operation.description) ??
      asTrimmedString(docOp?.description) ??
      asTrimmedString(operation.summary) ??
      operation.operationId

    const parameters: FormulaAttribute[] = []
    if (Array.isArray(operation.parameters)) {
      for (const rawParam of operation.parameters) {
        const param = resolveRef(rawParam, doc) ?? {}
        const name = asTrimmedString(param.name)
        if (!name) continue
        const schema = resolveRef(param.schema, doc) ?? { type: 'string' }
        const enumValues: FormulaEnumValue[] = Array.isArray(schema.enum)
          ? schema.enum.map((v) => ({ value: String(v) }))
          : []
        parameters.push({
          name,
          type: describeSchemaType(schema),
          required: param.required === true,
          nullable: isSchemaNullable(schema),
          in: normalizeOpenApiLocation(param.in),
          ...(scalarDefault(schema.default) !== undefined
            ? { default: scalarDefault(schema.default) }
            : {}),
          ...(param.deprecated === true ? { deprecated: true } : {}),
          description:
            asTrimmedString(param.description) ??
            asTrimmedString(schema.description) ??
            '',
          enumValues,
          children: extractSchemaAttributes(schema, doc),
        })
      }
    }
    if (operation.requestBody) {
      const reqBody = resolveRef(operation.requestBody, doc)
      const content = isRecord(reqBody?.content) ? reqBody.content : null
      const preferred = content
        ? (isRecord(content['application/json'])
            ? content['application/json']
            : isRecord(Object.values(content)[0])
              ? (Object.values(content)[0] as Record<string, unknown>)
              : null)
        : null
      if (preferred?.schema) {
        parameters.push(
          ...extractSchemaAttributes(preferred.schema, doc, { location: 'body' })
        )
      }
    }

    const returns: OpenApiOperationFormula['returns'] = []
    const derivedErrors: OpenApiOperationFormula['errors'] = [
      ...(operation.errors ?? []).map((err) => ({
        code: err.code,
        status: err.status,
        retryable: err.retryable ?? false,
        trigger: err.trigger ?? '',
      })),
    ]
    const seenErrorCodes = new Set(derivedErrors.map((e) => e.code))
    let firstResponseExample: string | undefined

    const responsesMap = isRecord(operation.responses) ? operation.responses : {}
    for (const [status, rawResp] of Object.entries(responsesMap)) {
      const resp = resolveRef(rawResp, doc) ?? {}
      const respDesc = asTrimmedString(resp.description) ?? ''
      const content = isRecord(resp.content) ? resp.content : null
      const preferred = content
        ? (isRecord(content['application/json'])
            ? content['application/json']
            : isRecord(Object.values(content)[0])
              ? (Object.values(content)[0] as Record<string, unknown>)
              : null)
        : null
      const attributes = preferred?.schema
        ? extractSchemaAttributes(preferred.schema, doc)
        : []
      const rawEx = resp.example ?? extractMediaExample(preferred, doc)
      const example =
        rawEx !== undefined
          ? typeof rawEx === 'string'
            ? rawEx
            : JSON.stringify(rawEx, null, 2)
          : undefined
      if (example && !firstResponseExample) firstResponseExample = example
      const errorCodes = Array.isArray(resp['x-error-codes'])
        ? resp['x-error-codes'].filter((c): c is string => typeof c === 'string')
        : []
      for (const code of errorCodes) {
        if (seenErrorCodes.has(code)) continue
        seenErrorCodes.add(code)
        const numericStatus = /^\d{3}$/.test(status) ? Number(status) : undefined
        derivedErrors.push({
          code,
          status: numericStatus,
          retryable: numericStatus === 429 || (numericStatus !== undefined && numericStatus >= 500),
          trigger: respDesc,
        })
      }
      returns.push({
        status,
        description: respDesc,
        attributes,
        errorCodes,
        ...(example ? { example } : {}),
      })
    }

    const codePanel: FormulaCodeSnippet[] = [
      buildOpenApiCurlSnippet(operation, doc, servers),
      ...(operation.examples ?? []).map((ex) => ({
        language: ex.language,
        title: ex.title ?? ex.language,
        kind: 'request' as const,
        panel: 'aside' as const,
        code: ex.code,
      })),
    ]
    const respCode =
      firstResponseExample ??
      operation.examples?.find((ex) => ex.response)?.response
    if (respCode) {
      codePanel.push({
        language: 'json',
        title: 'Response',
        kind: 'response',
        panel: 'aside',
        code: respCode,
      })
    }

    return {
      operationId: operation.operationId,
      title: asTrimmedString(operation.summary) ?? label,
      method: methodUpper,
      path: operation.path,
      summary,
      auth: extractOpenApiAuth(operation, doc),
      dataScope: asTrimmedString(operation.dataScope),
      deprecated: operation.deprecated === true || docOp?.deprecated === true,
      scopes: operation.scopes ?? [],
      parameters,
      returns,
      errors: derivedErrors,
      sideEffects: operation.sideEffects ?? [],
      codePanel,
    }
  })

  // Emit valid allowlisted Markdoc
  const md: string[] = []
  if (description) md.push(description)
  for (const obj of resourceObjects) {
    const lines = [
      `### ${obj.title}`,
      '',
      formatTagOpen('entity', {
        name: obj.name,
        entityKey: `api-resource:${obj.name}`,
        kind: 'api-resource',
      }),
    ]
    if (obj.description) lines.push(obj.description, '')
    for (const attr of obj.attributes) lines.push(renderAttributeMarkdoc(attr))
    lines.push('{% /entity %}')
    if (obj.sampleJson) {
      lines.push(
        '',
        renderCodeSnippetMarkdoc({
          language: 'json',
          title: `The ${obj.name} object`,
          kind: 'response',
          panel: 'aside',
          code: JSON.stringify(obj.sampleJson, null, 2),
        })
      )
    }
    md.push(lines.join('\n'))
  }
  for (const op of operations) {
    const safeMethod = STANDARD_HTTP_METHODS.has(op.method) ? op.method : 'GET'
    const lines = [
      `### ${op.title}`,
      '',
      formatTagOpen('endpoint', {
        method: safeMethod,
        path: op.path,
        auth: op.auth,
        ...(op.dataScope ? { dataScope: op.dataScope } : {}),
        operationId: op.operationId,
        ...(op.deprecated ? { deprecated: true } : {}),
      }),
      op.summary,
    ]
    for (const param of op.parameters) {
      lines.push('', renderAttributeMarkdoc(param))
    }
    for (const ret of op.returns) {
      const numeric = /^\d+$/.test(ret.status) ? Number(ret.status) : ret.status
      lines.push(
        '',
        formatTagOpen('returns', {
          status: numeric,
          ...(ret.description ? { description: ret.description } : {}),
        })
      )
      if (ret.description) lines.push(ret.description)
      for (const attr of ret.attributes) {
        lines.push(renderAttributeMarkdoc(attr))
      }
      lines.push('{% /returns %}')
    }
    if (op.errors.length > 0) {
      lines.push('', formatTagOpen('errors', { title: 'Errors' }))
      for (const err of op.errors) {
        lines.push(
          formatTagOpen('error', {
            code: err.code,
            ...(err.status !== undefined ? { status: err.status } : {}),
            retryable: err.retryable,
          }),
          err.trigger || err.code,
          '{% /error %}'
        )
      }
      lines.push('{% /errors %}')
    }
    if (op.sideEffects.length > 0) {
      lines.push('', formatTagOpen('side-effects', { title: 'Side effects' }))
      for (const effect of op.sideEffects) lines.push(`- ${effect}`)
      lines.push('{% /side-effects %}')
    }
    const panel = renderCodePanelMarkdoc(op.codePanel)
    if (panel) lines.push('', panel)
    lines.push('{% /endpoint %}')
    md.push(lines.join('\n'))
  }

  return {
    generator: 'openapi',
    title,
    description,
    servers,
    resourceObjects,
    operations,
    bodyMarkdown: md.join('\n\n'),
  }
}

// ---------------------------------------------------------------------------
// 2. TypeDoc generator (§3.1 #3 SDK method & §3.1 #1 SDK resource)
// ---------------------------------------------------------------------------

export function buildTypeDocFormula(
  snapshot: TypeDocSnapshot
): TypeDocFormulaOutput {
  const parsed = typeDocSnapshotSchema.parse(snapshot)
  const pkg = asTrimmedString(parsed.package)
  const sorted = [...parsed.symbols].sort((a, b) => a.name.localeCompare(b.name))

  const symbols: TypeDocSymbolFormula[] = sorted.map((symbol) => {
    const parameters: FormulaAttribute[] = (symbol.parameters ?? []).map(
      (param) => ({
        name: param.name,
        type: param.type,
        required: param.required ?? true,
        nullable: param.nullable ?? false,
        ...(scalarDefault(param.default) !== undefined
          ? { default: scalarDefault(param.default) }
          : {}),
        description: asTrimmedString(param.description) ?? '',
        enumValues: [],
        children: [],
      })
    )
    const returns =
      typeof symbol.returns === 'string'
        ? { type: symbol.returns, description: '', attributes: [] }
        : symbol.returns
          ? {
              type: symbol.returns.type,
              description: asTrimmedString(symbol.returns.description) ?? '',
              attributes: symbol.returns.fields
                ? extractSchemaAttributes(symbol.returns.fields, symbol.returns.fields)
                : [],
            }
          : null
    const errors = (symbol.errors ?? []).map((err) => ({
      code: err.code,
      when: err.when ?? '',
    }))
    const source = parseSourceRef(symbol.source, 'owner')

    const codePanel: FormulaCodeSnippet[] = (symbol.examples ?? []).map((ex) => ({
      language: ex.language,
      title: ex.title ?? ex.language,
      kind: 'request' as const,
      panel: 'aside' as const,
      code: ex.code,
    }))
    if (codePanel.length === 0) {
      codePanel.push({
        language: 'ts',
        title: 'Signature',
        kind: 'snippet',
        panel: 'aside',
        code: symbol.signature,
      })
    }
    const returnsExample =
      isRecord(symbol.returns) && symbol.returns.example !== undefined
        ? symbol.returns.example
        : symbol.examples?.find((ex) => ex.response)?.response
    if (returnsExample !== undefined) {
      codePanel.push({
        language: 'json',
        title: 'Returns',
        kind: 'response',
        panel: 'aside',
        code:
          typeof returnsExample === 'string'
            ? returnsExample
            : JSON.stringify(returnsExample, null, 2),
      })
    }

    return {
      name: symbol.name,
      kind: symbol.kind ?? 'function',
      signature: symbol.signature,
      package: pkg,
      since: asTrimmedString(symbol.since),
      async:
        symbol.async ??
        (/\bPromise\s*</.test(symbol.signature) || symbol.signature.startsWith('async ')),
      deprecated: symbol.deprecated === true,
      summary: asTrimmedString(symbol.description) ?? '',
      parameters,
      returns,
      errors,
      source,
      codePanel,
    }
  })

  const md: string[] = []
  if (pkg) md.push(`Package: \`${pkg}\``)
  for (const sym of symbols) {
    const lines = [
      `### ${sym.name}`,
      '',
      formatTagOpen('method', {
        name: sym.name,
        signature: sym.signature,
        kind: 'sdk',
        ...(sym.package ? { package: sym.package } : {}),
        ...(sym.since ? { since: sym.since } : {}),
        ...(sym.async ? { async: true } : {}),
        ...(sym.deprecated ? { deprecated: true } : {}),
      }),
    ]
    if (sym.summary) lines.push(sym.summary)
    for (const param of sym.parameters) {
      lines.push('', renderAttributeMarkdoc(param))
    }
    if (sym.returns) {
      lines.push(
        '',
        formatTagOpen('returns', {
          type: sym.returns.type,
          ...(sym.returns.description
            ? { description: sym.returns.description }
            : {}),
        })
      )
      if (sym.returns.description) lines.push(sym.returns.description)
      for (const attr of sym.returns.attributes) {
        lines.push(renderAttributeMarkdoc(attr))
      }
      lines.push('{% /returns %}')
    }
    if (sym.errors.length > 0) {
      lines.push('', formatTagOpen('errors', { title: 'Errors' }))
      for (const err of sym.errors) {
        lines.push(
          formatTagOpen('error', { code: err.code }),
          err.when || err.code,
          '{% /error %}'
        )
      }
      lines.push('{% /errors %}')
    }
    const sourceTag = renderSourceMarkdoc(sym.source)
    if (sourceTag) lines.push('', sourceTag)
    const panel = renderCodePanelMarkdoc(sym.codePanel)
    if (panel) lines.push('', panel)
    lines.push('{% /method %}')
    md.push(lines.join('\n'))
  }

  return {
    generator: 'typedoc',
    package: pkg,
    symbols,
    bodyMarkdown: md.join('\n\n'),
  }
}

/** Projects a TypeDoc collector snapshot into §3.1 #1 resources and §3.1 #3 methods. */
export function buildTypeDocCollectorFormula(
  snapshot: TypedocSnapshot
): TypeDocCollectorFormulaOutput {
  const parsed = typedocSnapshotSchema.parse(snapshot)
  const resources: TypeDocCollectorFormulaOutput['resources'] = []
  const methods: TypeDocSymbolFormula[] = []

  for (const resource of parsed.resources) {
    const attributes = sortObjectAttributes(
      resource.object.map((attr) => ({
        name: attr.name,
        type: attr.type,
        required: attr.required,
        nullable: attr.nullable,
        description: attr.description,
        enumValues: [],
        children: [],
      }))
    )
    const methodNames: string[] = []
    for (const method of resource.methods) {
      const fullName = method.name.startsWith(`${resource.name}.`)
        ? method.name
        : `${resource.name}.${method.name}`
      methodNames.push(fullName)
      const params: FormulaAttribute[] = method.parameters.map((param) => ({
        name: param.name,
        type: param.type,
        required: param.required,
        nullable: false,
        ...(param.default !== null ? { default: param.default } : {}),
        description: param.description,
        enumValues: [],
        children: [],
      }))
      methods.push({
        name: fullName,
        kind: 'function',
        signature: method.signature,
        package: resource.importPath,
        since: parsed.package.version,
        async: /\bPromise\s*</.test(method.signature),
        deprecated: false,
        summary: method.returns.description,
        parameters: params,
        returns: {
          type: method.returns.type,
          description: method.returns.description,
          attributes: [],
        },
        errors: [],
        source: parseSourceRef(method.source, 'owner'),
        codePanel: [
          {
            language: 'ts',
            title: 'Signature',
            kind: 'snippet',
            panel: 'aside',
            code: method.signature,
          },
        ],
      })
    }
    resources.push({
      name: resource.name,
      title: `The ${resource.name} object`,
      importPath: resource.importPath,
      attributes,
      methods: methodNames,
      sampleJson: buildAttributesSampleJson(attributes),
    })
  }

  return {
    generator: 'typedoc',
    package: parsed.package,
    resources,
    methods,
  }
}

// ---------------------------------------------------------------------------
// 3. Prisma / Data Schema generator (§3.1 #1 & §3.3 #9 Internals entity)
// ---------------------------------------------------------------------------

export function buildSchemaFormula(
  snapshot: DataSchemaSnapshot
): SchemaFormulaOutput {
  const parsed = dataSchemaSnapshotSchema.parse(snapshot)
  const sortedModels = [...parsed.models].sort((a, b) =>
    a.name.localeCompare(b.name)
  )

  const models: SchemaEntityFormula[] = sortedModels.map((model) => {
    const attributes = sortObjectAttributes(
      model.fields.map((field) => {
        const typeText =
          field.list && !field.type.endsWith('[]')
            ? `${field.type}[]`
            : field.type
        const constraintText =
          field.constraints !== undefined
            ? typeof field.constraints === 'string'
              ? field.constraints
              : JSON.stringify(field.constraints)
            : null
        const descParts = [
          asTrimmedString(field.description),
          constraintText ? `Constraints: ${constraintText}` : null,
        ].filter((part): part is string => part !== null)
        return {
          name: field.name,
          type: typeText,
          required: field.required ?? (field.nullable === undefined ? false : !field.nullable),
          nullable: field.nullable ?? false,
          ...(scalarDefault(field.default) !== undefined
            ? { default: scalarDefault(field.default) }
            : {}),
          ...(field.secondary ? { secondary: true } : {}),
          ...(field.pii ? { pii: true } : {}),
          ...(field.secret ? { secret: true } : {}),
          description: descParts.join(' '),
          enumValues: [],
          children: [],
        }
      })
    )

    const relations = (model.relations ?? []).map((rel) => ({
      field: rel.field,
      target: rel.target,
      onDelete: rel.onDelete ?? null,
    }))
    const indexes = (model.indexes ?? []).map((idx) =>
      typeof idx === 'string' ? idx : `${idx.kind}(${idx.fields.join(', ')})`
    )
    const constraints = model.constraints ?? []
    const source = parseSourceRef(model.source, 'owner')
    const sample =
      model.example !== undefined
        ? model.example
        : buildAttributesSampleJson(attributes)
    const codePanel: FormulaCodeSnippet[] =
      sample !== null && sample !== undefined
        ? [
            {
              language: 'json',
              title: `The ${model.name} object`,
              kind: 'response',
              panel: 'aside',
              code:
                typeof sample === 'string'
                  ? sample
                  : JSON.stringify(sample, null, 2),
            },
          ]
        : []

    return {
      name: model.name,
      title: `The ${model.name} entity`,
      entityKey: `data-model:${model.name}`,
      table: asTrimmedString(model.table),
      owner: asTrimmedString(model.owner),
      description: asTrimmedString(model.description) ?? '',
      attributes,
      relations,
      indexes,
      constraints,
      dataHandling: asTrimmedString(model.dataHandling),
      source,
      codePanel,
    }
  })

  const md: string[] = []
  for (const model of models) {
    const lines = [
      `### ${model.title}`,
      '',
      formatTagOpen('entity', {
        name: model.name,
        entityKey: model.entityKey,
        kind: 'data-model',
        ...(model.owner ? { owner: model.owner } : {}),
      }),
    ]
    if (model.description) lines.push(model.description, '')
    if (model.table) lines.push(`Table: \`${model.table}\``, '')
    for (const attr of model.attributes) {
      lines.push(renderAttributeMarkdoc(attr))
    }
    const sourceTag = renderSourceMarkdoc(model.source)
    if (sourceTag) lines.push('', sourceTag)
    lines.push('{% /entity %}')

    if (model.relations.length > 0) {
      lines.push(
        '',
        '#### Relations',
        '',
        '| Field | Target | On delete |',
        '| --- | --- | --- |',
        ...model.relations.map(
          (rel) => `| \`${rel.field}\` | \`${rel.target}\` | ${rel.onDelete ?? '—'} |`
        )
      )
    }
    if (model.indexes.length > 0 || model.constraints.length > 0) {
      lines.push('', '#### Indexes & Constraints', '')
      for (const idx of model.indexes) lines.push(`- Index: \`${idx}\``)
      for (const c of model.constraints) lines.push(`- Constraint: \`${c}\``)
    }
    if (model.dataHandling) {
      lines.push('', '#### What we store', '', model.dataHandling)
    }
    const panel = renderCodePanelMarkdoc(model.codePanel)
    if (panel) lines.push('', panel)
    md.push(lines.join('\n'))
  }

  return {
    generator: 'schema',
    models,
    bodyMarkdown: md.join('\n\n'),
  }
}

/** Projects a Prisma collector `SchemaSnapshot` into §3.3 #9 entities. */
export function buildPrismaCollectorFormula(
  snapshot: SchemaSnapshot,
  sourcePath?: string
): SchemaFormulaOutput {
  const parsed = schemaSnapshotSchema.parse(snapshot)
  return buildSchemaFormula({
    models: parsed.models.map((model) => ({
      name: model.name,
      table: model.table,
      fields: model.fields.map((field) => ({
        name: field.name,
        type: field.list ? `${field.type}[]` : field.type,
        required: !field.nullable,
        nullable: field.nullable,
        list: field.list,
        default: field.default,
        attributes: field.attributes,
      })),
      relations: model.relations,
      indexes: model.indexes,
      constraints: [
        ...model.indexes
          .filter((idx) => idx.kind === 'id' || idx.kind === 'unique')
          .map((idx) => `${idx.kind}(${idx.fields.join(', ')})`),
        ...model.relations
          .filter((rel) => rel.onDelete !== null)
          .map(
            (rel) => `${rel.field} -> ${rel.target} (onDelete: ${rel.onDelete})`
          ),
      ],
      ...(sourcePath ? { source: `${sourcePath}#${model.name}` } : {}),
    })),
  })
}

// ---------------------------------------------------------------------------
// 4. Error catalog generator (§3.4 #15 Error catalogue)
// ---------------------------------------------------------------------------

export function buildErrorCatalogFormula(
  snapshot: ErrorCatalogSnapshot
): ErrorCatalogFormulaOutput {
  const parsed = errorCatalogSnapshotSchema.parse(snapshot)
  const sorted = [...parsed.errors].sort((a, b) => a.code.localeCompare(b.code))
  const domains = [...new Set(sorted.map((entry) => entry.domain))].sort()

  const errors: ErrorCatalogItemFormula[] = sorted.map((entry) => ({
    code: entry.code,
    domain: entry.domain,
    status: entry.status,
    retryable: entry.retryable === true,
    state: entry.state,
    renamedTo: entry.renamedTo ?? null,
    message: entry.message ?? '',
    meaning: entry.annotation?.meaning ?? '',
    trigger: entry.annotation?.trigger ?? '',
    recovery: entry.annotation?.recovery ?? '',
    notes: entry.annotation?.notes ?? '',
    thrownBy: (entry.thrownBy ?? [])
      .filter((ref) => isWorkspaceRelativePath(ref.path))
      .map((ref) => ({
        path: ref.path,
        ...(ref.symbol ? { symbol: ref.symbol } : {}),
        ...(ref.line ? { line: ref.line } : {}),
        role: 'enforcer' as const,
      })),
  }))

  const documented = errors.filter(
    (entry) => entry.meaning && entry.trigger && entry.recovery
  ).length

  const mdLines: string[] = [
    `${errors.length} errors · ${documented} documented · ${errors.length - documented} need descriptions`,
  ]
  if (errors.length > 0) {
    mdLines.push(
      '',
      formatTagOpen('errors', { title: 'Error codes', searchable: true })
    )
    for (const entry of errors) {
      const markdocState = entry.state === 'removed' ? 'deprecated' : entry.state
      mdLines.push(
        formatTagOpen('error', {
          code: entry.code,
          ...(entry.status !== null ? { status: entry.status } : {}),
          retryable: entry.retryable,
          domain: entry.domain,
          state: markdocState,
          ...(entry.renamedTo ? { renamedTo: entry.renamedTo } : {}),
        })
      )
      const bodyParts = [
        entry.message,
        entry.state === 'removed' ? 'Status: removed.' : '',
        entry.meaning ? `Meaning: ${entry.meaning}` : '',
        entry.trigger ? `Trigger: ${entry.trigger}` : '',
        entry.recovery
          ? `Recovery: ${entry.recovery}`
          : 'Needs a recovery description.',
        entry.notes,
      ].filter(Boolean)
      mdLines.push(bodyParts.join(' '))
      for (const ref of entry.thrownBy) {
        const tag = renderSourceMarkdoc(ref)
        if (tag) mdLines.push(tag)
      }
      mdLines.push('{% /error %}')
    }
    mdLines.push('{% /errors %}')
  }

  return {
    generator: 'error-catalog',
    total: errors.length,
    documented,
    domains,
    errors,
    bodyMarkdown: mdLines.join('\n'),
  }
}

// ---------------------------------------------------------------------------
// 5. MCP tool registry generator (§3.1 #6 MCP tool)
// ---------------------------------------------------------------------------

function buildMcpToolCodePanel(tool: {
  name: string
  inputSchema?: unknown
  outputSchema?: unknown
  examples?: Array<{ title?: string; input: unknown; output?: unknown }>
}): FormulaCodeSnippet[] {
  const out: FormulaCodeSnippet[] = []
  if (tool.examples && tool.examples.length > 0) {
    for (const [index, ex] of tool.examples.slice(0, 10).entries()) {
      out.push({
        language: 'json',
        title: ex.title ?? (tool.examples.length === 1 ? 'Arguments' : `Example ${index + 1}`),
        kind: 'request',
        panel: 'aside',
        code:
          typeof ex.input === 'string'
            ? ex.input
            : JSON.stringify(ex.input, null, 2),
      })
      if (ex.output !== undefined) {
        out.push({
          language: 'json',
          title: 'Response',
          kind: 'response',
          panel: 'aside',
          code:
            typeof ex.output === 'string'
              ? ex.output
              : JSON.stringify(ex.output, null, 2),
        })
      }
    }
    return out
  }
  const inputSample = buildSchemaSampleJson(tool.inputSchema, tool.inputSchema)
  if (inputSample !== undefined) {
    out.push({
      language: 'json',
      title: 'Arguments',
      kind: 'request',
      panel: 'aside',
      code:
        typeof inputSample === 'string'
          ? inputSample
          : JSON.stringify(inputSample, null, 2),
    })
  }
  const outputSample = buildSchemaSampleJson(
    tool.outputSchema,
    tool.outputSchema
  )
  if (outputSample !== undefined) {
    out.push({
      language: 'json',
      title: 'Response',
      kind: 'response',
      panel: 'aside',
      code:
        typeof outputSample === 'string'
          ? outputSample
          : JSON.stringify(outputSample, null, 2),
    })
  }
  return out
}

function buildMcpOperationCodePanel(
  op: McpOperationSnapshot
): FormulaCodeSnippet[] {
  const sample = buildSchemaSampleJson(op.inputSchema, op.inputSchema)
  if (op.cli) {
    return [
      {
        language: 'bash',
        title: 'CLI',
        kind: 'request',
        panel: 'aside',
        code: op.cli,
      },
    ]
  }
  if (sample !== undefined) {
    return [
      {
        language: 'json',
        title: 'Arguments',
        kind: 'request',
        panel: 'aside',
        code:
          typeof sample === 'string' ? sample : JSON.stringify(sample, null, 2),
      },
    ]
  }
  return []
}

export function buildMcpToolFormula(
  snapshot: McpRegistrySnapshot
): McpToolFormulaOutput {
  const parsed = mcpRegistrySnapshotSchema.parse(snapshot)
  const sortedTools = [...parsed.tools].sort((a, b) =>
    a.name.localeCompare(b.name)
  )
  const sortedOps = [...(parsed.operations ?? [])].sort((a, b) =>
    a.id.localeCompare(b.id)
  )

  const tools: McpToolItemFormula[] = sortedTools.map((tool) => ({
    name: tool.name,
    title:
      asTrimmedString(tool.title) ??
      mcpToolLabel(tool.name, tool.description ?? null),
    description: asTrimmedString(tool.description) ?? '',
    input: extractSchemaAttributes(tool.inputSchema, tool.inputSchema),
    output: extractSchemaAttributes(tool.outputSchema, tool.outputSchema),
    sequencing: asTrimmedString(tool.sequencing),
    sideEffects: tool.sideEffects ?? [],
    codePanel: buildMcpToolCodePanel(tool),
  }))

  const operations: McpOperationItemFormula[] = sortedOps.map((op) => ({
    id: op.id,
    resource: op.resource,
    action: op.action,
    route: op.route,
    effect: op.effect,
    cli: asTrimmedString(op.cli),
    summary: op.summary,
    input: extractSchemaAttributes(op.inputSchema, op.inputSchema),
    codePanel: buildMcpOperationCodePanel(op),
  }))

  const md: string[] = []
  for (const tool of tools) {
    const lines = [
      `### ${tool.title}`,
      '',
      formatTagOpen('method', {
        name: tool.name,
        signature: `${tool.name}(input)`,
        kind: 'mcp',
      }),
    ]
    if (tool.description) lines.push(tool.description)
    for (const attr of tool.input) lines.push('', renderAttributeMarkdoc(attr))
    if (tool.output.length > 0) {
      lines.push('', formatTagOpen('returns', { type: 'object' }))
      for (const attr of tool.output) lines.push(renderAttributeMarkdoc(attr))
      lines.push('{% /returns %}')
    }
    if (tool.sequencing) lines.push('', tool.sequencing)
    if (tool.sideEffects.length > 0) {
      lines.push('', formatTagOpen('side-effects', { title: 'Side effects' }))
      for (const effect of tool.sideEffects) lines.push(`- ${effect}`)
      lines.push('{% /side-effects %}')
    }
    const panel = renderCodePanelMarkdoc(tool.codePanel)
    if (panel) lines.push('', panel)
    lines.push('{% /method %}')
    md.push(lines.join('\n'))
  }

  if (operations.length > 0) {
    md.push('## Operations')
    for (const op of operations) {
      const lines = [
        `### ${op.id}`,
        '',
        formatTagOpen('method', {
          name: op.id,
          signature: op.cli ? op.cli : `${op.route}:${op.id}`,
          kind: op.cli ? 'cli' : 'mcp',
        }),
        `${op.summary} (${op.effect}, route: ${op.route})`,
      ]
      for (const attr of op.input) lines.push('', renderAttributeMarkdoc(attr))
      const panel = renderCodePanelMarkdoc(op.codePanel)
      if (panel) lines.push('', panel)
      lines.push('{% /method %}')
      md.push(lines.join('\n'))
    }
  }

  return {
    generator: 'mcp-tool-registry',
    tools,
    operations,
    bodyMarkdown: md.join('\n\n'),
  }
}

// ---------------------------------------------------------------------------
// 6. CLI command generator (§3.1 #7 CLI command)
// ---------------------------------------------------------------------------

function extractCliAttributes(
  raw: unknown,
  location: 'arg' | 'flag'
): FormulaAttribute[] {
  if (Array.isArray(raw)) {
    const out: FormulaAttribute[] = []
    for (const item of raw) {
      if (!isRecord(item)) continue
      const name = asTrimmedString(item.name ?? item.flags ?? item.long)
      if (!name) continue
      out.push({
        name,
        type: asTrimmedString(item.type) ?? 'string',
        required: item.required === true,
        nullable: false,
        in: location,
        ...(scalarDefault(item.default) !== undefined
          ? { default: scalarDefault(item.default) }
          : {}),
        description: asTrimmedString(item.description) ?? '',
        enumValues: [],
        children: [],
      })
    }
    return out
  }
  return extractSchemaAttributes(raw, raw, { location })
}

export function buildCliFormula(snapshot: CliSnapshot): CliFormulaOutput {
  const parsed = cliSnapshotSchema.parse(snapshot)
  const bin = asTrimmedString(parsed.bin)
  const sorted = [...parsed.commands].sort((a, b) =>
    a.name.localeCompare(b.name)
  )

  const commands: CliCommandFormula[] = sorted.map((cmd) => {
    const fullUsage =
      asTrimmedString(cmd.usage) ?? (bin ? `${bin} ${cmd.name}` : cmd.name)
    const args = extractCliAttributes(cmd.args, 'arg')
    const flags = extractCliAttributes(cmd.options, 'flag')
    const env: FormulaAttribute[] = (cmd.env ?? []).map((entry) => ({
      name: entry.name,
      type: 'string',
      required: entry.required === true,
      nullable: false,
      in: 'env' as const,
      description: entry.description ?? '',
      enumValues: [],
      children: [],
    }))
    const exitCodes = cmd.exitCodes ?? []
    const codePanel: FormulaCodeSnippet[] = (cmd.examples ?? []).flatMap((ex) => {
      const items: FormulaCodeSnippet[] = [
        {
          language: ex.language ?? 'bash',
          title: ex.title ?? 'Usage',
          kind: 'request',
          panel: 'aside',
          code: ex.code,
        },
      ]
      if (ex.output) {
        items.push({
          language: 'text',
          title: 'Output',
          kind: 'response',
          panel: 'aside',
          code: ex.output,
        })
      }
      return items
    })
    if (codePanel.length === 0) {
      codePanel.push({
        language: 'bash',
        title: 'Usage',
        kind: 'request',
        panel: 'aside',
        code: fullUsage,
      })
      if (cmd.output !== undefined && cmd.output !== null) {
        codePanel.push({
          language: typeof cmd.output === 'string' ? 'text' : 'json',
          title: 'Output',
          kind: 'response',
          panel: 'aside',
          code:
            typeof cmd.output === 'string'
              ? cmd.output
              : JSON.stringify(cmd.output, null, 2),
        })
      }
    }

    return {
      bin,
      name: cmd.name,
      usage: fullUsage,
      description: asTrimmedString(cmd.description) ?? '',
      arguments: args,
      flags,
      env,
      exitCodes,
      codePanel,
    }
  })

  const md: string[] = []
  for (const cmd of commands) {
    const lines = [
      `### ${cmd.bin ? `${cmd.bin} ${cmd.name}` : cmd.name}`,
      '',
      formatTagOpen('method', {
        name: cmd.name,
        signature: cmd.usage,
        kind: 'cli',
      }),
    ]
    if (cmd.description) lines.push(cmd.description)
    for (const attr of [...cmd.arguments, ...cmd.flags, ...cmd.env]) {
      lines.push('', renderAttributeMarkdoc(attr))
    }
    const panel = renderCodePanelMarkdoc(cmd.codePanel)
    if (panel) lines.push('', panel)
    lines.push('{% /method %}')
    if (cmd.exitCodes.length > 0) {
      lines.push(
        '',
        '#### Exit codes',
        '',
        '| Code | Meaning |',
        '| --- | --- |',
        ...cmd.exitCodes.map((row) => `| \`${row.code}\` | ${row.meaning} |`)
      )
    }
    md.push(lines.join('\n'))
  }

  return {
    generator: 'cli',
    bin,
    commands,
    bodyMarkdown: md.join('\n\n'),
  }
}

// ---------------------------------------------------------------------------
// 7. Config, Job registry, Storybook fallback Markdoc emitters
// ---------------------------------------------------------------------------

function buildConfigMarkdoc(snapshot: ConfigSnapshot): string {
  const parsed = configSnapshotSchema.parse(snapshot)
  const schemas = [...parsed.schemas].sort((a, b) => a.name.localeCompare(b.name))
  return schemas
    .map((schema) => {
      const lines = [`### ${schema.name}`]
      if (schema.description) lines.push('', schema.description)
      const props = [...schema.properties].sort((a, b) =>
        a.key.localeCompare(b.key)
      )
      for (const prop of props) {
        const attr: FormulaAttribute = {
          name: prop.key,
          type: prop.type,
          required: prop.required === true,
          nullable: false,
          in: 'env',
          ...(scalarDefault(prop.default) !== undefined
            ? { default: scalarDefault(prop.default) }
            : {}),
          ...(prop.secret ? { secret: true } : {}),
          description: asTrimmedString(prop.description) ?? '',
          enumValues: [],
          children: [],
        }
        lines.push('', renderAttributeMarkdoc(attr))
      }
      return lines.join('\n')
    })
    .join('\n\n')
}

function buildJobRegistryMarkdoc(snapshot: JobRegistrySnapshot): string {
  const parsed = jobRegistrySnapshotSchema.parse(snapshot)
  const jobs = [...parsed.jobs].sort((a, b) => a.name.localeCompare(b.name))
  return jobs
    .map((job) => {
      const lines = [`### ${job.name}`]
      if (job.description) lines.push('', job.description)
      if (job.schedule) lines.push('', `Schedule: \`${job.schedule}\``)
      for (const attr of extractSchemaAttributes(job.payload, job.payload)) {
        lines.push('', renderAttributeMarkdoc(attr))
      }
      return lines.join('\n')
    })
    .join('\n\n')
}

function buildStorybookMarkdoc(snapshot: StorybookSnapshot): string {
  const parsed = storybookSnapshotSchema.parse(snapshot)
  const components = [...parsed.components].sort((a, b) =>
    a.name.localeCompare(b.name)
  )
  return components
    .map((component) => {
      const lines = [`### ${component.name}`]
      if (component.description) lines.push('', component.description)
      for (const story of [...component.stories].sort((a, b) =>
        a.name.localeCompare(b.name)
      )) {
        lines.push('', `#### ${story.name}`)
        if (story.description) lines.push('', story.description)
        for (const attr of extractSchemaAttributes(story.props, story.props, {
          location: 'prop',
        })) {
          lines.push('', renderAttributeMarkdoc(attr))
        }
      }
      return lines.join('\n')
    })
    .join('\n\n')
}

/**
 * Emits allowlisted §3.1 Markdoc `bodyMarkdown` for any of the 9
 * `DOC_GENERATOR_NAMES` families.
 */
export function buildReferenceFormulaBody(
  generator: DocGeneratorName,
  snapshot: unknown
): string {
  switch (generator) {
    case 'openapi':
      return buildOpenApiFormula(openApiSnapshotSchema.parse(snapshot)).bodyMarkdown
    case 'typedoc':
      return buildTypeDocFormula(typeDocSnapshotSchema.parse(snapshot)).bodyMarkdown
    case 'schema':
      return buildSchemaFormula(dataSchemaSnapshotSchema.parse(snapshot)).bodyMarkdown
    case 'error-catalog':
      return buildErrorCatalogFormula(errorCatalogSnapshotSchema.parse(snapshot))
        .bodyMarkdown
    case 'mcp-tool-registry':
      return buildMcpToolFormula(mcpRegistrySnapshotSchema.parse(snapshot))
        .bodyMarkdown
    case 'cli':
      return buildCliFormula(cliSnapshotSchema.parse(snapshot)).bodyMarkdown
    case 'config':
      return buildConfigMarkdoc(configSnapshotSchema.parse(snapshot))
    case 'job-registry':
      return buildJobRegistryMarkdoc(jobRegistrySnapshotSchema.parse(snapshot))
    case 'storybook':
      return buildStorybookMarkdoc(storybookSnapshotSchema.parse(snapshot))
  }
}

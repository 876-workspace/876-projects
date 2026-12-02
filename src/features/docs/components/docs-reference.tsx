import type { ComponentProps, ReactNode } from 'react'
import {
  referenceSnapshotSchema,
  type CliCommandSnapshot,
  type DataModelSnapshot,
  type DocsPageDetail,
  type DocsSection,
  type McpOperationSnapshot,
  type OpenApiOperationSnapshot,
  type TypeDocSymbolSnapshot,
} from '@876/projects/contracts'
import type { DocsCodeExample } from '../docs-units.js'
import {
  docsErrorRows,
  docsParameterGroups,
  docsParameterRows,
  docsResponseRows,
  isEmptyDocsValue,
  isLocalDevelopmentUrl,
  type DocsEndpointLede,
  type DocsPanelExample,
  type DocsParameterRow,
} from '../docs-page-view.js'
import { DocsFields } from './docs-fields.js'
import { DocsApiExplorer } from './docs-api-explorer.js'
import { DocsCodePanel } from './docs-code-panel.js'
import { DocsErrorCatalog } from './docs-error-catalog.js'
import { DocsBuiltDisclosure } from './docs-layer-context.js'
import { DocsOperationStream } from './docs-operation-stream.js'
import { DocsParameterList } from './docs-parameter-list.js'
import { DocsScrollSection } from './docs-scroll-context.js'
import { DocsSectionBody } from './docs-section-body.js'
import { Callout } from '@/design-system/data/callout'

export { DocsParameterList }

export const DOCS_REFERENCE_RENDERER_VERSION = '1'

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function valueText(value: unknown): string {
  if (value === undefined || value === null) return '—'
  return (typeof value === 'string' ? value : JSON.stringify(value)).slice(
    0,
    1000
  )
}

function resolveReference(
  input: unknown,
  document: unknown,
  depth = 0
): Record<string, unknown> | null {
  const value = record(input)
  if (
    !value ||
    typeof value.$ref !== 'string' ||
    !value.$ref.startsWith('#/') ||
    depth === 8
  )
    return value
  let resolved: unknown = document
  for (const key of value.$ref.slice(2).split('/'))
    resolved = record(resolved)?.[key.replace(/~1/g, '/').replace(/~0/g, '~')]
  return { ...resolveReference(resolved, document, depth + 1), ...value }
}

function schemaType(schema: Record<string, unknown>, depth = 0): string {
  if (depth > 8) return '…'
  if (typeof schema.$ref === 'string') return schema.$ref.split('/').at(-1)!
  if (Array.isArray(schema.enum)) return schema.enum.map(valueText).join(' | ')
  if (schema.const !== undefined) return valueText(schema.const)
  if (
    Array.isArray(schema.oneOf) ||
    Array.isArray(schema.anyOf) ||
    Array.isArray(schema.allOf)
  )
    return ((schema.oneOf ?? schema.anyOf ?? schema.allOf) as unknown[])
      .slice(0, 30)
      .map((item) => schemaType(record(item) ?? {}, depth + 1))
      .join(schema.allOf ? ' & ' : ' | ')
  if (Array.isArray(schema.type)) return schema.type.map(valueText).join(' | ')
  if (schema.type === 'array')
    return `${schemaType(record(schema.items) ?? {}, depth + 1)}[]`
  return typeof schema.type === 'string'
    ? schema.type
    : record(schema.properties)
      ? 'object'
      : 'value'
}

function ReferenceTable({
  headings,
  rows,
}: {
  headings: string[]
  rows: ReactNode[][]
}) {
  return (
    <div className="border-line my-3 overflow-x-auto rounded-md border">
      <table className="text-small w-full text-left">
        <thead className="bg-fg/[0.04]">
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col" className="px-3 py-2 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-line border-t align-top">
              {row.map((cell, column) => (
                <td key={column} className="px-3 py-2 break-words">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PropertyTable({
  schema,
  document,
}: {
  schema: unknown
  document?: unknown
}) {
  const rows: ReactNode[][] = []
  let truncated = false
  function visit(
    input: unknown,
    prefix: string,
    required: boolean,
    depth: number
  ) {
    if (rows.length >= 200 || depth > 8) {
      truncated = true
      return
    }
    const value = resolveReference(input, document ?? schema)
    if (!value) return
    const properties = record(value.properties)
    if (prefix || !properties)
      rows.push([
        <code key="name">{prefix || 'value'}</code>,
        <code key="type">{schemaType(value)}</code>,
        required ? 'Required' : 'Optional',
        <span key="description">
          {typeof value.description === 'string' ? value.description : ''}
          {value.default !== undefined
            ? ` Default: ${valueText(value.default)}.`
            : ''}
          {typeof value.format === 'string' ? ` Format: ${value.format}.` : ''}
          {[
            'minimum',
            'maximum',
            'minLength',
            'maxLength',
            'pattern',
            'minItems',
            'maxItems',
          ]
            .map((key) =>
              value[key] !== undefined
                ? ` ${key}: ${valueText(value[key])}.`
                : ''
            )
            .join('')}
        </span>,
      ])
    if (properties)
      for (const [key, child] of Object.entries(properties))
        visit(
          child,
          prefix ? `${prefix}.${key}` : key,
          Array.isArray(value.required) && value.required.includes(key),
          depth + 1
        )
    for (const keyword of ['allOf', 'oneOf', 'anyOf']) {
      const variants = value[keyword]
      if (Array.isArray(variants))
        for (const [index, variant] of variants.slice(0, 30).entries())
          visit(
            variant,
            `${prefix || 'value'}.${keyword}[${index}]`,
            false,
            depth + 1
          )
    }
    if (value.type === 'array' && record(value.items)?.properties)
      visit(value.items, `${prefix}[]`, required, depth + 1)
  }
  visit(schema, '', false, 0)
  if (!rows.length)
    return <p className="text-fg-muted text-small">No properties.</p>
  return (
    <>
      <ReferenceTable
        headings={['Property', 'Type', 'Requirement', 'Description']}
        rows={rows}
      />
      {truncated ? (
        <p className="text-fg-muted text-caption">
          Schema preview is limited to 200 properties and 8 levels.
        </p>
      ) : null}
    </>
  )
}

function CommandFields({ fields }: { fields: unknown }) {
  if (!Array.isArray(fields)) return <PropertyTable schema={fields} />
  return (
    <>
      <ReferenceTable
        headings={['Name', 'Type', 'Requirement', 'Description']}
        rows={fields.slice(0, 200).map((field) => {
          const value = record(field)
          if (!value) return [valueText(field), 'value', 'Optional', '']
          return [
            valueText(value.name ?? value.flags),
            schemaType(value),
            value.required === true ? 'Required' : 'Optional',
            `${valueText(value.description)}${value.default !== undefined ? ` Default: ${valueText(value.default)}.` : ''}`,
          ]
        })}
      />
      {fields.length > 200 ? (
        <p className="text-fg-muted text-caption">
          Showing the first 200 entries.
        </p>
      ) : null}
    </>
  )
}

/** One bounded block for a machine-provided sample output or value. */
function SampleBlock({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null) return null
  return (
    <>
      <h4 className="text-small mt-3 font-medium">{label}</h4>
      <pre className="border-line bg-fg/[0.04] text-caption mt-2 max-h-[24rem] overflow-auto rounded border p-3 break-words whitespace-pre-wrap">
        {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
      </pre>
    </>
  )
}

function schemaConstraintText(schema: Record<string, unknown>): string | null {
  const parts: string[] = []
  if (typeof schema.format === 'string') parts.push(`format: ${schema.format}`)
  for (const key of [
    'minimum',
    'maximum',
    'minLength',
    'maxLength',
    'pattern',
    'minItems',
    'maxItems',
  ]) {
    if (schema[key] !== undefined)
      parts.push(`${key}: ${valueText(schema[key])}`)
  }
  return parts.length > 0 ? parts.join(', ') : null
}

function schemaToParameterRows(
  schema: unknown,
  document?: unknown,
  options: { sortIdFirst?: boolean } = {}
): DocsParameterRow[] {
  const out: DocsParameterRow[] = []
  const visited = new Set<string>()
  function visit(
    input: unknown,
    depth: number,
    requiredNames: readonly string[]
  ): void {
    if (out.length >= 200 || depth > 8) return
    const raw = record(input)
    if (raw && typeof raw.$ref === 'string') {
      if (visited.has(`${raw.$ref}@${depth}`)) return
      visited.add(`${raw.$ref}@${depth}`)
    }
    const resolved = resolveReference(input, document ?? schema)
    if (!resolved) return
    const properties = record(resolved.properties)
    if (!properties) return
    const required = Array.isArray(resolved.required)
      ? resolved.required.filter(
          (name): name is string => typeof name === 'string'
        )
      : requiredNames
    const entries = Object.entries(properties)
    if (options.sortIdFirst && depth === 0) {
      entries.sort(([a], [b]) => {
        if (a === 'id' && b !== 'id') return -1
        if (b === 'id' && a !== 'id') return 1
        return a.localeCompare(b)
      })
    }
    for (const [name, childRaw] of entries) {
      if (out.length >= 200) return
      const prop = resolveReference(childRaw, document ?? schema) ?? {}
      const values = Array.isArray(prop.enum)
        ? prop.enum.map((entry) => ({
            value: valueText(entry),
            meaning: null,
          }))
        : []
      const nullable =
        prop.nullable === true ||
        (Array.isArray(prop.type) && prop.type.includes('null'))
      const isSecret = prop.secret === true || prop['x-secret'] === true
      const isSecondary =
        prop.secondary === true || prop['x-secondary'] === true
      const isPii = prop.pii === true || prop['x-pii'] === true
      out.push({
        name,
        type: schemaType(prop),
        required: required.includes(name),
        defaultValue: isSecret
          ? '<SECRET_VALUE>'
          : prop.default !== undefined
            ? valueText(prop.default)
            : null,
        description:
          typeof prop.description === 'string' ? prop.description : '',
        values,
        nullable,
        expandable: prop.expandable === true || prop['x-expandable'] === true,
        depth,
        ...(isSecondary ? { secondary: true } : {}),
        ...(isSecret ? { secret: true } : {}),
        ...(isPii ? { pii: true } : {}),
        ...(prop.deprecated === true ? { deprecated: true } : {}),
        ...(schemaConstraintText(prop)
          ? { constraints: schemaConstraintText(prop) }
          : {}),
      })
      if (record(prop.properties)) {
        visit(prop, depth + 1, [])
      } else if (prop.type === 'array' && record(prop.items)?.properties) {
        visit(prop.items, depth + 1, [])
      }
    }
  }
  visit(schema, 0, [])
  return out
}

function SchemaContent({
  content,
  document,
  variant = 'attribute',
}: {
  content: unknown
  document?: unknown
  variant?: 'parameter' | 'attribute'
}) {
  const body = record(content)
  if (!body)
    return (
      <p className="text-fg-muted text-small mt-2">No structured content.</p>
    )
  const entries = Object.entries(body)
  return (
    <>
      {entries.map(([mediaType, media]) => {
        const mediaBody = record(media) ?? {}
        const rows = schemaToParameterRows(mediaBody.schema, document)
        return (
          <div key={mediaType}>
            <h5 className="text-caption mt-3 font-mono">{mediaType}</h5>
            {rows.length > 0 ? (
              <DocsParameterList rows={rows} variant={variant} />
            ) : (
              <PropertyTable schema={mediaBody.schema} document={document} />
            )}
            <SampleBlock label="Example" value={mediaBody.example} />
            {mediaBody.example === undefined &&
            Array.isArray(mediaBody.examples) &&
            (mediaBody.examples as unknown[]).length > 0 ? (
              <>
                <h4 className="text-small mt-3 font-medium">Examples</h4>
                {(mediaBody.examples as unknown[])
                  .slice(0, 10)
                  .map((example, index) => (
                    <pre
                      key={index}
                      className="border-line bg-fg/[0.04] text-caption mt-2 overflow-x-auto rounded border p-3"
                    >
                      {JSON.stringify(example, null, 2)}
                    </pre>
                  ))}
              </>
            ) : null}
          </div>
        )
      })}
    </>
  )
}

function buildSchemaSample(
  input: unknown,
  document?: unknown,
  depth = 0
): unknown {
  if (depth > 5) return undefined
  const schema = resolveReference(input, document ?? input)
  if (!schema) return undefined
  if (schema.example !== undefined) return schema.example
  if (Array.isArray(schema.examples) && schema.examples.length > 0)
    return schema.examples[0]
  if (schema.default !== undefined) return schema.default
  if (Array.isArray(schema.enum) && schema.enum.length > 0)
    return schema.enum[0]
  const properties = record(schema.properties)
  if (properties) {
    const out: Record<string, unknown> = {}
    for (const [key, prop] of Object.entries(properties)) {
      const sample = buildSchemaSample(prop, document ?? input, depth + 1)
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

/**
 * Builds code-panel examples for one MCP tool from its explicit examples or
 * input/output schemas (spec §3.1 #6, §5.3).
 */
export function buildMcpToolExamples(tool: {
  name: string
  inputSchema?: unknown
  outputSchema?: unknown
  examples?: Array<{ title?: string; input: unknown; output?: unknown }>
}): DocsPanelExample[] {
  const outRec = record(tool.outputSchema)
  const rawOutput =
    outRec?.example !== undefined
      ? outRec.example
      : Array.isArray(outRec?.examples) && outRec.examples.length > 0
        ? outRec.examples[0]
        : record(outRec?.properties)
          ? buildSchemaSample(tool.outputSchema)
          : undefined
  const fallbackResponse =
    rawOutput !== undefined
      ? typeof rawOutput === 'string'
        ? rawOutput
        : JSON.stringify(rawOutput, null, 2)
      : undefined
  if (tool.examples && tool.examples.length > 0) {
    return tool.examples.slice(0, 10).map((example, index) => {
      const response =
        example.output !== undefined
          ? typeof example.output === 'string'
            ? example.output
            : JSON.stringify(example.output, null, 2)
          : fallbackResponse
      return {
        language: 'json',
        title:
          example.title ??
          (tool.examples!.length === 1 ? 'Examples' : `Example ${index + 1}`),
        code:
          typeof example.input === 'string'
            ? example.input
            : JSON.stringify(example.input, null, 2),
        call: tool.name,
        ...(response ? { response } : {}),
      }
    })
  }
  const rec = record(tool.inputSchema)
  const rawExamples = Array.isArray(rec?.examples)
    ? (rec!.examples as unknown[])
    : rec?.example !== undefined
      ? [rec.example]
      : record(rec?.properties)
        ? [buildSchemaSample(tool.inputSchema)].filter(
            (item) => item !== undefined
          )
        : []
  if (rawExamples.length === 0) return []
  return rawExamples.slice(0, 10).map((example, index) => ({
    language: 'json',
    title: rawExamples.length === 1 ? 'Examples' : `Example ${index + 1}`,
    code:
      typeof example === 'string' ? example : JSON.stringify(example, null, 2),
    call: tool.name,
    ...(fallbackResponse ? { response: fallbackResponse } : {}),
  }))
}

/** Builds code-panel examples for one MCP registry operation (spec §3.1 #6). */
export function buildMcpOperationExamples(
  operation: McpOperationSnapshot
): DocsPanelExample[] {
  if (operation.cli) {
    return [
      {
        language: 'bash',
        title: 'CLI',
        code: operation.cli,
        call: operation.id,
      },
    ]
  }
  const sample = buildSchemaSample(operation.inputSchema)
  if (sample === undefined) return []
  return [
    {
      language: 'json',
      title: 'Arguments',
      code:
        typeof sample === 'string' ? sample : JSON.stringify(sample, null, 2),
      call: operation.id,
    },
  ]
}

/** Builds code-panel sample JSON for one OpenAPI component schema (§3.1 #1). */
export function buildOpenApiResourceExamples(
  name: string,
  schema: unknown,
  document?: unknown
): DocsPanelExample[] {
  const sample = buildSchemaSample(schema, document)
  if (sample === undefined) return []
  return [
    {
      language: 'json',
      title: `The ${name} object`,
      code:
        typeof sample === 'string' ? sample : JSON.stringify(sample, null, 2),
    },
  ]
}

/** Builds code-panel examples for one TypeDoc symbol (§3.1 #3). */
export function buildTypeDocSymbolExamples(
  symbol: TypeDocSymbolSnapshot
): DocsPanelExample[] {
  const returnsObj = record(symbol.returns)
  const rawReturnExample = returnsObj?.example
  const fallbackResponse =
    rawReturnExample !== undefined
      ? typeof rawReturnExample === 'string'
        ? rawReturnExample
        : JSON.stringify(rawReturnExample, null, 2)
      : undefined
  if (symbol.examples && symbol.examples.length > 0) {
    return symbol.examples.map((ex) => ({
      language: ex.language,
      title: ex.title ?? ex.language,
      code: ex.code,
      call: symbol.signature,
      ...((ex.response ?? fallbackResponse)
        ? { response: ex.response ?? fallbackResponse }
        : {}),
    }))
  }
  return [
    {
      language: 'ts',
      title: 'Signature',
      code: symbol.signature,
      call: symbol.signature,
      ...(fallbackResponse ? { response: fallbackResponse } : {}),
    },
  ]
}

/** Builds code-panel sample JSON for one Prisma / schema entity (§3.1 #1 & §3.3 #9). */
export function buildDataModelExamples(
  model: DataModelSnapshot
): DocsPanelExample[] {
  if (model.example !== undefined) {
    return [
      {
        language: 'json',
        title: `The ${model.name} object`,
        code:
          typeof model.example === 'string'
            ? model.example
            : JSON.stringify(model.example, null, 2),
        ...(model.table ? { call: model.table } : {}),
      },
    ]
  }
  if (model.fields.length === 0) return []
  const sample: Record<string, unknown> = {}
  for (const field of model.fields) {
    if (field.secret) {
      sample[field.name] = '<SECRET_VALUE>'
      continue
    }
    if (field.default !== undefined && field.default !== null) {
      sample[field.name] = field.default
      continue
    }
    const lower = field.type.toLowerCase()
    if (field.list || lower.endsWith('[]') || lower.startsWith('array'))
      sample[field.name] = []
    else if (lower === 'boolean' || lower === 'bool') sample[field.name] = false
    else if (
      lower === 'number' ||
      lower === 'int' ||
      lower === 'integer' ||
      lower === 'float' ||
      lower === 'bigint' ||
      lower === 'decimal'
    )
      sample[field.name] = 0
    else if (lower === 'json' || lower === 'object') sample[field.name] = {}
    else sample[field.name] = `<${field.name}>`
  }
  return [
    {
      language: 'json',
      title: `The ${model.name} object`,
      code: JSON.stringify(sample, null, 2),
      ...(model.table ? { call: model.table } : {}),
    },
  ]
}

/** Builds code-panel examples for one CLI command (§3.1 #7). */
export function buildCliCommandExamples(
  bin: string | null | undefined,
  command: CliCommandSnapshot
): DocsPanelExample[] {
  const usage =
    command.usage?.trim() || (bin ? `${bin} ${command.name}` : command.name)
  const fallbackOutput =
    command.output !== undefined && command.output !== null
      ? typeof command.output === 'string'
        ? command.output
        : JSON.stringify(command.output, null, 2)
      : undefined
  if (command.examples && command.examples.length > 0) {
    return command.examples.map((ex) => ({
      language: ex.language ?? 'bash',
      title: ex.title ?? 'Usage',
      code: ex.code,
      call: usage,
      ...((ex.output ?? fallbackOutput)
        ? { response: ex.output ?? fallbackOutput }
        : {}),
    }))
  }
  return [
    {
      language: 'bash',
      title: 'Usage',
      code: usage,
      call: usage,
      ...(fallbackOutput ? { response: fallbackOutput } : {}),
    },
  ]
}

function extractMediaExample(
  media: Record<string, unknown> | null,
  document: unknown
): unknown {
  if (!media) return undefined
  if (media.example !== undefined) return media.example
  if (Array.isArray(media.examples) && media.examples.length > 0) {
    const first = media.examples[0]
    const resolved = resolveReference(first, document)
    return resolved && 'value' in resolved ? resolved.value : first
  }
  const examplesMap = record(media.examples)
  if (examplesMap) {
    const firstEntry = Object.values(examplesMap)[0]
    const resolved = resolveReference(firstEntry, document)
    if (resolved && 'value' in resolved) return resolved.value
    if (firstEntry !== undefined) return firstEntry
  }
  const schema = resolveReference(media.schema, document)
  if (schema?.example !== undefined) return schema.example
  if (Array.isArray(schema?.examples) && schema.examples.length > 0)
    return schema.examples[0]
  return undefined
}

function extractRequestBodyExample(
  requestBody: unknown,
  document: unknown
): unknown {
  const resolved = resolveReference(requestBody, document)
  if (!resolved) return undefined
  if (resolved.example !== undefined) return resolved.example
  const content = record(resolved.content)
  if (!content) return undefined
  const preferred =
    record(content['application/json']) ?? record(Object.values(content)[0])
  return extractMediaExample(preferred, document)
}

function extractFirstResponseExample(
  responses: unknown,
  document: unknown
): string | undefined {
  const map = record(responses)
  if (!map) return undefined
  for (const rawResponse of Object.values(map)) {
    const resolved = resolveReference(rawResponse, document)
    if (!resolved) continue
    if (resolved.example !== undefined) {
      return typeof resolved.example === 'string'
        ? resolved.example
        : JSON.stringify(resolved.example, null, 2)
    }
    const content = record(resolved.content)
    if (!content) continue
    for (const rawMedia of Object.values(content)) {
      const ex = extractMediaExample(record(rawMedia), document)
      if (ex !== undefined) {
        return typeof ex === 'string' ? ex : JSON.stringify(ex, null, 2)
      }
    }
  }
  return undefined
}

/**
 * The base URL for generated requests (D08): the first documented server
 * that is not a developer's machine; a local server only when its
 * description labels it Local development. Null when there is neither, so
 * requests show the path alone.
 */
export function openApiBaseUrl(
  document: Record<string, unknown> | undefined
): { url: string; local: boolean } | null {
  const servers = (Array.isArray(document?.servers) ? document.servers : [])
    .map((server) => record(server))
    .flatMap((server) =>
      server && typeof server.url === 'string' && server.url.trim()
        ? [
            {
              url: server.url.trim().replace(/\/+$/, ''),
              description:
                typeof server.description === 'string'
                  ? server.description
                  : '',
            },
          ]
        : []
    )
  const remote = servers.find((server) => !isLocalDevelopmentUrl(server.url))
  if (remote) return { url: remote.url, local: false }
  const local = servers.find((server) =>
    /\blocal development\b/i.test(server.description)
  )
  return local ? { url: local.url, local: true } : null
}

function buildOpenApiCurl(
  operation: OpenApiOperationSnapshot,
  document: Record<string, unknown> | undefined
): string {
  const method = operation.method.toUpperCase()
  const baseUrl = openApiBaseUrl(document)?.url ?? ''
  const pathWithBraces = operation.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}')
  const queryParts: string[] = []
  if (Array.isArray(operation.parameters)) {
    for (const rawParam of operation.parameters) {
      const param = resolveReference(rawParam, document) ?? {}
      if (param.in !== 'query' || param.required !== true) continue
      const name = typeof param.name === 'string' ? param.name : null
      if (!name) continue
      const schema = resolveReference(param.schema, document)
      const ex =
        param.example ??
        (Array.isArray(param.examples) ? param.examples[0] : undefined) ??
        schema?.example ??
        (Array.isArray(schema?.examples) ? schema.examples[0] : undefined)
      const val = ex !== undefined && ex !== null ? String(ex) : `<${name}>`
      queryParts.push(`${name}=${val}`)
    }
  }
  const url = `${baseUrl}${pathWithBraces}${
    queryParts.length > 0 ? `?${queryParts.join('&')}` : ''
  }`
  const bodyExample = extractRequestBodyExample(operation.requestBody, document)
  const lines = [`curl -X ${method} "${url}"`]
  if (bodyExample !== undefined) {
    const bodyText =
      typeof bodyExample === 'string'
        ? bodyExample
        : JSON.stringify(bodyExample, null, 2)
    lines.push(`  -H "Content-Type: application/json"`)
    lines.push(`  -d '${bodyText}'`)
  }
  return lines.join(' \\\n')
}

function normalizeSignatureKey(raw: string): string {
  return raw
    .split('(')[0]!
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '')
    .toLowerCase()
}

function signatureMatchesOperation(
  signature: string,
  operationId: string
): boolean {
  const head = signature.split('(')[0]!.trim()
  if (head === operationId) return true
  const normSig = normalizeSignatureKey(head)
  const normOp = normalizeSignatureKey(operationId)
  if (normSig === normOp) return true
  const segments = head.split('.').filter(Boolean)
  if (segments.length >= 2) {
    const resource = segments.at(-2)!.toLowerCase()
    const action = segments.at(-1)!.toLowerCase()
    const singular = resource.replace(/s$/, '')
    if (
      normOp === `${action}${resource}` ||
      normOp === `${action}${singular}` ||
      normOp === `${resource}${action}` ||
      normOp === `${singular}${action}`
    )
      return true
  }
  return false
}

export type DocsSdkMethodExamples = {
  signature: string
  examples: readonly DocsCodeExample[]
}

function openApiDocSdkMethods(
  doc: Record<string, unknown> | undefined
): DocsSdkMethodExamples[] {
  return Array.isArray(doc?.['x-sdk-methods'])
    ? (doc['x-sdk-methods'] as unknown[]).flatMap((entry) => {
        const rec = record(entry)
        if (
          !rec ||
          typeof rec.signature !== 'string' ||
          !Array.isArray(rec.examples)
        )
          return []
        return [
          {
            signature: rec.signature,
            examples: rec.examples as DocsCodeExample[],
          },
        ]
      })
    : []
}

/** Builds code-panel examples for one OpenAPI operation (spec §5.3). */
export function buildOpenApiOperationExamples(
  operation: OpenApiOperationSnapshot,
  doc: Record<string, unknown> | undefined,
  sdkMethods: readonly DocsSdkMethodExamples[] = []
): DocsPanelExample[] {
  const curlCode = buildOpenApiCurl(operation, doc)
  const firstResponseExample = extractFirstResponseExample(
    operation.responses,
    doc
  )
  const methodUpper = operation.method.toUpperCase()
  const matchedSdkExamples = sdkMethods
    .filter((method) =>
      signatureMatchesOperation(method.signature, operation.operationId)
    )
    .flatMap((method) =>
      method.examples.map((ex) => ({
        ...ex,
        method: methodUpper,
        path: operation.path,
        call: method.signature,
        response: ex.response ?? firstResponseExample,
      }))
    )
  const directExamples = (operation.examples ?? []).map((ex) => ({
    language: ex.language,
    title: ex.title ?? ex.language,
    code: ex.code,
    method: methodUpper,
    path: operation.path,
    ...((ex.response ?? firstResponseExample)
      ? { response: ex.response ?? firstResponseExample }
      : {}),
  }))
  const statuses = Object.keys(record(operation.responses) ?? {})
  return [
    {
      language: 'curl',
      title: openApiBaseUrl(doc)?.local ? 'Local development' : 'Request',
      code: curlCode,
      method: methodUpper,
      path: operation.path,
      ...(firstResponseExample ? { response: firstResponseExample } : {}),
    },
    ...directExamples,
    ...matchedSdkExamples,
  ].map((example) => (statuses.length ? { ...example, statuses } : example))
}

function openApiHasIntroOrAuth(
  doc: Record<string, unknown> | undefined,
  operations: readonly OpenApiOperationSnapshot[]
): boolean {
  const info = record(doc?.info)
  const hasDesc =
    typeof info?.description === 'string' && info.description.trim() !== ''
  const hasServers =
    Array.isArray(doc?.servers) &&
    doc.servers.some((raw) => {
      const server = record(raw)
      return (
        typeof server?.url === 'string' &&
        server.url.trim() !== '' &&
        (!isLocalDevelopmentUrl(server.url) ||
          (typeof server.description === 'string' &&
            /\blocal development\b/i.test(server.description)))
      )
    })
  const rawSchemes =
    record(record(doc?.components)?.securitySchemes) ??
    record(doc?.securitySchemes) ??
    {}
  const hasSchemes = Object.keys(rawSchemes).length > 0
  const hasScopes = operations.some((op) => (op.scopes?.length ?? 0) > 0)
  return hasDesc || hasServers || hasSchemes || hasScopes
}

function openApiComponentSchemas(
  doc: Record<string, unknown> | undefined
): Array<[string, Record<string, unknown>]> {
  const schemas = record(record(doc?.components)?.schemas)
  if (!schemas) return []
  return Object.entries(schemas)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([name, raw]) => {
      const resolved = resolveReference(raw, doc)
      if (!resolved || !record(resolved.properties)) return []
      return [[name, resolved] as [string, Record<string, unknown>]]
    })
}

function openApiParameterGroups(
  parameters: readonly unknown[],
  document: unknown
): Array<{ location: string; title: string; rows: DocsParameterRow[] }> {
  const byLocation = new Map<string, DocsParameterRow[]>()
  for (const rawParam of parameters) {
    const item = resolveReference(rawParam, document) ?? {}
    const name = typeof item.name === 'string' ? item.name : null
    if (!name) continue
    const schema = resolveReference(item.schema, document) ?? { type: 'string' }
    const loc =
      typeof item.in === 'string' && item.in.trim()
        ? item.in.trim().toLowerCase()
        : 'other'
    const description =
      typeof item.description === 'string' && item.description.trim()
        ? item.description.trim()
        : typeof schema.description === 'string' && schema.description.trim()
          ? schema.description.trim()
          : ''
    const values = Array.isArray(schema.enum)
      ? schema.enum.map((entry) => ({ value: valueText(entry), meaning: null }))
      : []
    const row: DocsParameterRow = {
      name,
      type: schemaType(schema),
      required: item.required === true,
      defaultValue:
        schema.default !== undefined ? valueText(schema.default) : null,
      description,
      values,
      nullable:
        schema.nullable === true ||
        (Array.isArray(schema.type) && schema.type.includes('null')),
      expandable: schema.expandable === true,
      depth: 0,
      ...(item.deprecated === true || schema.deprecated === true
        ? { deprecated: true }
        : {}),
      ...(schemaConstraintText(schema)
        ? { constraints: schemaConstraintText(schema) }
        : {}),
    }
    const nested = record(schema.properties)
      ? schemaToParameterRows(schema, document).map((child) => ({
          ...child,
          depth: child.depth + 1,
        }))
      : []
    const list = byLocation.get(loc) ?? []
    list.push(row, ...nested)
    byLocation.set(loc, list)
  }
  const order: Array<[string, string]> = [
    ['path', 'Path'],
    ['query', 'Query'],
    ['header', 'Header'],
    ['cookie', 'Cookie'],
    ['other', 'Other'],
  ]
  return order.flatMap(([loc, title]) => {
    const rows = byLocation.get(loc)
    return rows?.length ? [{ location: loc, title, rows }] : []
  })
}

/**
 * Initial code-panel examples from a page's generated reference snapshot
 * (`openapi`, `mcp-tool-registry`, `typedoc`, `schema`, `cli`) so the server
 * render shows the first section's code without JS (spec §5.3).
 */
export function docsGeneratedCodeExamples(
  detail: DocsPageDetail
): DocsPanelExample[] {
  for (const section of detail.sections) {
    if (!section.generated) continue
    const parsed = referenceSnapshotSchema.safeParse({
      rendererKey: section.generated.rendererKey,
      snapshot: section.generated.snapshot,
    })
    if (!parsed.success) continue
    if (parsed.data.rendererKey === 'openapi') {
      const { document: doc, operations } = parsed.data.snapshot
      if (openApiHasIntroOrAuth(doc, operations)) return []
      const objects = openApiComponentSchemas(doc)
      if (objects.length > 0) {
        const objectExamples = buildOpenApiResourceExamples(
          objects[0]![0],
          objects[0]![1],
          doc
        )
        if (objectExamples.length > 0) return objectExamples
      }
      if (operations.length === 0) continue
      return buildOpenApiOperationExamples(
        operations[0]!,
        doc,
        openApiDocSdkMethods(doc)
      )
    }
    if (parsed.data.rendererKey === 'mcp-tool-registry') {
      const firstTool = parsed.data.snapshot.tools[0]
      if (firstTool) {
        const examples = buildMcpToolExamples(firstTool)
        if (examples.length > 0) return examples
      }
      const firstOp = parsed.data.snapshot.operations?.[0]
      if (firstOp) {
        const examples = buildMcpOperationExamples(firstOp)
        if (examples.length > 0) return examples
      }
    }
    if (parsed.data.rendererKey === 'typedoc') {
      const first = parsed.data.snapshot.symbols[0]
      if (first) return buildTypeDocSymbolExamples(first)
    }
    if (parsed.data.rendererKey === 'schema') {
      const first = parsed.data.snapshot.models[0]
      if (first) {
        const examples = buildDataModelExamples(first)
        if (examples.length > 0) return examples
      }
    }
    if (parsed.data.rendererKey === 'cli') {
      const first = parsed.data.snapshot.commands[0]
      if (first) return buildCliCommandExamples(parsed.data.snapshot.bin, first)
    }
  }
  return []
}

/** Whether any section on the page has a generated snapshot with code examples. */
export function hasGeneratedCodeExamples(detail: DocsPageDetail): boolean {
  for (const section of detail.sections) {
    if (!section.generated) continue
    const parsed = referenceSnapshotSchema.safeParse({
      rendererKey: section.generated.rendererKey,
      snapshot: section.generated.snapshot,
    })
    if (!parsed.success) continue
    if (
      parsed.data.rendererKey === 'openapi' &&
      (parsed.data.snapshot.operations.length > 0 ||
        openApiComponentSchemas(parsed.data.snapshot.document).length > 0)
    )
      return true
    if (
      parsed.data.rendererKey === 'mcp-tool-registry' &&
      (parsed.data.snapshot.tools.some(
        (tool) => buildMcpToolExamples(tool).length > 0
      ) ||
        (parsed.data.snapshot.operations ?? []).some(
          (op) => buildMcpOperationExamples(op).length > 0
        ))
    )
      return true
    if (
      parsed.data.rendererKey === 'typedoc' &&
      parsed.data.snapshot.symbols.length > 0
    )
      return true
    if (
      parsed.data.rendererKey === 'schema' &&
      parsed.data.snapshot.models.some(
        (model) => buildDataModelExamples(model).length > 0
      )
    )
      return true
    if (
      parsed.data.rendererKey === 'cli' &&
      parsed.data.snapshot.commands.length > 0
    )
      return true
  }
  return false
}

/**
 * Storybook links render only when the deployment explicitly configures a
 * hosted Storybook base URL. A component name is never enough to invent a
 * URL, so without configuration there is no link. Resolved per render so a
 * deployment can configure the base URL without a bundle change.
 */
function storybookBaseUrl(): string | null {
  const raw =
    typeof process !== 'undefined'
      ? process.env.DOCS_STORYBOOK_BASE_URL
      : undefined
  if (!raw || !/^https:\/\//.test(raw)) return null
  return raw
}

export function DocsReference({
  generated,
  errorsHref,
  pageHref,
  idPrefix = '',
  sdkMethods = [],
}: {
  generated: NonNullable<DocsSection['generated']>
  errorsHref?: string
  /** Canonical URL of the enclosing page, used to register `#anchor` hrefs. */
  pageHref?: string
  /** Optional prefix for generic intro/auth ids when sharing DOM in continuous mode. */
  idPrefix?: string
  sdkMethods?: readonly DocsSdkMethodExamples[]
}) {
  let content: ReactNode
  let parsed: ReturnType<typeof referenceSnapshotSchema.parse> | null = null
  try {
    parsed = referenceSnapshotSchema.parse({
      rendererKey: generated.rendererKey,
      snapshot: generated.snapshot,
    })
  } catch {
    content = (
      <Callout
        tone="negative"
        role="alert"
        label="This generated reference is malformed and cannot be rendered."
      >
        <p className="text-fg-muted mt-1">
          The stored snapshot for section “{generated.rendererKey}” failed
          validation. This is a data corruption signal, not an empty reference:
          regenerate the section from a verified source snapshot.
        </p>
      </Callout>
    )
  }
  if (parsed) {
    const reference = parsed
    switch (reference.rendererKey) {
      case 'error-catalog': {
        content = <DocsErrorCatalog entries={reference.snapshot.errors} />
        break
      }
      case 'mcp-tool-registry': {
        const tools = reference.snapshot.tools
        const operations = reference.snapshot.operations ?? []
        const streamIds = [
          ...tools.map((tool) => tool.name),
          ...operations.map((op) => op.id),
        ]
        content = (
          <DocsOperationStream ids={streamIds}>
            {tools.map((tool) => {
              const toolExamples = buildMcpToolExamples(tool)
              const inputRows = schemaToParameterRows(tool.inputSchema)
              const outputRows = tool.outputSchema
                ? schemaToParameterRows(tool.outputSchema)
                : []
              return (
                <DocsScrollSection
                  key={tool.name}
                  id={tool.name}
                  title={tool.name}
                  depth={3}
                  canonicalHref={
                    pageHref
                      ? `${pageHref}#${encodeURIComponent(tool.name)}`
                      : undefined
                  }
                  examples={toolExamples}
                  className="border-line mt-6 scroll-mt-24 border-t pt-6 first:border-t-0 first:pt-0"
                >
                  <div className="min-w-0" data-column="centre">
                    <h3 className="text-heading font-mono font-semibold">
                      {tool.name}
                    </h3>
                    {tool.title && tool.title !== tool.name ? (
                      <p className="text-fg-muted text-caption mt-0.5">
                        {tool.title}
                      </p>
                    ) : null}
                    {tool.description ? (
                      <p className="text-small mt-2 leading-relaxed whitespace-pre-line">
                        {tool.description}
                      </p>
                    ) : (
                      <p className="text-fg-muted text-small mt-2">
                        Not documented yet
                      </p>
                    )}
                    <h4 className="text-small mt-4 font-medium">Input</h4>
                    {inputRows.length > 0 ? (
                      <DocsParameterList rows={inputRows} variant="parameter" />
                    ) : (
                      <PropertyTable schema={tool.inputSchema} />
                    )}
                    {tool.outputSchema ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">Output</h4>
                        {outputRows.length > 0 ? (
                          <DocsParameterList
                            rows={outputRows}
                            variant="attribute"
                          />
                        ) : (
                          <PropertyTable schema={tool.outputSchema} />
                        )}
                      </>
                    ) : null}
                    {tool.sequencing ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">
                          Sequencing &amp; preconditions
                        </h4>
                        <p className="text-small mt-1 leading-relaxed">
                          {tool.sequencing}
                        </p>
                      </>
                    ) : null}
                    {tool.sideEffects && tool.sideEffects.length > 0 ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">
                          Side effects
                        </h4>
                        <ul className="text-small mt-1 list-disc pl-5">
                          {tool.sideEffects.map((effect, index) => (
                            <li key={index} className="my-0.5">
                              {effect}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </div>
                  {toolExamples.length > 0 ? (
                    <div className="mt-4 min-w-0 xl:hidden" data-column="right">
                      <DocsCodePanel examples={toolExamples} />
                    </div>
                  ) : null}
                </DocsScrollSection>
              )
            })}
            {operations.map((operation) => {
              const opExamples = buildMcpOperationExamples(operation)
              const inputRows = schemaToParameterRows(operation.inputSchema)
              return (
                <DocsScrollSection
                  key={operation.id}
                  id={operation.id}
                  title={operation.id}
                  depth={3}
                  canonicalHref={
                    pageHref
                      ? `${pageHref}#${encodeURIComponent(operation.id)}`
                      : undefined
                  }
                  examples={opExamples}
                  className="border-line mt-6 scroll-mt-24 border-t pt-6 first:border-t-0 first:pt-0"
                >
                  <div className="min-w-0" data-column="centre">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="text-heading font-mono font-semibold">
                        {operation.id}
                      </h3>
                      <span className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5 font-mono">
                        {operation.route}
                      </span>
                      <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
                        {operation.effect}
                      </span>
                    </div>
                    <p className="text-small mt-2 leading-relaxed">
                      {operation.summary}
                    </p>
                    {operation.cli ? (
                      <p className="text-caption text-fg-muted mt-1 font-mono">
                        CLI: <code>{operation.cli}</code>
                      </p>
                    ) : null}
                    {inputRows.length > 0 ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">Input</h4>
                        <DocsParameterList
                          rows={inputRows}
                          variant="parameter"
                        />
                      </>
                    ) : null}
                  </div>
                  {opExamples.length > 0 ? (
                    <div className="mt-4 min-w-0 xl:hidden" data-column="right">
                      <DocsCodePanel examples={opExamples} />
                    </div>
                  ) : null}
                </DocsScrollSection>
              )
            })}
          </DocsOperationStream>
        )
        break
      }
      case 'openapi': {
        const doc = reference.snapshot.document
        const operations = reference.snapshot.operations
        const resourceSchemas = openApiComponentSchemas(doc)
        const info = record(doc?.info)
        const infoTitle =
          typeof info?.title === 'string' && info.title.trim()
            ? info.title.trim()
            : reference.snapshot.title
        const infoDescription =
          typeof info?.description === 'string' && info.description.trim()
            ? info.description.trim()
            : null
        const serverUrls = Array.isArray(doc?.servers)
          ? doc.servers
              .map((server) => record(server))
              .filter(
                (server) =>
                  typeof server?.url === 'string' &&
                  server.url.trim() !== '' &&
                  (!isLocalDevelopmentUrl(server.url) ||
                    (typeof server.description === 'string' &&
                      /\blocal development\b/i.test(server.description)))
              )
              .map((server) => String(server!.url))
          : []
        const showIntroduction =
          infoDescription !== null || serverUrls.length > 0

        const rawSchemes =
          record(record(doc?.components)?.securitySchemes) ??
          record(doc?.securitySchemes) ??
          {}
        const schemeEntries = Object.entries(rawSchemes).map(
          ([name, rawScheme]) => {
            const scheme = resolveReference(rawScheme, doc) ?? {}
            const typeText =
              typeof scheme.type === 'string'
                ? scheme.scheme
                  ? `${scheme.type} (${String(scheme.scheme)})`
                  : scheme.type
                : 'credential'
            const locationText =
              typeof scheme.in === 'string'
                ? scheme.name
                  ? `${scheme.in} (${String(scheme.name)})`
                  : scheme.in
                : scheme.type === 'http'
                  ? 'header (Authorization)'
                  : 'request'
            return {
              name,
              typeText,
              locationText,
              description:
                typeof scheme.description === 'string'
                  ? scheme.description
                  : '',
            }
          }
        )
        const scopeOperations = new Map<string, string[]>()
        for (const op of operations) {
          for (const scope of op.scopes ?? []) {
            const list = scopeOperations.get(scope) ?? []
            list.push(op.summary || op.operationId)
            scopeOperations.set(scope, list)
          }
        }
        const showAuthentication =
          schemeEntries.length > 0 || scopeOperations.size > 0

        const allSdkMethods = [...sdkMethods, ...openApiDocSdkMethods(doc)]
        const introId = `${idPrefix}introduction`
        const authId = `${idPrefix}authentication`
        const streamIds = [
          ...resourceSchemas.map(([name]) => `object-${name}`),
          ...operations.map((op) => op.operationId),
        ]

        content = (
          <>
            {showIntroduction ? (
              <DocsScrollSection
                id={introId}
                title={infoTitle || 'Introduction'}
                depth={3}
                canonicalHref={pageHref ? `${pageHref}#${introId}` : undefined}
                examples={[]}
                className="mt-5 scroll-mt-24"
              >
                <h3 className="text-heading font-semibold">
                  {infoTitle || 'Introduction'}
                </h3>
                {infoDescription ? (
                  <div className="mt-2">
                    <DocsSectionBody markdown={infoDescription} />
                  </div>
                ) : null}
                {serverUrls.length > 0 ? (
                  <ul className="text-small mt-3 flex flex-col gap-1 font-mono">
                    {serverUrls.map((url) => (
                      <li key={url}>
                        <code>{url}</code>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </DocsScrollSection>
            ) : null}
            {showAuthentication ? (
              <DocsScrollSection
                id={authId}
                title="Authentication"
                depth={3}
                canonicalHref={pageHref ? `${pageHref}#${authId}` : undefined}
                examples={[]}
                className="mt-6 scroll-mt-24"
              >
                <h3 className="text-heading font-semibold">Authentication</h3>
                {schemeEntries.length > 0 ? (
                  <ReferenceTable
                    headings={['Scheme', 'Type', 'Credential location']}
                    rows={schemeEntries.map((entry) => [
                      <code key="name">{entry.name}</code>,
                      entry.typeText,
                      <span key="location">
                        {entry.locationText}
                        {entry.description ? ` — ${entry.description}` : ''}
                      </span>,
                    ])}
                  />
                ) : null}
                {scopeOperations.size > 0 ? (
                  <ReferenceTable
                    headings={['Scope', 'Operations']}
                    rows={[...scopeOperations.entries()].map(([scope, ops]) => [
                      <code key="scope">{scope}</code>,
                      ops.join(', '),
                    ])}
                  />
                ) : null}
              </DocsScrollSection>
            ) : null}
            <DocsOperationStream ids={streamIds}>
              {resourceSchemas.map(([schemaName, resolvedSchema]) => {
                const sectionId = `object-${schemaName}`
                const objectExamples = buildOpenApiResourceExamples(
                  schemaName,
                  resolvedSchema,
                  doc
                )
                const rows = schemaToParameterRows(resolvedSchema, doc, {
                  sortIdFirst: true,
                })
                return (
                  <DocsScrollSection
                    key={sectionId}
                    id={sectionId}
                    title={`The ${schemaName} object`}
                    depth={3}
                    canonicalHref={
                      pageHref
                        ? `${pageHref}#${encodeURIComponent(sectionId)}`
                        : undefined
                    }
                    examples={objectExamples}
                    className="border-line mt-6 scroll-mt-24 border-t pt-6 first:border-t-0 first:pt-0"
                  >
                    <div className="min-w-0" data-column="centre">
                      <h3 className="text-heading font-semibold">
                        The {schemaName} object
                      </h3>
                      {typeof resolvedSchema.description === 'string' &&
                      resolvedSchema.description.trim() ? (
                        <p className="text-small mt-2">
                          {resolvedSchema.description}
                        </p>
                      ) : null}
                      {rows.length > 0 ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Attributes
                          </h4>
                          <DocsParameterList rows={rows} variant="attribute" />
                        </>
                      ) : null}
                    </div>
                    {objectExamples.length > 0 ? (
                      <div
                        className="mt-4 min-w-0 xl:hidden"
                        data-column="right"
                      >
                        <DocsCodePanel examples={objectExamples} />
                      </div>
                    ) : null}
                  </DocsScrollSection>
                )
              })}
              {operations.map((operation) => {
                const pathItem = record(record(doc?.paths)?.[operation.path])
                const docOp = record(pathItem?.[operation.method.toLowerCase()])
                const docDescription =
                  typeof docOp?.description === 'string' &&
                  docOp.description.trim()
                    ? docOp.description.trim()
                    : null
                const descriptionText =
                  (typeof operation.description === 'string' &&
                  operation.description.trim()
                    ? operation.description.trim()
                    : null) ??
                  docDescription ??
                  (typeof operation.summary === 'string' &&
                  operation.summary.trim()
                    ? operation.summary.trim()
                    : null)

                const paramGroups = Array.isArray(operation.parameters)
                  ? openApiParameterGroups(operation.parameters, doc)
                  : []

                const responses = Object.entries(
                  record(operation.responses) ?? {}
                ).map(
                  ([status, response]) =>
                    [status, resolveReference(response, doc)] as const
                )
                const successResponses = responses.filter(([status]) =>
                  /^2/.test(status)
                )
                const errorResponses = responses.filter(([status]) =>
                  /^[45]/.test(status)
                )
                const otherResponses = responses.filter(
                  ([status]) => !/^2/.test(status) && !/^[45]/.test(status)
                )
                const renderResponse = ([
                  status,
                  response,
                ]: (typeof responses)[number]) => (
                  <details
                    key={status}
                    className="border-line mt-2 rounded border p-3"
                    open={/^2/.test(status)}
                  >
                    <summary className="text-small cursor-pointer font-medium">
                      <span
                        className={`text-caption mr-2 inline-block rounded px-1.5 py-0.5 font-mono ${
                          /^2/.test(status)
                            ? 'bg-fg/[0.08]'
                            : /^[45]/.test(status)
                              ? 'bg-bad-soft'
                              : 'bg-fg/[0.05]'
                        }`}
                      >
                        {status}
                      </span>
                      {record(response)?.description
                        ? valueText(record(response)!.description)
                        : ''}
                    </summary>
                    <SchemaContent
                      content={record(response)?.content}
                      document={doc}
                    />
                    {errorsHref &&
                    Array.isArray(record(response)?.['x-error-codes']) ? (
                      <ul>
                        {(record(response)!['x-error-codes'] as unknown[])
                          .filter(
                            (code): code is string => typeof code === 'string'
                          )
                          .map((code) => (
                            <li key={code}>
                              <a
                                className="underline"
                                href={`${errorsHref}#${encodeURIComponent(code)}`}
                              >
                                {code}
                              </a>
                            </li>
                          ))}
                      </ul>
                    ) : null}
                  </details>
                )

                const operationExamples = buildOpenApiOperationExamples(
                  operation,
                  doc,
                  allSdkMethods
                )

                return (
                  <DocsScrollSection
                    key={operation.operationId}
                    id={operation.operationId}
                    title={operation.summary || operation.operationId}
                    depth={3}
                    canonicalHref={
                      pageHref
                        ? `${pageHref}#${encodeURIComponent(operation.operationId)}`
                        : undefined
                    }
                    examples={operationExamples}
                    className="border-line mt-6 scroll-mt-24 border-t pt-6 first:border-t-0 first:pt-0"
                  >
                    <div className="min-w-0" data-column="centre">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="text-heading font-semibold">
                          {operation.summary || operation.operationId}
                        </h3>
                        {operation.deprecated ? (
                          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 line-through">
                            Deprecated
                          </span>
                        ) : null}
                      </div>
                      <p className="text-fg-muted text-caption mt-1 font-mono break-all">
                        <code>
                          {`${operation.method.toUpperCase()} ${operation.path}`}
                        </code>
                      </p>
                      {operation.auth || operation.dataScope ? (
                        <p className="text-fg-muted text-caption mt-1">
                          {[operation.auth, operation.dataScope]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      ) : null}
                      {descriptionText ? (
                        <p className="text-small mt-2">{descriptionText}</p>
                      ) : (
                        <p className="text-fg-muted text-small mt-2">
                          Not documented yet
                        </p>
                      )}
                      {operation.scopes?.length ? (
                        <p className="text-caption mt-2">
                          Required scopes: {operation.scopes.join(', ')}
                        </p>
                      ) : null}
                      {paramGroups.length > 0 ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Parameters
                          </h4>
                          {paramGroups.map((group) => (
                            <div key={group.location} className="mt-2">
                              <h5 className="text-fg-muted text-caption font-medium tracking-wide uppercase">
                                {group.title}
                              </h5>
                              <DocsParameterList
                                rows={group.rows}
                                variant="parameter"
                              />
                            </div>
                          ))}
                        </>
                      ) : null}
                      {operation.requestBody ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Request
                          </h4>
                          <SchemaContent
                            content={
                              resolveReference(operation.requestBody, doc)
                                ?.content
                            }
                            document={doc}
                            variant="parameter"
                          />
                        </>
                      ) : null}
                      {successResponses.length + errorResponses.length > 0 ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Responses
                          </h4>
                          <p className="text-fg-muted text-caption mt-1">
                            {successResponses.length} success
                            {errorResponses.length
                              ? ` · ${errorResponses.length} error cases`
                              : ''}
                          </p>
                          {successResponses.map(renderResponse)}
                          {otherResponses.map(renderResponse)}
                          {errorResponses.length ? (
                            <>
                              <h5 className="text-fg-muted text-caption mt-3 font-medium tracking-wide uppercase">
                                Errors
                              </h5>
                              {errorResponses.map(renderResponse)}
                            </>
                          ) : null}
                        </>
                      ) : null}
                      {operation.errors && operation.errors.length > 0 ? (
                        <>
                          {errorResponses.length === 0 ? (
                            <h5 className="text-fg-muted text-caption mt-3 font-medium tracking-wide uppercase">
                              Errors
                            </h5>
                          ) : null}
                          <ul className="text-small mt-2 flex flex-col gap-1.5">
                            {operation.errors.map((err) => (
                              <li key={err.code}>
                                {errorsHref ? (
                                  <a
                                    className="font-mono underline"
                                    href={`${errorsHref}#${encodeURIComponent(err.code)}`}
                                  >
                                    {err.code}
                                  </a>
                                ) : (
                                  <InlineCode>{err.code}</InlineCode>
                                )}
                                {err.trigger ? (
                                  <span className="text-fg-muted ml-2">
                                    {err.trigger}
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      {operation.sideEffects &&
                      operation.sideEffects.length > 0 ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Side effects
                          </h4>
                          <ul className="text-small mt-1 list-disc pl-5">
                            {operation.sideEffects.map((effect, index) => (
                              <li key={index} className="my-0.5">
                                {effect}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      {Array.isArray(operation.security) &&
                      operation.security.length ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Authentication
                          </h4>
                          <ul className="text-small mt-2">
                            {operation.security.map((security, index) => (
                              <li key={index}>
                                {Object.entries(record(security) ?? {})
                                  .map(
                                    ([scheme, scopes]) =>
                                      `${scheme}${Array.isArray(scopes) && scopes.length ? ` (scopes: ${scopes.join(', ')})` : ''}`
                                  )
                                  .join(' + ') || 'Anonymous access'}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                    </div>
                    <div className="mt-4 min-w-0 xl:hidden" data-column="right">
                      <DocsCodePanel examples={operationExamples} />
                    </div>
                  </DocsScrollSection>
                )
              })}
            </DocsOperationStream>
            {doc ? <DocsApiExplorer document={doc} /> : null}
          </>
        )
        break
      }
      case 'config':
        content = reference.snapshot.schemas.map((schema) => (
          <section key={schema.name} className="mt-5">
            <h3 className="font-medium">{schema.name}</h3>
            {schema.description ? (
              <p className="text-small text-fg-muted mt-1">
                {schema.description}
              </p>
            ) : null}
            <DocsParameterList
              variant="parameter"
              rows={schema.properties.map((property) => ({
                name: property.key,
                type: property.type,
                required: property.required === true,
                defaultValue:
                  property.default !== undefined
                    ? valueText(property.default)
                    : null,
                description: [
                  property.description ?? '',
                  property.scope ? `Scope: ${property.scope}.` : '',
                ]
                  .filter(Boolean)
                  .join(' '),
                values: [],
                nullable: false,
                expandable: false,
                depth: 0,
                ...(property.secret ? { secret: true } : {}),
              }))}
            />
          </section>
        ))
        break
      case 'schema': {
        const models = reference.snapshot.models
        content = (
          <DocsOperationStream ids={models.map((model) => model.name)}>
            {models.map((model) => {
              const modelExamples = buildDataModelExamples(model)
              const sortedFields = [...model.fields].sort((a, b) => {
                if (a.name === 'id' && b.name !== 'id') return -1
                if (b.name === 'id' && a.name !== 'id') return 1
                return a.name.localeCompare(b.name)
              })
              const fieldRows: DocsParameterRow[] = sortedFields.map(
                (field) => ({
                  name: field.name,
                  type:
                    field.list && !field.type.endsWith('[]')
                      ? `${field.type}[]`
                      : field.type,
                  required: field.required === true,
                  defaultValue:
                    field.default !== undefined && field.default !== null
                      ? valueText(field.default)
                      : null,
                  description: field.description ?? '',
                  values: [],
                  nullable: field.nullable === true,
                  expandable: false,
                  depth: 0,
                  ...(field.secondary ? { secondary: true } : {}),
                  ...(field.secret ? { secret: true } : {}),
                  ...(field.pii ? { pii: true } : {}),
                  ...(field.constraints !== undefined
                    ? { constraints: valueText(field.constraints) }
                    : {}),
                })
              )
              const indexLabels = (model.indexes ?? []).map((idx) =>
                typeof idx === 'string'
                  ? idx
                  : `${idx.kind}(${idx.fields.join(', ')})`
              )
              return (
                <DocsScrollSection
                  key={model.name}
                  id={model.name}
                  title={`The ${model.name} entity`}
                  depth={3}
                  canonicalHref={
                    pageHref
                      ? `${pageHref}#${encodeURIComponent(model.name)}`
                      : undefined
                  }
                  examples={modelExamples}
                  className="border-line mt-6 scroll-mt-24 border-t pt-6 first:border-t-0 first:pt-0"
                >
                  <div className="min-w-0" data-column="centre">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="text-heading font-semibold">
                        {model.name}
                      </h3>
                      {model.table ? (
                        <code className="bg-fg/[0.06] text-fg-muted text-caption rounded px-1.5 py-0.5 font-mono">
                          {model.table}
                        </code>
                      ) : null}
                      {model.owner ? (
                        <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
                          {model.owner}
                        </span>
                      ) : null}
                    </div>
                    {model.description ? (
                      <p className="text-small mt-2 leading-relaxed">
                        {model.description}
                      </p>
                    ) : null}
                    <h4 className="text-small mt-4 font-medium">Attributes</h4>
                    <DocsParameterList rows={fieldRows} variant="attribute" />
                    {model.relations && model.relations.length > 0 ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">
                          Relations
                        </h4>
                        <ReferenceTable
                          headings={['Field', 'Target', 'On delete']}
                          rows={model.relations.map((rel) => [
                            <code key="field">{rel.field}</code>,
                            <code key="target">{rel.target}</code>,
                            rel.onDelete ?? '—',
                          ])}
                        />
                      </>
                    ) : null}
                    {indexLabels.length > 0 ||
                    (model.constraints && model.constraints.length > 0) ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">
                          Indexes &amp; Constraints
                        </h4>
                        <ul className="text-small mt-2 list-disc pl-5 font-mono">
                          {indexLabels.map((idx, index) => (
                            <li key={`idx-${index}`}>{idx}</li>
                          ))}
                          {(model.constraints ?? []).map(
                            (constraint, index) => (
                              <li key={`con-${index}`}>{constraint}</li>
                            )
                          )}
                        </ul>
                      </>
                    ) : null}
                    {model.dataHandling ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">
                          What we store
                        </h4>
                        <p className="text-small mt-1 leading-relaxed">
                          {model.dataHandling}
                        </p>
                      </>
                    ) : null}
                    {model.source ? (
                      <DocsBuiltDisclosure
                        summary="Under the hood"
                        className="border-line mt-4 rounded border px-3 py-2"
                        summaryClassName="text-fg-muted text-caption cursor-pointer font-medium"
                      >
                        <p className="text-caption mt-2 font-mono">
                          {model.source}
                        </p>
                      </DocsBuiltDisclosure>
                    ) : null}
                  </div>
                  {modelExamples.length > 0 ? (
                    <div className="mt-4 min-w-0 xl:hidden" data-column="right">
                      <DocsCodePanel examples={modelExamples} />
                    </div>
                  ) : null}
                </DocsScrollSection>
              )
            })}
          </DocsOperationStream>
        )
        break
      }
      case 'typedoc': {
        const symbols = reference.snapshot.symbols
        content = (
          <>
            {reference.snapshot.package ? (
              <p className="text-fg-muted text-caption mb-3 font-mono">
                {reference.snapshot.package}
              </p>
            ) : null}
            <DocsOperationStream ids={symbols.map((symbol) => symbol.name)}>
              {symbols.map((symbol) => {
                const symbolExamples = buildTypeDocSymbolExamples(symbol)
                const paramRows: DocsParameterRow[] = (
                  symbol.parameters ?? []
                ).map((param) => ({
                  name: param.name,
                  type: param.type,
                  required: param.required !== false,
                  defaultValue:
                    param.default !== undefined && param.default !== null
                      ? valueText(param.default)
                      : null,
                  description: param.description ?? '',
                  values: [],
                  nullable: param.nullable === true,
                  expandable: false,
                  depth: param.name.includes('.')
                    ? param.name.split('.').length - 1
                    : 0,
                }))
                const returnsObj = record(symbol.returns)
                const returnsType =
                  typeof symbol.returns === 'string'
                    ? symbol.returns
                    : typeof returnsObj?.type === 'string'
                      ? returnsObj.type
                      : null
                const returnsDesc =
                  typeof returnsObj?.description === 'string'
                    ? returnsObj.description
                    : null
                const returnsRows = returnsObj?.fields
                  ? schemaToParameterRows(returnsObj.fields)
                  : []
                const hasRichExamples = Boolean(
                  symbol.examples?.length || returnsObj?.example !== undefined
                )
                return (
                  <DocsScrollSection
                    key={symbol.name}
                    id={symbol.name}
                    title={symbol.name}
                    depth={3}
                    canonicalHref={
                      pageHref
                        ? `${pageHref}#${encodeURIComponent(symbol.name)}`
                        : undefined
                    }
                    examples={symbolExamples}
                    className="border-line mt-6 scroll-mt-24 border-t pt-6 first:border-t-0 first:pt-0"
                  >
                    <div className="min-w-0" data-column="centre">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="font-mono font-medium">
                          {symbol.name}
                          {symbol.kind ? (
                            <span className="text-fg-muted text-caption ml-2 font-medium">
                              {symbol.kind}
                            </span>
                          ) : null}
                        </h3>
                        {symbol.since ? (
                          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5">
                            Available since {symbol.since}
                          </span>
                        ) : null}
                        {symbol.deprecated ? (
                          <span className="border-line text-fg-muted text-caption rounded border px-1.5 py-0.5 line-through">
                            Deprecated
                          </span>
                        ) : null}
                      </div>
                      <pre className="bg-fg/[0.04] text-small mt-2 overflow-x-auto rounded p-3">
                        {symbol.signature}
                      </pre>
                      {symbol.description ? (
                        <p className="text-small mt-2">{symbol.description}</p>
                      ) : (
                        <p className="text-fg-muted text-small mt-2">
                          Not documented yet
                        </p>
                      )}
                      {paramRows.length > 0 ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Parameters
                          </h4>
                          <DocsParameterList
                            rows={paramRows}
                            variant="parameter"
                          />
                        </>
                      ) : null}
                      {returnsType || returnsDesc ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Returns
                          </h4>
                          <p className="text-small mt-1">
                            {returnsType ? (
                              <InlineCode>{returnsType}</InlineCode>
                            ) : null}
                            {returnsDesc ? (
                              <span className="ml-2">{returnsDesc}</span>
                            ) : null}
                          </p>
                          {returnsRows.length > 0 ? (
                            <DocsParameterList
                              rows={returnsRows}
                              variant="attribute"
                            />
                          ) : null}
                        </>
                      ) : null}
                      {symbol.errors && symbol.errors.length > 0 ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Errors
                          </h4>
                          <ul className="text-small mt-2 flex flex-col gap-1.5">
                            {symbol.errors.map((err, index) => (
                              <li key={`${err.code}-${index}`}>
                                <InlineCode>{err.code}</InlineCode>
                                {err.when ? (
                                  <span className="ml-2">{err.when}</span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                      {symbol.source ? (
                        <DocsBuiltDisclosure
                          summary="Under the hood"
                          className="border-line mt-4 rounded border px-3 py-2"
                          summaryClassName="text-fg-muted text-caption cursor-pointer font-medium"
                        >
                          <p className="text-caption mt-2 font-mono">
                            {symbol.source}
                          </p>
                        </DocsBuiltDisclosure>
                      ) : null}
                    </div>
                    {hasRichExamples ? (
                      <div
                        className="mt-4 min-w-0 xl:hidden"
                        data-column="right"
                      >
                        <DocsCodePanel examples={symbolExamples} />
                      </div>
                    ) : null}
                  </DocsScrollSection>
                )
              })}
            </DocsOperationStream>
          </>
        )
        break
      }
      case 'cli': {
        const commands = reference.snapshot.commands
        content = (
          <DocsOperationStream ids={commands.map((command) => command.name)}>
            {commands.map((command) => {
              const cmdExamples = buildCliCommandExamples(
                reference.snapshot.bin,
                command
              )
              const inlineExamples = command.examples?.length
                ? cmdExamples
                : cmdExamples.map((example) => ({
                    ...example,
                    response: undefined,
                  }))
              return (
                <DocsScrollSection
                  key={command.name}
                  id={command.name}
                  title={
                    reference.snapshot.bin
                      ? `${reference.snapshot.bin} ${command.name}`
                      : command.name
                  }
                  depth={3}
                  canonicalHref={
                    pageHref
                      ? `${pageHref}#${encodeURIComponent(command.name)}`
                      : undefined
                  }
                  examples={cmdExamples}
                  className="border-line mt-6 scroll-mt-24 border-t pt-6 first:border-t-0 first:pt-0"
                >
                  <div className="min-w-0" data-column="centre">
                    <h3 className="font-mono font-medium">
                      {reference.snapshot.bin} {command.name}
                    </h3>
                    {command.usage ? (
                      <pre className="bg-fg/[0.04] text-small mt-2 overflow-x-auto rounded p-2.5 font-mono">
                        {command.usage}
                      </pre>
                    ) : null}
                    {command.description ? (
                      <p className="text-small mt-2">{command.description}</p>
                    ) : (
                      <p className="text-fg-muted text-small mt-2">
                        Not documented yet
                      </p>
                    )}
                    {command.args ? (
                      <>
                        <h4 className="text-small mt-3 font-medium">
                          Arguments
                        </h4>
                        <CommandFields fields={command.args} />
                      </>
                    ) : null}
                    {command.options ? (
                      <>
                        <h4 className="text-small mt-3 font-medium">Options</h4>
                        <CommandFields fields={command.options} />
                      </>
                    ) : null}
                    {command.env && command.env.length > 0 ? (
                      <>
                        <h4 className="text-small mt-3 font-medium">
                          Environment
                        </h4>
                        <DocsParameterList
                          variant="parameter"
                          rows={command.env.map((entry) => ({
                            name: entry.name,
                            type: 'string',
                            required: entry.required === true,
                            defaultValue: null,
                            description: entry.description ?? '',
                            values: [],
                            nullable: false,
                            expandable: false,
                            depth: 0,
                          }))}
                        />
                      </>
                    ) : null}
                    {command.exitCodes && command.exitCodes.length > 0 ? (
                      <>
                        <h4 className="text-small mt-3 font-medium">
                          Exit codes
                        </h4>
                        <ReferenceTable
                          headings={['Code', 'Meaning']}
                          rows={command.exitCodes.map((row) => [
                            <code key="code">{row.code}</code>,
                            row.meaning,
                          ])}
                        />
                      </>
                    ) : null}
                    <SampleBlock label="Output" value={command.output} />
                  </div>
                  {command.examples?.length ? (
                    <div className="mt-4 min-w-0 xl:hidden" data-column="right">
                      <DocsCodePanel examples={inlineExamples} />
                    </div>
                  ) : null}
                </DocsScrollSection>
              )
            })}
          </DocsOperationStream>
        )
        break
      }
      case 'job-registry':
        content = reference.snapshot.jobs.map((job) => (
          <section key={job.name} className="mt-5">
            <h3 className="font-mono font-medium">{job.name}</h3>
            {job.description ? (
              <p className="text-small mt-2">{job.description}</p>
            ) : (
              <p className="text-fg-muted text-small mt-2">
                Not documented yet
              </p>
            )}
            {job.schedule ? (
              <p className="text-caption mt-2 font-mono">{job.schedule}</p>
            ) : null}
            <PropertyTable schema={job.payload} />
          </section>
        ))
        break
      case 'storybook': {
        const storybook = storybookBaseUrl()
        content = (
          <>
            {storybook ? (
              <p className="text-fg-muted text-small mb-3">
                Browsable variants live in the project{' '}
                <a
                  href={storybook}
                  className="focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  Storybook
                </a>
                .
              </p>
            ) : null}
            {reference.snapshot.components.map((component) => (
              <section key={component.name} className="mt-5">
                <h3 className="font-medium">{component.name}</h3>
                <ul className="divide-line mt-2 divide-y">
                  {component.stories.map((story) => (
                    <li key={story.name} className="py-2">
                      <p className="text-small font-medium">
                        {story.name}
                        {story.description ? (
                          <span className="text-fg-muted font-normal">
                            {' · '}
                            {story.description}
                          </span>
                        ) : null}
                      </p>
                      {story.props !== undefined ? (
                        <div className="mt-1">
                          <PropertyTable schema={story.props} />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )
        break
      }
    }
  }
  return (
    <div data-renderer-version={DOCS_REFERENCE_RENDERER_VERSION}>{content}</div>
  )
}

// ---------------------------------------------------------------------------
// Authored reference pages: the endpoint and object article (D10)

function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code className="bg-fg/[0.06] rounded px-1.5 py-0.5 font-mono text-[0.85em] break-words">
      {children}
    </code>
  )
}

/**
 * The small method and path line under an endpoint page's title (never the
 * title). A page with several operations lists each, with the menu's anchor.
 */
export function DocsEndpointCall({ lede }: { lede: DocsEndpointLede | null }) {
  if (!lede?.operations.length) return null
  return (
    <ul
      className="text-small mt-2 flex min-w-0 flex-col gap-0.5 font-mono"
      data-testid="docs-endpoint-call"
    >
      {lede.operations.map((operation) => (
        <li
          key={operation.anchor}
          id={operation.anchor}
          className="min-w-0 scroll-mt-24 break-all"
        >
          <span className="text-fg-muted mr-2 font-semibold uppercase">
            {operation.method}
          </span>
          {operation.path}
        </li>
      ))}
    </ul>
  )
}

/** Who can call an endpoint and which records it reaches, as stored. */
export function DocsEndpointAuth({ lede }: { lede: DocsEndpointLede | null }) {
  if (!lede?.auth && !lede?.dataScope) return null
  return (
    <div className="mt-3 max-w-[68ch]" data-testid="docs-endpoint-auth">
      {lede.auth ? (
        <p className="text-body leading-relaxed">{lede.auth}</p>
      ) : null}
      {lede.dataScope ? (
        <p className="text-fg-muted text-small mt-1 leading-relaxed">
          {lede.dataScope}
        </p>
      ) : null}
    </div>
  )
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="text-fg text-body mt-4 font-semibold">{children}</h3>
}

/**
 * A reader block's fields on an endpoint or object page (D10): parameters
 * grouped Path, Query, Header, Body; Returns per status; Errors with when
 * each happens; Side effects; an object's attributes. Anything else is
 * rendered by `DocsFields` as before.
 */
export function DocsReferenceFields(props: ComponentProps<typeof DocsFields>) {
  const { fields, kind, omit = [], only } = props
  const included = (name: string) =>
    name in fields &&
    !isEmptyDocsValue(fields[name]) &&
    !omit.includes(name) &&
    (only === undefined || only.includes(name))
  const handled = new Set<string>()
  const parts: ReactNode[] = []
  if (kind === 'endpoint') {
    if (included('params') || included('requestBody')) {
      const { groups, bodyText } = docsParameterGroups({
        params: included('params') ? fields.params : undefined,
        requestBody: included('requestBody') ? fields.requestBody : undefined,
      })
      if (groups.length > 0 || bodyText) {
        handled.add('params')
        handled.add('requestBody')
        parts.push(
          <div key="parameters" data-testid="docs-parameters">
            {groups.map((group) => (
              <div key={group.location}>
                {group.title ? <SubHeading>{group.title}</SubHeading> : null}
                <DocsParameterList rows={group.rows} />
              </div>
            ))}
            {bodyText ? (
              <>
                <SubHeading>Body</SubHeading>
                <p className="text-small mt-2 leading-relaxed">{bodyText}</p>
              </>
            ) : null}
          </div>
        )
      }
    }
    if (included('responses')) {
      const responses = docsResponseRows(fields.responses)
      if (responses.length > 0) {
        handled.add('responses')
        parts.push(
          <ul
            key="responses"
            className="mt-3 flex flex-col gap-4"
            data-testid="docs-returns"
          >
            {responses.map((response) => (
              <li key={response.status} className="min-w-0">
                <p className="text-small">
                  <span className="bg-fg/[0.06] text-caption mr-2 rounded px-1.5 py-0.5 font-mono">
                    {response.status}
                  </span>
                  {response.description}
                </p>
                <DocsParameterList rows={response.rows} variant="attribute" />
              </li>
            ))}
          </ul>
        )
      }
    }
    if (included('errors')) {
      const errors = docsErrorRows(fields.errors)
      if (errors.length > 0) {
        handled.add('errors')
        parts.push(
          <ul
            key="errors"
            className="text-small mt-3 flex flex-col gap-2"
            data-testid="docs-errors"
          >
            {errors.map((error, index) =>
              error.code ? (
                <li key={index} className="min-w-0">
                  <InlineCode>{error.code}</InlineCode>
                  {error.when ? (
                    <span className="ml-2">{error.when}</span>
                  ) : null}
                </li>
              ) : (
                <li key={index} className="min-w-0">
                  {error.when}
                </li>
              )
            )}
          </ul>
        )
      }
    }
    if (included('sideEffects') && Array.isArray(fields.sideEffects)) {
      handled.add('sideEffects')
      parts.push(
        <ul
          key="side-effects"
          className="text-small mt-3 list-disc pl-5"
          data-testid="docs-side-effects"
        >
          {fields.sideEffects.map((effect, index) => (
            <li key={index} className="my-0.5">
              {typeof effect === 'string' ? effect : JSON.stringify(effect)}
            </li>
          ))}
        </ul>
      )
    }
  }
  if (kind === 'data-model' && included('fields')) {
    const rows = docsParameterRows(fields.fields)
    if (rows.length > 0) {
      handled.add('fields')
      parts.push(
        <div key="attributes" data-testid="docs-attributes">
          <DocsParameterList rows={rows} variant="attribute" />
        </div>
      )
    }
  }
  const rest = Object.keys(fields).filter(
    (name) => !handled.has(name) && (only === undefined || only.includes(name))
  )
  return (
    <>
      {parts.length > 0 ? <div className="mt-3">{parts}</div> : null}
      {rest.some((name) => !omit.includes(name)) ? (
        <DocsFields {...props} only={rest} />
      ) : null}
    </>
  )
}

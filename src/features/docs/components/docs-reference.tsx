import type { ComponentProps, ReactNode } from 'react'
import {
  referenceSnapshotSchema,
  type DocsPageDetail,
  type DocsSection,
  type OpenApiOperationSnapshot,
} from '@876/projects/contracts'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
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
import { DocsOperationStream } from './docs-operation-stream.js'
import { DocsScrollSection } from './docs-scroll-context.js'
import { DocsSectionBody } from './docs-section-body.js'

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

function SchemaContent({
  content,
  document,
}: {
  content: unknown
  document?: unknown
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
        return (
          <div key={mediaType}>
            <h5 className="text-caption mt-3 font-mono">{mediaType}</h5>
            <PropertyTable schema={mediaBody.schema} document={document} />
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
 * Builds code-panel examples for one MCP tool from its input/output schemas
 * (spec §3.1 #6, §5.3).
 */
export function buildMcpToolExamples(tool: {
  name: string
  inputSchema?: unknown
  outputSchema?: unknown
}): DocsPanelExample[] {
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
  const outRec = record(tool.outputSchema)
  const rawOutput =
    outRec?.example !== undefined
      ? outRec.example
      : Array.isArray(outRec?.examples) && outRec.examples.length > 0
        ? outRec.examples[0]
        : record(outRec?.properties)
          ? buildSchemaSample(tool.outputSchema)
          : undefined
  const response =
    rawOutput !== undefined
      ? typeof rawOutput === 'string'
        ? rawOutput
        : JSON.stringify(rawOutput, null, 2)
      : undefined
  return rawExamples.slice(0, 10).map((example, index) => ({
    language: 'json',
    title: rawExamples.length === 1 ? 'Examples' : `Example ${index + 1}`,
    code:
      typeof example === 'string' ? example : JSON.stringify(example, null, 2),
    call: tool.name,
    ...(response ? { response } : {}),
  }))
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

function parametersToSchema(
  parameters: readonly unknown[],
  document: unknown
): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const rawParam of parameters) {
    const item = resolveReference(rawParam, document) ?? {}
    const name = typeof item.name === 'string' ? item.name : null
    if (!name) continue
    const schema = resolveReference(item.schema, document) ?? { type: 'string' }
    const descriptionParts: string[] = []
    if (typeof item.description === 'string' && item.description.trim())
      descriptionParts.push(item.description.trim())
    else if (
      typeof schema.description === 'string' &&
      schema.description.trim()
    )
      descriptionParts.push(schema.description.trim())
    if (typeof item.in === 'string' && item.in.trim())
      descriptionParts.push(`Location: ${item.in.trim()}.`)
    properties[name] = {
      ...schema,
      ...(descriptionParts.length > 0
        ? { description: descriptionParts.join(' ') }
        : {}),
    }
    if (item.required === true) required.push(name)
  }
  return { type: 'object', properties, required }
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

/**
 * Initial code-panel examples from a page's generated `openapi` or
 * `mcp-tool-registry` snapshot so the server render shows the first
 * operation's code without JS (spec §5.3).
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
      if (operations.length === 0) continue
      if (openApiHasIntroOrAuth(doc, operations)) return []
      return buildOpenApiOperationExamples(
        operations[0]!,
        doc,
        openApiDocSdkMethods(doc)
      )
    }
    if (parsed.data.rendererKey === 'mcp-tool-registry') {
      const first = parsed.data.snapshot.tools[0]
      if (!first) continue
      return buildMcpToolExamples(first)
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
      parsed.data.snapshot.operations.length > 0
    )
      return true
    if (
      parsed.data.rendererKey === 'mcp-tool-registry' &&
      parsed.data.snapshot.tools.some(
        (tool) => buildMcpToolExamples(tool).length > 0
      )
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
      <ProjectsNotice
        title="This generated reference is malformed and cannot be rendered."
        tone="error"
      >
        <p className="text-fg-muted mt-1">
          The stored snapshot for section “{generated.rendererKey}” failed
          validation. This is a data corruption signal, not an empty reference:
          regenerate the section from a verified source snapshot.
        </p>
      </ProjectsNotice>
    )
  }
  if (parsed) {
    const reference = parsed
    switch (reference.rendererKey) {
      case 'error-catalog': {
        const entries = reference.snapshot.errors
        const documented = entries.filter(
          (entry) =>
            entry.annotation?.meaning &&
            entry.annotation.trigger &&
            entry.annotation.recovery
        ).length
        content = (
          <div>
            <p className="text-fg-muted text-caption">
              {entries.length} errors · {documented} documented ·{' '}
              {entries.length - documented} need descriptions
            </p>
            {[...new Set(entries.map((entry) => entry.domain))]
              .sort()
              .map((domain) => (
                <section key={domain} className="mt-6">
                  <h3 className="text-fg font-medium">{domain}</h3>
                  {entries
                    .filter((entry) => entry.domain === domain)
                    .map((entry) => (
                      <section
                        key={entry.code}
                        id={entry.code}
                        className="border-line mt-4 border-t pt-4"
                      >
                        <h4 className="text-small font-mono">
                          <a href={`#${encodeURIComponent(entry.code)}`}>
                            {entry.code}
                          </a>
                        </h4>
                        <p>{entry.message}</p>
                        {entry.renamedTo ? (
                          <p>
                            Replaced by{' '}
                            {entries.some(
                              (candidate) => candidate.code === entry.renamedTo
                            ) ? (
                              <a
                                className="underline"
                                href={`#${encodeURIComponent(entry.renamedTo)}`}
                              >
                                {entry.renamedTo}
                              </a>
                            ) : (
                              <code>{entry.renamedTo}</code>
                            )}
                            .
                          </p>
                        ) : null}
                        <p className="text-fg-muted text-caption">
                          {entry.status ?? 'No HTTP status'} · {entry.state}
                          {entry.retryable === null
                            ? ''
                            : entry.retryable
                              ? ' · Retryable'
                              : ' · Not retryable'}
                        </p>
                        {entry.annotation?.meaning ? (
                          <p className="mt-2">{entry.annotation.meaning}</p>
                        ) : null}
                        {entry.annotationProvenance?.origin ===
                          'agent-inferred' &&
                        entry.annotationProvenance.reviewState !==
                          'reviewed' ? (
                          <p className="text-fg-muted text-caption">Inferred</p>
                        ) : null}
                        {entry.annotation?.trigger ? (
                          <p className="mt-2">
                            Trigger: {entry.annotation.trigger}
                          </p>
                        ) : null}
                        <p className="mt-2">
                          {entry.annotation?.recovery
                            ? `Recovery: ${entry.annotation.recovery}`
                            : 'Needs a recovery description.'}
                        </p>
                        {entry.annotation?.notes ? (
                          <p className="text-fg-muted mt-2">
                            {entry.annotation.notes}
                          </p>
                        ) : null}
                      </section>
                    ))}
                </section>
              ))}
          </div>
        )
        break
      }
      case 'mcp-tool-registry': {
        const tools = reference.snapshot.tools
        content = (
          <DocsOperationStream ids={tools.map((tool) => tool.name)}>
            {tools.map((tool) => {
              const toolExamples = buildMcpToolExamples(tool)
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
                    <PropertyTable schema={tool.inputSchema} />
                    {tool.outputSchema ? (
                      <>
                        <h4 className="text-small mt-4 font-medium">Output</h4>
                        <PropertyTable schema={tool.outputSchema} />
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
          </DocsOperationStream>
        )
        break
      }
      case 'openapi': {
        const doc = reference.snapshot.document
        const operations = reference.snapshot.operations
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
            <DocsOperationStream ids={operations.map((op) => op.operationId)}>
              {operations.map((operation) => {
                const pathItem = record(record(doc?.paths)?.[operation.path])
                const docOp = record(pathItem?.[operation.method.toLowerCase()])
                const docDescription =
                  typeof docOp?.description === 'string' &&
                  docOp.description.trim()
                    ? docOp.description.trim()
                    : null
                const descriptionText =
                  docDescription ??
                  (typeof operation.summary === 'string' &&
                  operation.summary.trim()
                    ? operation.summary.trim()
                    : null)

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
                        className={`text-tiny mr-2 inline-block rounded px-1.5 py-0.5 font-mono ${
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
                      <h3 className="text-heading font-semibold">
                        {operation.summary || operation.operationId}
                      </h3>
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
                      {Array.isArray(operation.parameters) &&
                      operation.parameters.length ? (
                        <>
                          <h4 className="text-small mt-4 font-medium">
                            Parameters
                          </h4>
                          <PropertyTable
                            schema={parametersToSchema(
                              operation.parameters,
                              doc
                            )}
                            document={doc}
                          />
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
                    <div
                      className="mt-4 min-w-0 xl:hidden"
                      data-column="right"
                    >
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
            <ReferenceTable
              headings={[
                'Key',
                'Type',
                'Requirement',
                'Default',
                'Description',
              ]}
              rows={schema.properties.map((property) => [
                <code key="key">{property.key}</code>,
                property.type,
                property.required ? 'Required' : 'Optional',
                valueText(property.default),
                property.description,
              ])}
            />
          </section>
        ))
        break
      case 'schema':
        content = reference.snapshot.models.map((model) => (
          <section key={model.name} className="mt-5">
            <h3 className="font-medium">{model.name}</h3>
            <ReferenceTable
              headings={[
                'Field',
                'Type',
                'Requirement',
                'Description',
                'Constraints',
              ]}
              rows={model.fields.map((field) => [
                <code key="name">{field.name}</code>,
                field.type,
                field.required ? 'Required' : 'Optional',
                field.description,
                valueText(field.constraints),
              ])}
            />
          </section>
        ))
        break
      case 'typedoc':
        content = (
          <>
            {reference.snapshot.package ? (
              <p className="text-fg-muted text-caption mb-3 font-mono">
                {reference.snapshot.package}
              </p>
            ) : null}
            {reference.snapshot.symbols.map((symbol) => (
              <section key={symbol.name} className="mt-5">
                <h3 className="font-mono font-medium">
                  {symbol.name}
                  {symbol.kind ? (
                    <span className="text-fg-muted text-caption ml-2 font-medium">
                      {symbol.kind}
                    </span>
                  ) : null}
                </h3>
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
              </section>
            ))}
          </>
        )
        break
      case 'cli':
        content = reference.snapshot.commands.map((command) => (
          <section key={command.name} className="mt-5">
            <h3 className="font-mono font-medium">
              {reference.snapshot.bin} {command.name}
            </h3>
            {command.description ? (
              <p className="text-small mt-2">{command.description}</p>
            ) : (
              <p className="text-fg-muted text-small mt-2">
                Not documented yet
              </p>
            )}
            {command.args ? (
              <>
                <h4 className="text-small mt-3">Arguments</h4>
                <CommandFields fields={command.args} />
              </>
            ) : null}
            {command.options ? (
              <>
                <h4 className="text-small mt-3">Options</h4>
                <CommandFields fields={command.options} />
              </>
            ) : null}
            <SampleBlock label="Output" value={command.output} />
          </section>
        ))
        break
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
 * Stripe's parameter list: one row per parameter or attribute with its name,
 * type, "Required" or "Optional" (parameters) or flags (attributes), the
 * description, the default, and each allowed value with its meaning.
 * Children are indented under their parent. It wraps; it never scrolls
 * sideways.
 */
export function DocsParameterList({
  rows,
  variant = 'parameter',
}: {
  rows: readonly DocsParameterRow[]
  variant?: 'parameter' | 'attribute'
}) {
  if (rows.length === 0) return null
  return (
    <ul
      className="border-line divide-line my-2 min-w-0 divide-y border-y"
      data-testid="docs-parameter-list"
    >
      {rows.map((row, index) => {
        const flags = [
          row.nullable ? 'Nullable' : null,
          row.expandable ? 'Expandable' : null,
        ].filter((flag): flag is string => flag !== null)
        return (
          <li
            key={`${row.name}-${index}`}
            data-depth={row.depth}
            data-parameter={row.name}
            style={
              row.depth > 0
                ? { paddingLeft: `${row.depth * 1.25}rem` }
                : undefined
            }
            className="min-w-0 py-3"
          >
            <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <code className="text-fg text-small font-mono font-semibold break-all">
                {row.name}
              </code>
              {row.type ? (
                <span className="text-fg-muted text-caption font-mono break-all">
                  {row.type}
                </span>
              ) : null}
              {variant === 'parameter' ? (
                <span
                  className={`text-caption ${row.required ? 'text-fg font-medium' : 'text-fg-muted'}`}
                >
                  {row.required ? 'Required' : 'Optional'}
                </span>
              ) : null}
              {flags.map((flag) => (
                <span key={flag} className="text-fg-muted text-caption">
                  {flag}
                </span>
              ))}
            </p>
            {row.description ? (
              <p className="text-small mt-1 leading-relaxed">
                {row.description}
              </p>
            ) : null}
            {row.defaultValue !== null ? (
              <p className="text-fg-muted text-caption mt-1">
                Default: <InlineCode>{row.defaultValue}</InlineCode>
              </p>
            ) : null}
            {row.values.length > 0 ? (
              <div className="mt-2">
                <p className="text-fg-muted text-caption">Possible values</p>
                <ul className="text-small mt-1 flex flex-col gap-1">
                  {row.values.map((value) => (
                    <li key={value.value}>
                      <InlineCode>{value.value}</InlineCode>
                      {value.meaning ? (
                        <span className="text-fg-muted"> {value.meaning}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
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

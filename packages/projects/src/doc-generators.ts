import { z } from 'zod'

import {
  fingerprintJsonContract,
  fingerprintMcpTool,
  fingerprintOpenApiOperation,
} from './fingerprints'

/**
 * M17 generated reference engine. Generators are pure snapshot-to-markdown
 * functions: the snapshot is the source-of-truth contract, the fingerprint
 * decides staleness, and the version forces regeneration when the
 * rendering itself changes. Refresh (API side) updates generated sections
 * in place and never touches authored sections.
 */
export const DOC_GENERATOR_NAMES = ['mcp-tool-registry', 'openapi'] as const
export type DocGeneratorName = (typeof DOC_GENERATOR_NAMES)[number]

export const GENERATOR_OWNER: Record<DocGeneratorName, string> = {
  'mcp-tool-registry': 'generated-tool-registry',
  openapi: 'generated-openapi',
}

export type GeneratedReference = {
  generator: DocGeneratorName
  generatorVersion: string
  fingerprint: string
  fingerprintType: string
  bodyMarkdown: string
}

const mcpToolSnapshotSchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  inputSchema: z.unknown().optional(),
  outputSchema: z.unknown().optional(),
})
export type McpToolSnapshot = z.infer<typeof mcpToolSnapshotSchema>

const mcpRegistrySnapshotSchema = z.strictObject({
  tools: z.array(mcpToolSnapshotSchema),
})
export type McpRegistrySnapshot = z.infer<typeof mcpRegistrySnapshotSchema>

const openApiOperationSnapshotSchema = z.strictObject({
  operationId: z.string().min(1),
  method: z.string().min(1),
  path: z.string().min(1),
  summary: z.string().nullable().optional(),
  scopes: z.array(z.string()).optional(),
})
export type OpenApiOperationSnapshot = z.infer<
  typeof openApiOperationSnapshotSchema
>

const openApiSnapshotSchema = z.strictObject({
  title: z.string().min(1),
  operations: z.array(openApiOperationSnapshotSchema),
})
export type OpenApiSnapshot = z.infer<typeof openApiSnapshotSchema>

export const MCP_TOOL_REGISTRY_GENERATOR_VERSION = '1'
export const OPENAPI_GENERATOR_VERSION = '1'

function firstLine(text: string | null | undefined): string {
  if (!text) return '—'
  const line = text.split('\n')[0]!.trim()
  return line.length > 120 ? `${line.slice(0, 117)}…` : line
}

function escapeTableCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

/** MCP tool registry → reference markdown + registry fingerprint. */
export function generateMcpToolRegistry(
  snapshot: McpRegistrySnapshot
): GeneratedReference {
  const parsed = mcpRegistrySnapshotSchema.parse(snapshot)
  const tools = [...parsed.tools].sort((a, b) => a.name.localeCompare(b.name))
  const registry = fingerprintJsonContract(
    'mcp-tool',
    tools.map((tool) => fingerprintMcpTool(tool).fingerprint)
  )
  const rows = tools.map(
    (tool) =>
      `| \`${tool.name}\` | ${escapeTableCell(firstLine(tool.description))} |`
  )
  const details = tools.map((tool) => {
    const schema = JSON.stringify(
      { input: tool.inputSchema ?? null, output: tool.outputSchema ?? null },
      null,
      2
    )
    return [
      `<details>`,
      `<summary><code>${tool.name}</code></summary>`,
      ``,
      tool.description ?? 'No description.',
      ``,
      '```json',
      schema,
      '```',
      `</details>`,
    ].join('\n')
  })
  const body = [
    `> Generated from the MCP tool registry. Do not edit by hand.`,
    ``,
    `| Tool | Description |`,
    `| --- | --- |`,
    ...rows,
    ``,
    ...details,
  ].join('\n')
  return {
    generator: 'mcp-tool-registry',
    generatorVersion: MCP_TOOL_REGISTRY_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'mcp-tool-registry',
    bodyMarkdown: body,
  }
}

/** HTTP/OpenAPI operations → reference markdown + operations fingerprint. */
export function generateOpenApiReference(
  snapshot: OpenApiSnapshot
): GeneratedReference {
  const parsed = openApiSnapshotSchema.parse(snapshot)
  const operations = [...parsed.operations].sort(
    (a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method)
  )
  const registry = fingerprintJsonContract(
    'openapi-operation',
    operations.map(
      (operation) =>
        fingerprintOpenApiOperation({
          operationId: operation.operationId,
          method: operation.method,
          path: operation.path,
          summary: operation.summary ?? null,
          scopes: operation.scopes ?? [],
        }).fingerprint
    )
  )
  const rows = operations.map(
    (operation) =>
      `| \`${operation.method.toUpperCase()}\` | \`${operation.path}\` | ${escapeTableCell(operation.operationId)} | ${escapeTableCell(firstLine(operation.summary))} |`
  )
  const details = operations.map((operation) => {
    const scopes =
      operation.scopes && operation.scopes.length > 0
        ? ` Scopes: ${operation.scopes.map((scope) => `\`${scope}\``).join(', ')}.`
        : ''
    return [
      `### \`${operation.method.toUpperCase()} ${operation.path}\``,
      ``,
      `${operation.summary ?? operation.operationId}.${scopes}`,
    ].join('\n')
  })
  const body = [
    `> Generated from ${parsed.title}. Do not edit by hand.`,
    ``,
    `| Method | Path | Operation | Summary |`,
    `| --- | --- | --- | --- |`,
    ...rows,
    ``,
    ...details,
  ].join('\n')
  return {
    generator: 'openapi',
    generatorVersion: OPENAPI_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'openapi-operations',
    bodyMarkdown: body,
  }
}

const snapshotByGenerator = {
  'mcp-tool-registry': mcpRegistrySnapshotSchema,
  openapi: openApiSnapshotSchema,
} as const

/** Dispatch snapshots to generators by name; throws on unknown names. */
export function generateReference(
  generator: DocGeneratorName,
  snapshot: unknown
): GeneratedReference {
  const schema = snapshotByGenerator[generator]
  if (!schema) throw new Error(`Unknown Docs generator: ${generator}`)
  if (generator === 'mcp-tool-registry')
    return generateMcpToolRegistry(
      schema.parse(snapshot) as McpRegistrySnapshot
    )
  return generateOpenApiReference(schema.parse(snapshot) as OpenApiSnapshot)
}

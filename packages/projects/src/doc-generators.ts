import { z } from 'zod'

import {
  fingerprintCliCommand,
  fingerprintConfigSchema,
  fingerprintDataModel,
  fingerprintEventPayload,
  fingerprintJsonContract,
  fingerprintMcpTool,
  fingerprintOpenApiOperation,
  fingerprintSdkSignature,
} from './fingerprints'

/**
 * M17 generated reference engine. Generators are pure supplied
 * snapshot-to-markdown functions: the snapshot is the source-of-truth
 * contract, the fingerprint decides staleness, and the version forces
 * regeneration when the rendering itself changes. Generators never collect
 * remote sources; callers supply every snapshot. Refresh (API side) updates
 * generated sections in place and never touches authored sections.
 */
export const DOC_GENERATOR_NAMES = [
  'mcp-tool-registry',
  'openapi',
  'typedoc',
  'cli',
  'config',
  'schema',
  'job-registry',
  'storybook',
] as const
export type DocGeneratorName = (typeof DOC_GENERATOR_NAMES)[number]

export const GENERATOR_OWNER: Record<DocGeneratorName, string> = {
  'mcp-tool-registry': 'generated-tool-registry',
  openapi: 'generated-openapi',
  typedoc: 'generated-typedoc',
  cli: 'generated-cli',
  config: 'generated-schema',
  schema: 'generated-schema',
  'job-registry': 'generated-job-registry',
  storybook: 'generated-storybook',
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
  parameters: z.unknown().optional(),
  requestBody: z.unknown().optional(),
  responses: z.unknown().optional(),
  security: z.unknown().optional(),
})
export type OpenApiOperationSnapshot = z.infer<
  typeof openApiOperationSnapshotSchema
>

const openApiSnapshotSchema = z.strictObject({
  title: z.string().min(1),
  operations: z.array(openApiOperationSnapshotSchema),
})
export type OpenApiSnapshot = z.infer<typeof openApiSnapshotSchema>

const typeDocSymbolSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  kind: z
    .enum([
      'function',
      'class',
      'interface',
      'type',
      'enum',
      'const',
      'variable',
    ])
    .optional(),
  signature: z.string().min(1).max(8000),
  description: z.string().max(5000).nullable().optional(),
})
export type TypeDocSymbolSnapshot = z.infer<typeof typeDocSymbolSnapshotSchema>

const typeDocSnapshotSchema = z.strictObject({
  package: z.string().min(1).max(300).nullable().optional(),
  symbols: z.array(typeDocSymbolSnapshotSchema).max(2000),
})
export type TypeDocSnapshot = z.infer<typeof typeDocSnapshotSchema>

const cliCommandSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  description: z.string().max(5000).nullable().optional(),
  args: z.unknown().optional(),
  options: z.unknown().optional(),
  output: z.unknown().optional(),
})
export type CliCommandSnapshot = z.infer<typeof cliCommandSnapshotSchema>

const cliSnapshotSchema = z.strictObject({
  bin: z.string().min(1).max(120).nullable().optional(),
  commands: z.array(cliCommandSnapshotSchema).max(2000),
})
export type CliSnapshot = z.infer<typeof cliSnapshotSchema>

const configPropertySnapshotSchema = z.strictObject({
  key: z.string().min(1).max(300),
  type: z.string().min(1).max(120),
  required: z.boolean().optional(),
  default: z.unknown().optional(),
  description: z.string().max(2000).nullable().optional(),
})
export type ConfigPropertySnapshot = z.infer<
  typeof configPropertySnapshotSchema
>

const configSchemaSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  description: z.string().max(5000).nullable().optional(),
  properties: z.array(configPropertySnapshotSchema).max(1000),
})
export type ConfigSchemaSnapshot = z.infer<typeof configSchemaSnapshotSchema>

const configSnapshotSchema = z.strictObject({
  schemas: z.array(configSchemaSnapshotSchema).max(500),
})
export type ConfigSnapshot = z.infer<typeof configSnapshotSchema>

const dataFieldSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  type: z.string().min(1).max(300),
  required: z.boolean().optional(),
  constraints: z.unknown().optional(),
  description: z.string().max(2000).nullable().optional(),
})
export type DataFieldSnapshot = z.infer<typeof dataFieldSnapshotSchema>

const dataModelSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  description: z.string().max(5000).nullable().optional(),
  fields: z.array(dataFieldSnapshotSchema).max(1000),
})
export type DataModelSnapshot = z.infer<typeof dataModelSnapshotSchema>

const dataSchemaSnapshotSchema = z.strictObject({
  models: z.array(dataModelSnapshotSchema).max(500),
})
export type DataSchemaSnapshot = z.infer<typeof dataSchemaSnapshotSchema>

const jobSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  description: z.string().max(5000).nullable().optional(),
  payload: z.unknown().optional(),
  schedule: z.string().max(300).nullable().optional(),
})
export type JobSnapshot = z.infer<typeof jobSnapshotSchema>

const jobRegistrySnapshotSchema = z.strictObject({
  jobs: z.array(jobSnapshotSchema).max(2000),
})
export type JobRegistrySnapshot = z.infer<typeof jobRegistrySnapshotSchema>

const storybookStorySnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  description: z.string().max(2000).nullable().optional(),
  props: z.unknown().optional(),
})
export type StorybookStorySnapshot = z.infer<
  typeof storybookStorySnapshotSchema
>

const storybookComponentSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  description: z.string().max(5000).nullable().optional(),
  stories: z.array(storybookStorySnapshotSchema).max(1000),
})
export type StorybookComponentSnapshot = z.infer<
  typeof storybookComponentSnapshotSchema
>

const storybookSnapshotSchema = z.strictObject({
  components: z.array(storybookComponentSnapshotSchema).max(500),
})
export type StorybookSnapshot = z.infer<typeof storybookSnapshotSchema>

export const referenceSnapshotSchema = z.discriminatedUnion('rendererKey', [
  z.strictObject({
    rendererKey: z.literal('mcp-tool-registry'),
    snapshot: mcpRegistrySnapshotSchema,
  }),
  z.strictObject({
    rendererKey: z.literal('openapi'),
    snapshot: openApiSnapshotSchema,
  }),
  z.strictObject({
    rendererKey: z.literal('config'),
    snapshot: configSnapshotSchema,
  }),
  z.strictObject({
    rendererKey: z.literal('schema'),
    snapshot: dataSchemaSnapshotSchema,
  }),
  z.strictObject({
    rendererKey: z.literal('typedoc'),
    snapshot: typeDocSnapshotSchema,
  }),
  z.strictObject({
    rendererKey: z.literal('cli'),
    snapshot: cliSnapshotSchema,
  }),
  z.strictObject({
    rendererKey: z.literal('job-registry'),
    snapshot: jobRegistrySnapshotSchema,
  }),
  z.strictObject({
    rendererKey: z.literal('storybook'),
    snapshot: storybookSnapshotSchema,
  }),
])
export type ReferenceSnapshot = z.infer<typeof referenceSnapshotSchema>

/** Bounded plain text index of structured contract keys and primitive values. */
export function flattenReferenceSnapshot(snapshot: unknown): string {
  const text: string[] = []
  let visited = 0
  function visit(value: unknown, depth: number) {
    if (++visited > 20000 || depth > 32) return
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1)
    } else if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        text.push(key)
        visit(item, depth + 1)
      }
    } else if (value !== undefined && value !== null) text.push(String(value))
  }
  visit(snapshot, 0)
  return text.join(' ').slice(0, 500000)
}

export const MCP_TOOL_REGISTRY_GENERATOR_VERSION = '1'
export const OPENAPI_GENERATOR_VERSION = '2'
export const TYPEDOC_GENERATOR_VERSION = '1'
export const CLI_GENERATOR_VERSION = '1'
export const CONFIG_GENERATOR_VERSION = '1'
export const DATA_SCHEMA_GENERATOR_VERSION = '1'
export const JOB_REGISTRY_GENERATOR_VERSION = '1'
export const STORYBOOK_GENERATOR_VERSION = '1'

function firstLine(text: string | null | undefined): string {
  if (!text) return '—'
  const line = text.split('\n')[0]!.trim()
  return line.length > 120 ? `${line.slice(0, 117)}…` : line
}

function escapeTableCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

function sortByName<T extends { name: string }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => a.name.localeCompare(b.name))
}

function jsonBlock(value: unknown): string {
  return ['```json', JSON.stringify(value, null, 2), '```'].join('\n')
}

/** MCP tool registry → reference markdown + registry fingerprint. */
export function generateMcpToolRegistry(
  snapshot: McpRegistrySnapshot
): GeneratedReference {
  const parsed = mcpRegistrySnapshotSchema.parse(snapshot)
  const tools = sortByName(parsed.tools)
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

/**
 * HTTP/OpenAPI operations → reference markdown + operations fingerprint.
 * Optional contract fields (parameters, request/response schemas, security)
 * join the fingerprint only when supplied, so minimal snapshots keep their
 * existing fingerprints.
 */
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
          ...(operation.parameters !== undefined
            ? { parameters: operation.parameters }
            : null),
          ...(operation.requestBody !== undefined
            ? { requestBody: operation.requestBody }
            : null),
          ...(operation.responses !== undefined
            ? { responses: operation.responses }
            : null),
          ...(operation.security !== undefined
            ? { security: operation.security }
            : null),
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
    const blocks = [
      `### \`${operation.method.toUpperCase()} ${operation.path}\``,
      ``,
      `${operation.summary ?? operation.operationId}.${scopes}`,
    ]
    if (operation.parameters !== undefined)
      blocks.push('', 'Parameters:', '', jsonBlock(operation.parameters))
    if (operation.requestBody !== undefined)
      blocks.push('', 'Request body:', '', jsonBlock(operation.requestBody))
    if (operation.responses !== undefined)
      blocks.push('', 'Responses:', '', jsonBlock(operation.responses))
    if (operation.security !== undefined)
      blocks.push('', 'Security:', '', jsonBlock(operation.security))
    return blocks.join('\n')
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

/** SDK/TypeDoc symbols → reference markdown + signatures fingerprint. */
export function generateTypeDocReference(
  snapshot: TypeDocSnapshot
): GeneratedReference {
  const parsed = typeDocSnapshotSchema.parse(snapshot)
  const symbols = sortByName(parsed.symbols)
  const registry = fingerprintJsonContract(
    'sdk-signature',
    symbols.map(
      (symbol) =>
        fingerprintSdkSignature(
          [symbol.kind ?? 'symbol', symbol.name, symbol.signature].join('\n')
        ).fingerprint
    )
  )
  const source =
    parsed.package && parsed.package.length > 0
      ? `the \`${parsed.package}\` SDK`
      : 'the SDK'
  const rows = symbols.map(
    (symbol) =>
      `| \`${symbol.name}\` | ${escapeTableCell(symbol.kind ?? '—')} | ${escapeTableCell(firstLine(symbol.description))} |`
  )
  const details = symbols.map((symbol) =>
    [
      `<details>`,
      `<summary><code>${symbol.name}</code></summary>`,
      ``,
      symbol.description ?? 'No description.',
      ``,
      '```ts',
      symbol.signature,
      '```',
      `</details>`,
    ].join('\n')
  )
  const body = [
    `> Generated from ${source}. Do not edit by hand.`,
    ``,
    `| Symbol | Kind | Summary |`,
    `| --- | --- | --- |`,
    ...rows,
    ``,
    ...details,
  ].join('\n')
  return {
    generator: 'typedoc',
    generatorVersion: TYPEDOC_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'typedoc-symbols',
    bodyMarkdown: body,
  }
}

/** CLI commands → reference markdown + commands fingerprint. */
export function generateCliReference(
  snapshot: CliSnapshot
): GeneratedReference {
  const parsed = cliSnapshotSchema.parse(snapshot)
  const commands = sortByName(parsed.commands)
  const registry = fingerprintJsonContract(
    'cli-command',
    commands.map((command) => fingerprintCliCommand(command).fingerprint)
  )
  const source =
    parsed.bin && parsed.bin.length > 0
      ? `the \`${parsed.bin}\` CLI`
      : 'the CLI'
  const rows = commands.map(
    (command) =>
      `| \`${command.name}\` | ${escapeTableCell(firstLine(command.description))} |`
  )
  const details = commands.map((command) => {
    const blocks = [
      `### \`${command.name}\``,
      ``,
      command.description ?? 'No description.',
    ]
    if (command.args !== undefined)
      blocks.push('', 'Arguments:', '', jsonBlock(command.args))
    if (command.options !== undefined)
      blocks.push('', 'Options:', '', jsonBlock(command.options))
    if (command.output !== undefined)
      blocks.push('', 'Output:', '', jsonBlock(command.output))
    return blocks.join('\n')
  })
  const body = [
    `> Generated from ${source}. Do not edit by hand.`,
    ``,
    `| Command | Description |`,
    `| --- | --- |`,
    ...rows,
    ``,
    ...details,
  ].join('\n')
  return {
    generator: 'cli',
    generatorVersion: CLI_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'cli-commands',
    bodyMarkdown: body,
  }
}

function sortConfigProperties(
  properties: ConfigSchemaSnapshot['properties']
): Array<Record<string, unknown>> {
  return [...properties]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((property) => ({
      key: property.key,
      type: property.type,
      required: property.required ?? null,
      default: property.default ?? null,
      description: property.description ?? null,
    }))
}

/** Config schemas → reference markdown + schemas fingerprint. */
export function generateConfigReference(
  snapshot: ConfigSnapshot
): GeneratedReference {
  const parsed = configSnapshotSchema.parse(snapshot)
  const schemas = sortByName(parsed.schemas)
  const registry = fingerprintJsonContract(
    'config-schema',
    schemas.map(
      (schema) =>
        fingerprintConfigSchema({
          name: schema.name,
          description: schema.description ?? null,
          properties: sortConfigProperties(schema.properties),
        }).fingerprint
    )
  )
  const sections = schemas.map((schema) => {
    const rows = [...schema.properties]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map(
        (property) =>
          `| \`${property.key}\` | ${escapeTableCell(property.type)} | ${property.required === true ? 'yes' : property.required === false ? 'no' : '—'} | ${escapeTableCell(property.default === undefined ? '—' : JSON.stringify(property.default))} |`
      )
    return [
      `### \`${schema.name}\``,
      ``,
      schema.description ?? 'No description.',
      ``,
      `| Key | Type | Required | Default |`,
      `| --- | --- | --- | --- |`,
      ...rows,
    ].join('\n')
  })
  const body = [
    `> Generated from config schemas. Do not edit by hand.`,
    ``,
    ...sections,
  ].join('\n')
  return {
    generator: 'config',
    generatorVersion: CONFIG_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'config-schemas',
    bodyMarkdown: body,
  }
}

function sortDataFields(
  fields: DataModelSnapshot['fields']
): Array<Record<string, unknown>> {
  return [...fields]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((field) => ({
      name: field.name,
      type: field.type,
      required: field.required ?? null,
      constraints: field.constraints ?? null,
      description: field.description ?? null,
    }))
}

/** Data schemas → reference markdown + models fingerprint. */
export function generateDataSchemaReference(
  snapshot: DataSchemaSnapshot
): GeneratedReference {
  const parsed = dataSchemaSnapshotSchema.parse(snapshot)
  const models = sortByName(parsed.models)
  const registry = fingerprintJsonContract(
    'data-model',
    models.map(
      (model) =>
        fingerprintDataModel({
          name: model.name,
          description: model.description ?? null,
          fields: sortDataFields(model.fields),
        }).fingerprint
    )
  )
  const sections = models.map((model) => {
    const rows = [...model.fields]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (field) =>
          `| \`${field.name}\` | ${escapeTableCell(field.type)} | ${field.required === true ? 'yes' : field.required === false ? 'no' : '—'} |`
      )
    return [
      `### \`${model.name}\``,
      ``,
      model.description ?? 'No description.',
      ``,
      `| Field | Type | Required |`,
      `| --- | --- | --- |`,
      ...rows,
    ].join('\n')
  })
  const body = [
    `> Generated from data schemas. Do not edit by hand.`,
    ``,
    ...sections,
  ].join('\n')
  return {
    generator: 'schema',
    generatorVersion: DATA_SCHEMA_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'data-schemas',
    bodyMarkdown: body,
  }
}

/** Jobs/events → reference markdown + payloads fingerprint. */
export function generateJobRegistryReference(
  snapshot: JobRegistrySnapshot
): GeneratedReference {
  const parsed = jobRegistrySnapshotSchema.parse(snapshot)
  const jobs = sortByName(parsed.jobs)
  const registry = fingerprintJsonContract(
    'event-payload',
    jobs.map(
      (job) =>
        fingerprintEventPayload({
          name: job.name,
          description: job.description ?? null,
          payload: job.payload ?? null,
          schedule: job.schedule ?? null,
        }).fingerprint
    )
  )
  const rows = jobs.map(
    (job) =>
      `| \`${job.name}\` | ${escapeTableCell(job.schedule ?? '—')} | ${escapeTableCell(firstLine(job.description))} |`
  )
  const details = jobs.map((job) => {
    const blocks = [
      `### \`${job.name}\``,
      ``,
      job.description ?? 'No description.',
    ]
    if (job.schedule != null && job.schedule.length > 0)
      blocks.push('', `Schedule: \`${job.schedule}\`.`)
    if (job.payload !== undefined)
      blocks.push('', 'Payload:', '', jsonBlock(job.payload))
    return blocks.join('\n')
  })
  const body = [
    `> Generated from the job registry. Do not edit by hand.`,
    ``,
    `| Job | Schedule | Summary |`,
    `| --- | --- | --- |`,
    ...rows,
    ``,
    ...details,
  ].join('\n')
  return {
    generator: 'job-registry',
    generatorVersion: JOB_REGISTRY_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'job-registry',
    bodyMarkdown: body,
  }
}

function sortStorybookStories(
  stories: StorybookComponentSnapshot['stories']
): Array<Record<string, unknown>> {
  return [...stories]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((story) => ({
      name: story.name,
      description: story.description ?? null,
      props: story.props ?? null,
    }))
}

/**
 * Storybook stories → reference markdown + stories fingerprint. There is no
 * dedicated storybook fingerprint type, so components hash through the
 * existing data-model JSON contract; the exposed fingerprint type stays
 * storybook-specific.
 */
export function generateStorybookReference(
  snapshot: StorybookSnapshot
): GeneratedReference {
  const parsed = storybookSnapshotSchema.parse(snapshot)
  const components = sortByName(parsed.components)
  const registry = fingerprintJsonContract(
    'data-model',
    components.map(
      (component) =>
        fingerprintDataModel({
          component: component.name,
          description: component.description ?? null,
          stories: sortStorybookStories(component.stories),
        }).fingerprint
    )
  )
  const sections = components.map((component) => {
    const rows = [...component.stories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (story) =>
          `| \`${story.name}\` | ${escapeTableCell(firstLine(story.description))} |`
      )
    const details = [...component.stories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .filter((story) => story.props !== undefined)
      .map((story) =>
        [
          `#### \`${component.name} / ${story.name}\``,
          ``,
          'Props:',
          ``,
          jsonBlock(story.props),
        ].join('\n')
      )
    return [
      `### \`${component.name}\``,
      ``,
      component.description ?? 'No description.',
      ``,
      `| Story | Summary |`,
      `| --- | --- |`,
      ...rows,
      ...(details.length > 0 ? ['', ...details] : []),
    ].join('\n')
  })
  const body = [
    `> Generated from Storybook stories. Do not edit by hand.`,
    ``,
    ...sections,
  ].join('\n')
  return {
    generator: 'storybook',
    generatorVersion: STORYBOOK_GENERATOR_VERSION,
    fingerprint: registry.fingerprint,
    fingerprintType: 'storybook-stories',
    bodyMarkdown: body,
  }
}

/** Dispatch snapshots to generators by name; throws on unknown names. */
export function generateReference(
  generator: DocGeneratorName,
  snapshot: unknown
): GeneratedReference {
  switch (generator) {
    case 'mcp-tool-registry':
      return generateMcpToolRegistry(mcpRegistrySnapshotSchema.parse(snapshot))
    case 'openapi':
      return generateOpenApiReference(openApiSnapshotSchema.parse(snapshot))
    case 'typedoc':
      return generateTypeDocReference(typeDocSnapshotSchema.parse(snapshot))
    case 'cli':
      return generateCliReference(cliSnapshotSchema.parse(snapshot))
    case 'config':
      return generateConfigReference(configSnapshotSchema.parse(snapshot))
    case 'schema':
      return generateDataSchemaReference(
        dataSchemaSnapshotSchema.parse(snapshot)
      )
    case 'job-registry':
      return generateJobRegistryReference(
        jobRegistrySnapshotSchema.parse(snapshot)
      )
    case 'storybook':
      return generateStorybookReference(storybookSnapshotSchema.parse(snapshot))
    default:
      throw new Error(`Unknown Docs generator: ${generator}`)
  }
}

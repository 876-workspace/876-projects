import {
  fingerprintCliCommand,
  fingerprintConfigSchema,
  fingerprintDataModel,
  fingerprintEventPayload,
  fingerprintJsonContract,
  fingerprintMcpTool,
  fingerprintOpenApiOperation,
  fingerprintSdkSignature,
} from './fingerprints.js'

/**
 * M17 generated reference engine. Generators are pure supplied
 * snapshot-to-markdown functions: the snapshot is the source-of-truth
 * contract, the fingerprint decides staleness, and the version forces
 * regeneration when the rendering itself changes. Generators never collect
 * remote sources; callers supply every snapshot. Refresh (API side) updates
 * generated sections in place and never touches authored sections.
 */
import {
  mcpRegistrySnapshotSchema,
  errorCatalogSnapshotSchema,
  openApiSnapshotSchema,
  typeDocSnapshotSchema,
  cliSnapshotSchema,
  configSnapshotSchema,
  dataSchemaSnapshotSchema,
  jobRegistrySnapshotSchema,
  storybookSnapshotSchema,
  type DocGeneratorName,
  type GeneratedReference,
  type McpOperationSnapshot,
  type McpRegistrySnapshot,
  type OpenApiSnapshot,
  type TypeDocSnapshot,
  type CliSnapshot,
  type ConfigSnapshot,
  type ConfigSchemaSnapshot,
  type DataSchemaSnapshot,
  type DataModelSnapshot,
  type JobRegistrySnapshot,
  type StorybookSnapshot,
  type StorybookComponentSnapshot,
} from './doc-generator-contracts.js'

export * from './doc-generator-contracts.js'

export const MCP_TOOL_REGISTRY_GENERATOR_VERSION = '1'
export const OPENAPI_GENERATOR_VERSION = '3'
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

/** The Operations reference: every operation behind the gateway tools, grouped by resource. */
function operationSections(operations: McpOperationSnapshot[]): string[] {
  if (operations.length === 0) return []
  const byResource = new Map<string, McpOperationSnapshot[]>()
  for (const operation of operations) {
    const group = byResource.get(operation.resource) ?? []
    group.push(operation)
    byResource.set(operation.resource, group)
  }
  const lines = [``, `## Operations`, ``]
  for (const resource of [...byResource.keys()].sort()) {
    lines.push(`### ${resource}`, ``)
    lines.push(
      `| Operation | Effect | Route | Summary |`,
      `| --- | --- | --- | --- |`
    )
    const group = byResource.get(resource)!
    for (const op of group)
      lines.push(
        `| \`${op.id}\` | ${op.effect} | ${op.route} | ${escapeTableCell(firstLine(op.summary))} |`
      )
    lines.push(``)
    for (const op of group)
      lines.push(
        `<details>`,
        `<summary><code>${op.id}</code></summary>`,
        ``,
        op.summary,
        ``,
        ...(op.cli ? [`CLI: \`${op.cli}\``, ``] : []),
        jsonBlock(op.inputSchema ?? null),
        `</details>`,
        ``
      )
  }
  return lines
}

/** MCP tool registry → reference markdown + registry fingerprint. */
export function generateMcpToolRegistry(
  snapshot: McpRegistrySnapshot
): GeneratedReference {
  const parsed = mcpRegistrySnapshotSchema.parse(snapshot)
  const tools = sortByName(parsed.tools)
  const operations = [...(parsed.operations ?? [])].sort((a, b) =>
    a.id.localeCompare(b.id)
  )
  const registry = fingerprintJsonContract('mcp-tool', [
    ...tools.map((tool) => fingerprintMcpTool(tool).fingerprint),
    ...operations.map(
      (operation) =>
        fingerprintJsonContract('mcp-operation', operation).fingerprint
    ),
  ])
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
    ...operationSections(operations),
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
    fingerprint: parsed.document
      ? fingerprintJsonContract('openapi-operation', {
          operations: parsed.operations,
          document: parsed.document,
        }).fingerprint
      : registry.fingerprint,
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
    case 'error-catalog': {
      const parsed = errorCatalogSnapshotSchema.parse(snapshot)
      const errors = [...parsed.errors].sort((a, b) =>
        a.code.localeCompare(b.code)
      )
      return {
        generator,
        generatorVersion: '1',
        fingerprintType: 'error-catalog',
        fingerprint: fingerprintJsonContract('error-catalog', errors)
          .fingerprint,
        bodyMarkdown:
          '> Generated error catalog. Do not edit by hand.\n\n' +
          errors
            .map((error) =>
              [
                `### ${error.code}`,
                '',
                error.message ?? '',
                `Status: ${error.status ?? 'unspecified'} · ${error.state}`,
                error.annotation?.meaning
                  ? `Meaning: ${error.annotation.meaning}`
                  : '',
                error.annotation?.trigger
                  ? `Trigger: ${error.annotation.trigger}`
                  : '',
                error.annotation?.recovery
                  ? `Recovery: ${error.annotation.recovery}`
                  : 'Needs a recovery description.',
              ]
                .filter(Boolean)
                .join('\n\n')
            )
            .join('\n\n'),
      }
    }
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

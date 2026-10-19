import { z } from 'zod'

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

export const mcpRegistrySnapshotSchema = z.strictObject({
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

export const openApiSnapshotSchema = z.strictObject({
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

export const typeDocSnapshotSchema = z.strictObject({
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

export const cliSnapshotSchema = z.strictObject({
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

export const configSnapshotSchema = z.strictObject({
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

export const dataSchemaSnapshotSchema = z.strictObject({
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

export const jobRegistrySnapshotSchema = z.strictObject({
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

export const storybookSnapshotSchema = z.strictObject({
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

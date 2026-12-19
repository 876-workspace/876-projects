import { z } from 'zod'
import { docsProvenanceSchema } from './types/docs-provenance.js'

export const DOC_GENERATOR_NAMES = [
  'error-catalog',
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
  'error-catalog': 'hybrid',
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

export const errorAnnotationSchema = z.strictObject({
  meaning: z.string().trim().max(4000).default(''),
  trigger: z.string().trim().max(4000).default(''),
  recovery: z.string().trim().max(4000).default(''),
  notes: z.string().trim().max(4000).default(''),
})
export const errorCatalogEntrySchema = z.strictObject({
  annotationVersion: z.number().int().positive().optional(),
  code: z.string().min(1).max(300),
  domain: z.string().min(1).max(100),
  message: z.string().max(5000).nullable(),
  status: z.number().int().min(100).max(599).nullable(),
  retryable: z.boolean().nullable(),
  owner: z.string().max(300).nullable(),
  state: z
    .enum(['active', 'deprecated', 'renamed', 'removed'])
    .default('active'),
  renamedTo: z.string().max(300).nullable().optional(),
  thrownBy: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1024),
        symbol: z.string().min(1).max(300).optional(),
        line: z.number().int().positive().optional(),
      })
    )
    .max(50)
    .optional(),
  annotation: errorAnnotationSchema.optional(),
  annotationProvenance: docsProvenanceSchema.optional(),
})
export const errorCatalogSnapshotSchema = z.strictObject({
  errors: z.array(errorCatalogEntrySchema).max(2000),
})
export type ErrorCatalogSnapshot = z.infer<typeof errorCatalogSnapshotSchema>
export type ErrorAnnotation = z.infer<typeof errorAnnotationSchema>
export const errorAnnotationPatchSchema = z
  .strictObject({
    meaning: errorAnnotationSchema.shape.meaning.unwrap().optional(),
    trigger: errorAnnotationSchema.shape.trigger.unwrap().optional(),
    recovery: errorAnnotationSchema.shape.recovery.unwrap().optional(),
    notes: errorAnnotationSchema.shape.notes.unwrap().optional(),
    expectedVersion: z.number().int().nonnegative().optional(),
  })
  .refine(
    (input) =>
      ['meaning', 'trigger', 'recovery', 'notes'].some((key) =>
        Object.hasOwn(input, key)
      ),
    'Provide annotation fields to update.'
  )
export type ErrorAnnotationPatch = z.infer<typeof errorAnnotationPatchSchema>

export const errorAnnotationEvidenceSchema = z
  .strictObject({
    origin: z.enum(['code-derived', 'user-stated', 'agent-inferred']),
    sources: docsProvenanceSchema.shape.sources.default([]),
    decision: z.string().trim().min(1).max(2000).optional(),
    reviewState: z.enum(['unreviewed', 'reviewed']).default('unreviewed'),
  })
  .superRefine((input, ctx) => {
    if (
      input.origin === 'code-derived' &&
      !input.sources.some((source) => source.path)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Code-derived annotations require a source path.',
      })
    if (input.origin === 'user-stated' && !input.decision)
      ctx.addIssue({
        code: 'custom',
        message: 'User-stated annotations require decision text.',
      })
  })
export const errorAnnotationInputSchema = z.strictObject({
  annotation: errorAnnotationPatchSchema,
  evidence: errorAnnotationEvidenceSchema,
})
export type ErrorAnnotationInput = z.input<typeof errorAnnotationInputSchema>
export const errorAnnotationResultSchema = z.object({
  object: z.literal('projects.error-annotation'),
  /** `drafted`: stored as a draft for someone who maintains Docs to publish (D11). */
  status: z.enum(['updated', 'unchanged', 'needs-attention', 'drafted']),
  /** The error entity the code belongs to, when discovery stored one. */
  entityId: z.string().nullable().optional(),
  annotation: z.object({
    code: z.string(),
    version: z.number(),
    content: errorAnnotationSchema,
    provenance: docsProvenanceSchema,
  }),
  reference: z.enum(['refreshed', 'unchanged', 'refresh-failed']),
  retryable: z.boolean(),
})

const mcpToolSnapshotSchema = z.strictObject({
  name: z.string().min(1),
  title: z.string().max(300).nullable().optional(),
  description: z.string().nullable().optional(),
  inputSchema: z.unknown().optional(),
  outputSchema: z.unknown().optional(),
  sequencing: z.string().max(4000).nullable().optional(),
  sideEffects: z.array(z.string().min(1).max(2000)).max(50).optional(),
  examples: z
    .array(
      z.strictObject({
        title: z.string().min(1).max(200).optional(),
        input: z.unknown(),
        output: z.unknown().optional(),
      })
    )
    .max(20)
    .optional(),
})
export type McpToolSnapshot = z.infer<typeof mcpToolSnapshotSchema>

const mcpOperationSnapshotSchema = z.strictObject({
  id: z.string().min(1),
  resource: z.string().min(1),
  action: z.string().min(1),
  route: z.string().min(1),
  effect: z.string().min(1),
  summary: z.string(),
  inputSchema: z.unknown().optional(),
  cli: z.string().optional(),
})
export type McpOperationSnapshot = z.infer<typeof mcpOperationSnapshotSchema>

export const mcpRegistrySnapshotSchema = z.strictObject({
  tools: z.array(mcpToolSnapshotSchema),
  /** The operations behind the gateway tools, as `pnpm --dir mcp tools:export` lists them. */
  operations: z.array(mcpOperationSnapshotSchema).optional(),
})
export type McpRegistrySnapshot = z.infer<typeof mcpRegistrySnapshotSchema>

const openApiOperationSnapshotSchema = z.strictObject({
  operationId: z.string().min(1),
  method: z.string().min(1),
  path: z.string().min(1),
  summary: z.string().nullable().optional(),
  description: z.string().max(10000).nullable().optional(),
  auth: z.string().max(2000).nullable().optional(),
  dataScope: z.string().max(2000).nullable().optional(),
  deprecated: z.boolean().optional(),
  scopes: z.array(z.string()).optional(),
  parameters: z.unknown().optional(),
  requestBody: z.unknown().optional(),
  responses: z.unknown().optional(),
  security: z.unknown().optional(),
  errors: z
    .array(
      z.strictObject({
        code: z.string().min(1).max(300),
        status: z.number().int().min(100).max(599).optional(),
        retryable: z.boolean().optional(),
        trigger: z.string().max(2000).optional(),
      })
    )
    .max(200)
    .optional(),
  sideEffects: z.array(z.string().min(1).max(2000)).max(50).optional(),
  examples: z
    .array(
      z.strictObject({
        language: z.string().min(1).max(80),
        title: z.string().min(1).max(200).optional(),
        code: z.string().max(20000),
        response: z.string().max(20000).optional(),
      })
    )
    .max(30)
    .optional(),
})
export type OpenApiOperationSnapshot = z.infer<
  typeof openApiOperationSnapshotSchema
>

export const openApiSnapshotSchema = z.strictObject({
  document: z.record(z.string(), z.unknown()).optional(),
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
  since: z.string().max(200).nullable().optional(),
  async: z.boolean().optional(),
  deprecated: z.boolean().optional(),
  parameters: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(200),
        type: z.string().min(1).max(2000),
        required: z.boolean().optional(),
        nullable: z.boolean().optional(),
        default: z.union([z.string(), z.number(), z.boolean()]).nullable().optional(),
        description: z.string().max(5000).nullable().optional(),
      })
    )
    .max(200)
    .optional(),
  returns: z
    .union([
      z.string().max(5000),
      z.strictObject({
        type: z.string().min(1).max(2000),
        description: z.string().max(5000).nullable().optional(),
        fields: z.unknown().optional(),
        example: z.unknown().optional(),
      }),
    ])
    .nullable()
    .optional(),
  errors: z
    .array(
      z.strictObject({
        code: z.string().min(1).max(300),
        when: z.string().max(2000).optional(),
      })
    )
    .max(100)
    .optional(),
  examples: z
    .array(
      z.strictObject({
        language: z.string().min(1).max(80),
        title: z.string().min(1).max(200).optional(),
        code: z.string().max(20000),
        response: z.string().max(20000).optional(),
      })
    )
    .max(30)
    .optional(),
  source: z.string().max(1024).nullable().optional(),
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
  usage: z.string().max(1000).nullable().optional(),
  args: z.unknown().optional(),
  options: z.unknown().optional(),
  env: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(200),
        required: z.boolean().optional(),
        description: z.string().max(2000).optional(),
      })
    )
    .max(100)
    .optional(),
  exitCodes: z
    .array(
      z.strictObject({
        code: z.number().int().min(0).max(255),
        meaning: z.string().min(1).max(2000),
      })
    )
    .max(50)
    .optional(),
  examples: z
    .array(
      z.strictObject({
        language: z.string().min(1).max(80).optional(),
        title: z.string().min(1).max(200).optional(),
        code: z.string().max(20000),
        output: z.string().max(20000).optional(),
      })
    )
    .max(20)
    .optional(),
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
  secret: z.boolean().optional(),
  scope: z.string().max(200).nullable().optional(),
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
  nullable: z.boolean().optional(),
  list: z.boolean().optional(),
  default: z.union([z.string(), z.number(), z.boolean()]).nullable().optional(),
  attributes: z.array(z.string().max(2000)).max(50).optional(),
  secondary: z.boolean().optional(),
  pii: z.boolean().optional(),
  secret: z.boolean().optional(),
  constraints: z.unknown().optional(),
  description: z.string().max(2000).nullable().optional(),
})
export type DataFieldSnapshot = z.infer<typeof dataFieldSnapshotSchema>

const dataModelSnapshotSchema = z.strictObject({
  name: z.string().min(1).max(300),
  table: z.string().max(200).nullable().optional(),
  owner: z.string().max(300).nullable().optional(),
  description: z.string().max(5000).nullable().optional(),
  fields: z.array(dataFieldSnapshotSchema).max(1000),
  relations: z
    .array(
      z.strictObject({
        field: z.string().min(1).max(200),
        target: z.string().min(1).max(200),
        onDelete: z.string().max(200).nullable().optional(),
      })
    )
    .max(200)
    .optional(),
  indexes: z
    .array(
      z.union([
        z.string().min(1).max(500),
        z.strictObject({
          kind: z.enum(['index', 'unique', 'id']),
          fields: z.array(z.string().min(1).max(200)).min(1).max(50),
        }),
      ])
    )
    .max(200)
    .optional(),
  constraints: z.array(z.string().min(1).max(500)).max(200).optional(),
  dataHandling: z.string().max(5000).nullable().optional(),
  source: z.string().max(1024).nullable().optional(),
  example: z.unknown().optional(),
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
    rendererKey: z.literal('error-catalog'),
    snapshot: errorCatalogSnapshotSchema,
  }),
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

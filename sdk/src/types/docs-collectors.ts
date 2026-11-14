import { z } from 'zod'
import { docsSourceEvidenceSchema } from './docs-publication.js'
import {
  errorCatalogEntrySchema,
  mcpRegistrySnapshotSchema,
  openApiSnapshotSchema,
} from '../doc-generator-contracts.js'
export const MAX_DOCS_SNAPSHOT_BYTES = 3 * 1024 * 1024

const statistic = z.strictObject({
  key: z.string().min(1).max(200),
  owner: z.string().min(1).max(200),
  category: z.string().min(1).max(200),
  dataScope: z.string().min(1).max(2000),
  definition: z.string().min(1).max(10000),
  source: z.string().min(1).max(1024),
  module: z.string().min(1).max(200).optional(),
})
const statisticColumn = z.strictObject({
  name: z.string().min(1).max(200),
  type: z.string().min(1).max(2000),
  description: z.string().max(10000),
})
export const statisticsSnapshotSchema = z.strictObject({
  metrics: z
    .array(statistic.extend({ unit: z.string().min(1).max(2000) }))
    .max(1000),
  reports: z
    .array(
      statistic.extend({
        columns: z.array(statisticColumn).max(100),
        filters: z.array(statisticColumn).max(50),
      })
    )
    .max(500),
})

const typedocAttribute = z.strictObject({
  name: z.string().min(1).max(200),
  type: z.string().min(1).max(2000),
  required: z.boolean(),
  nullable: z.boolean(),
  description: z.string().max(10000),
})
const typedocParameter = z.strictObject({
  name: z.string().min(1).max(200),
  type: z.string().min(1).max(2000),
  required: z.boolean(),
  default: z.string().max(2000).nullable(),
  description: z.string().max(10000),
})
const typedocMethod = z.strictObject({
  name: z.string().min(1).max(200),
  signature: z.string().min(1).max(4000),
  parameters: z.array(typedocParameter).max(100),
  returns: z.strictObject({
    type: z.string().min(1).max(2000),
    description: z.string().max(10000),
  }),
  source: z.string().min(1).max(1024),
})
const typedocResource = z.strictObject({
  name: z.string().min(1).max(200),
  importPath: z.string().min(1).max(500),
  object: z.array(typedocAttribute).max(200),
  methods: z.array(typedocMethod).max(100),
})
export const typedocSnapshotSchema = z.strictObject({
  package: z.strictObject({
    name: z.string().min(1).max(200),
    version: z.string().min(1).max(200).nullable(),
  }),
  resources: z.array(typedocResource).max(200),
})
export type TypedocSnapshot = z.infer<typeof typedocSnapshotSchema>

const schemaField = z.strictObject({
  name: z.string().min(1).max(200),
  type: z.string().min(1).max(200),
  nullable: z.boolean(),
  list: z.boolean(),
  default: z.string().max(2000).nullable(),
  attributes: z.array(z.string().min(1).max(2000)).max(50),
})
const schemaRelation = z.strictObject({
  field: z.string().min(1).max(200),
  target: z.string().min(1).max(200),
  onDelete: z.string().min(1).max(200).nullable(),
})
const schemaIndex = z.strictObject({
  kind: z.enum(['index', 'unique', 'id']),
  fields: z.array(z.string().min(1).max(200)).min(1).max(50),
})
const schemaModel = z.strictObject({
  name: z.string().min(1).max(200),
  table: z.string().min(1).max(200).nullable(),
  fields: z.array(schemaField).max(300),
  relations: z.array(schemaRelation).max(200),
  indexes: z.array(schemaIndex).max(200),
})
export const schemaSnapshotSchema = z.strictObject({
  dialect: z.literal('prisma'),
  models: z.array(schemaModel).max(500),
})
export type SchemaSnapshot = z.infer<typeof schemaSnapshotSchema>

const metadata = z.strictObject({
  sourceId: z.string().min(1).max(200),
  collectorVersion: z.string().min(1).max(80),
  sourcePath: z.string().min(1).max(1024),
  trust: z.literal('client-observed'),
  observedRevision: z.string().max(200).nullable(),
  fingerprint: z.string().min(1).max(200),
  collectedAt: z.number().int().nonnegative(),
  collectorLatencyMs: z.number().nonnegative().max(60000).optional(),
  sourceEvidence: docsSourceEvidenceSchema.optional(),
})
export const docsCollectorSnapshotSchema = z.discriminatedUnion(
  'collectorKey',
  [
    metadata.extend({
      collectorKey: z.literal('876-error-registry'),
      payload: z.strictObject({
        errors: z
          .array(
            errorCatalogEntrySchema.omit({
              annotation: true,
              annotationProvenance: true,
              annotationVersion: true,
            })
          )
          .max(2000),
      }),
    }),
    metadata.extend({
      collectorKey: z.literal('openapi'),
      payload: openApiSnapshotSchema,
    }),
    metadata.extend({
      collectorKey: z.literal('statistics'),
      payload: statisticsSnapshotSchema,
    }),
    metadata.extend({
      collectorKey: z.literal('typedoc'),
      payload: typedocSnapshotSchema,
    }),
    metadata.extend({
      collectorKey: z.literal('schema'),
      payload: schemaSnapshotSchema,
    }),
    metadata.extend({
      collectorKey: z.literal('mcp-tools'),
      payload: mcpRegistrySnapshotSchema,
    }),
  ]
)
export type DocsCollectorSnapshot = z.infer<typeof docsCollectorSnapshotSchema>
export interface DocsCollector {
  key: DocsCollectorSnapshot['collectorKey']
  version: string
  collect(
    text: string,
    context: { path: string; owner: string | null }
  ): DocsCollectorSnapshot['payload']
}
export const docsCollectInputSchema = z.strictObject({
  entityId: z.string().min(1).optional(),
  snapshot: docsCollectorSnapshotSchema,
  acceptedLocalCommit: z.string().min(1).max(200).optional(),
})
export type DocsCollectInput = z.infer<typeof docsCollectInputSchema>
export const docsCollectResultSchema = z.object({
  object: z.literal('projects.docs-collection'),
  pageKey: z.string().nullable(),
  sectionId: z.string().nullable(),
  refreshed: z.boolean(),
  fingerprint: z.string(),
  warnings: z.array(z.string()),
  pagesCreated: z.number().int().nonnegative().optional(),
})

import { z } from 'zod'
import { docsSourceEvidenceSchema } from './docs-publication.js'
import {
  errorCatalogEntrySchema,
  openApiSnapshotSchema,
} from '../doc-generator-contracts.js'
export const MAX_DOCS_SNAPSHOT_BYTES = 3 * 1024 * 1024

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

import { z } from 'zod'
import { docsPageDetailSchema, docsApplyPatchInputSchema } from './docs'
import {
  docsSourceEvidenceSchema,
  docsPublicationEvidenceSchema,
  docsPublicationBoundarySchema,
} from './docs-publication'
import { softwareEntitySchema } from './software'

export const docsAreaInputSchema = z.strictObject({
  topic: z.string().trim().min(1).max(300),
  scopeHints: z.array(z.string().trim().min(1).max(1024)).max(20).default([]),
})
export type DocsAreaInput = z.infer<typeof docsAreaInputSchema>
export const docsAreaContextSchema = z.object({
  object: z.literal('projects.docs-area-context'),
  topic: z.string(),
  entities: z.array(softwareEntitySchema).max(50),
  pages: z.array(docsPageDetailSchema).max(8),
  warnings: z.array(z.string()),
})
export type DocsAreaContext = z.infer<typeof docsAreaContextSchema>

export const docsAreaPrepareInputSchema = docsAreaInputSchema.extend({
  sourceId: z.string().min(1),
  source: docsSourceEvidenceSchema,
  orientation: z.boolean().default(false),
})
export const docsAreaSessionSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  source: docsSourceEvidenceSchema,
  fingerprint: z.string(),
  topic: z.string(),
  scopeHints: z.array(z.string()),
  orientation: z.boolean(),
  createdAt: z.number(),
})
export const docsAreaPrepareResultSchema = z.object({
  session: docsAreaSessionSchema,
  context: docsAreaContextSchema,
})
export const docsAreaBatchInputSchema = z.strictObject({
  areaSessionId: z.string().min(1),
  batchId: z.string().min(1).max(200),
  source: docsSourceEvidenceSchema,
  patches: z.array(docsApplyPatchInputSchema).min(1).max(8),
})
export const docsAreaBatchResultSchema = z.object({
  batchId: z.string(),
  areaSessionId: z.string(),
  published: z.array(z.string()),
  revisions: z.array(z.string()),
  boundary: docsPublicationBoundarySchema,
  evidence: docsPublicationEvidenceSchema,
})

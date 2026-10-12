import { z } from 'zod'

export const runDocumentationEvidenceSchema = z.object({
  wikiPageId: z.string().min(1),
  revisionId: z.string().min(1),
  entityId: z.string().min(1).optional(),
})
export type RunDocumentationEvidence = z.infer<
  typeof runDocumentationEvidenceSchema
>

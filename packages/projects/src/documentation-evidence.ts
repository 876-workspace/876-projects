import { z } from 'zod'

/**
 * Durable Docs evidence attached to a Run by authoritative reconciliation
 * (M14). Each entry proves one Docs obligation resolution: the Docs
 * revision (usually a draft at reconcile time) that carries the
 * section update. Replaces the Wiki-shaped evidence removed with Wiki.
 */
export const runDocumentationEvidenceSchema = z.object({
  docsRevisionId: z.string().min(1),
  pageId: z.string().min(1),
  entityId: z.string().min(1).optional(),
  obligationId: z.string().min(1).optional(),
})
export type RunDocumentationEvidence = z.infer<
  typeof runDocumentationEvidenceSchema
>

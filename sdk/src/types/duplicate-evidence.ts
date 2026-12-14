import { z } from 'zod'

const ref = z.string().trim().min(1).max(200)
export const duplicateEvidenceKindSchema = z.enum([
  'storage-file',
  'attachment-link',
  'customer-request',
])
export const duplicateEvidenceItemSchema = z.strictObject({
  kind: duplicateEvidenceKindSchema,
  referenceId: ref,
  name: z.string(),
})
export const duplicateEvidenceSelectionSchema =
  duplicateEvidenceItemSchema.omit({ name: true })
export const duplicateEvidencePreviewInputSchema = z.strictObject({
  canonicalIssueRef: ref,
})
export const duplicateEvidenceApplySchema =
  duplicateEvidencePreviewInputSchema.extend({
    selection: z.array(duplicateEvidenceSelectionSchema).min(1).max(50),
  })
export const duplicateEvidencePreviewSchema = z.strictObject({
  duplicateId: ref,
  canonicalId: ref,
  canonicalIdentifier: ref,
  marked: z.boolean(),
  canConsolidate: z.boolean(),
  items: z.array(duplicateEvidenceItemSchema),
})
export const duplicateEvidenceResultSchema = z.strictObject({
  added: z.number().int().nonnegative(),
  alreadyPresent: z.number().int().nonnegative(),
  skipped: z.array(
    duplicateEvidenceSelectionSchema.extend({ reason: z.string() })
  ),
})
export const consolidatedEvidenceSchema = z.array(
  duplicateEvidenceItemSchema.extend({
    sourceIssueId: ref,
    sourceIdentifier: ref,
    url: z.string().nullable(),
  })
)
export type DuplicateEvidenceSelection = z.infer<
  typeof duplicateEvidenceSelectionSchema
>
export type DuplicateEvidencePreview = z.infer<
  typeof duplicateEvidencePreviewSchema
>
export type DuplicateEvidenceResult = z.infer<
  typeof duplicateEvidenceResultSchema
>
export type DuplicateEvidenceApply = z.infer<
  typeof duplicateEvidenceApplySchema
>
export type ConsolidatedEvidence = z.infer<typeof consolidatedEvidenceSchema>

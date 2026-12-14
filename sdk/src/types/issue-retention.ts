import { z } from 'zod'

export const issueRetentionWindowSchema = z.number().int().min(7).max(730)
export const issueRetentionPolicySchema = z.strictObject({
  days: issueRetentionWindowSchema.nullable(),
})
export const issueRetentionPreviewSchema = z.strictObject({
  days: issueRetentionWindowSchema,
  eligible: z.number().int().nonnegative(),
  checkedAt: z.number().int().nonnegative(),
})
export const issueRetentionUpdateSchema = z.strictObject({
  days: issueRetentionWindowSchema.nullable(),
  expectedDays: issueRetentionWindowSchema.nullable(),
  previewCount: z.number().int().nonnegative().nullable(),
})
export type IssueRetentionPolicy = z.infer<typeof issueRetentionPolicySchema>
export type IssueRetentionPreview = z.infer<typeof issueRetentionPreviewSchema>
export type IssueRetentionUpdate = z.infer<typeof issueRetentionUpdateSchema>

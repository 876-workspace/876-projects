import { z } from 'zod'

const statusId = z.string().trim().min(1).max(128)
export const issueAutoCloseInputSchema = z.strictObject({
  days: z.number().int().min(14).max(730),
  eligibleStateIds: z
    .array(statusId)
    .min(1)
    .max(30)
    .refine((ids) => new Set(ids).size === ids.length),
  destinationStateId: statusId,
})
export const issueAutoCloseUpdateSchema = z.strictObject({
  expectedRevision: z.number().int().nonnegative(),
  policy: issueAutoCloseInputSchema.nullable(),
  previewCount: z.number().int().nonnegative().nullable(),
})
export const issueAutoClosePolicySchema = z.strictObject({
  policy: issueAutoCloseInputSchema.nullable(),
  revision: z.number().int().nonnegative(),
})
export const issueAutoCloseSettingsSchema = issueAutoClosePolicySchema.extend({
  states: z.array(
    z.strictObject({ id: statusId, name: z.string(), closed: z.boolean() })
  ),
})
export type IssueAutoCloseSettings = z.infer<
  typeof issueAutoCloseSettingsSchema
>

export const issueAutoClosePreviewSchema = z.strictObject({
  eligible: z.number().int().nonnegative(),
  checkedAt: z.number().int().nonnegative(),
  sample: z.array(z.strictObject({ identifier: z.string() })).max(10),
})
export type IssueAutoCloseInput = z.infer<typeof issueAutoCloseInputSchema>
export type IssueAutoCloseUpdate = z.infer<typeof issueAutoCloseUpdateSchema>
export type IssueAutoClosePolicy = z.infer<typeof issueAutoClosePolicySchema>
export type IssueAutoClosePreview = z.infer<typeof issueAutoClosePreviewSchema>

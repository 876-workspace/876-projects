import { z } from 'zod'

export const acceptTriageBodySchema = z.strictObject({
  assigneeUserId: z.string().trim().min(1).nullable().optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  cycleId: z.string().trim().min(1).nullable().optional(),
})
export const declineTriageBodySchema = z.strictObject({
  reason: z.string().trim().min(1).max(10000),
})
export const duplicateTriageBodySchema = z.strictObject({
  canonicalIssueRef: z.string().trim().min(1),
})
export const snoozeTriageBodySchema = z.strictObject({
  /** Unix seconds when the item reappears. */
  until: z.number().int().positive(),
})
export const listTriageQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

export type AcceptTriageBody = z.infer<typeof acceptTriageBodySchema>
export type DeclineTriageBody = z.infer<typeof declineTriageBodySchema>
export type DuplicateTriageBody = z.infer<typeof duplicateTriageBodySchema>
export type SnoozeTriageBody = z.infer<typeof snoozeTriageBodySchema>

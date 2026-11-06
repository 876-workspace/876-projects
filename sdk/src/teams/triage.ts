import { z } from 'zod'
import { issueSchema, markDuplicateResultSchema } from '../types.js'

export const triageItemSchema = z.object({
  object: z.literal('projects.triage-item'),
  issueId: z.string(),
  identifier: z.string(),
  title: z.string(),
  summary: z.string().nullable(),
  priority: z.string(),
  teamId: z.string(),
  projectId: z.string().nullable(),
  source: z.string(),
  creatorUserId: z.string().nullable(),
  assigneeUserId: z.string().nullable(),
  enteredAt: z.number(),
  snoozedUntil: z.number().nullable(),
})
export type TriageItem = z.infer<typeof triageItemSchema>

/** Oldest first; snoozed items are hidden until they wake. */
export const triageListSchema = z.object({
  items: z.array(triageItemSchema),
  count: z.number(),
  hasMore: z.boolean(),
})
export type TriageList = z.infer<typeof triageListSchema>

export const triageCountSchema = z.object({ count: z.number() })
export const triageSnoozeResultSchema = z.object({
  issueId: z.string(),
  snoozedUntil: z.number(),
})
export const triageIssueSchema = issueSchema
export const triageDuplicateResultSchema = markDuplicateResultSchema

export type AcceptTriageInput = {
  assigneeUserId?: string | null
  projectId?: string | null
  cycleId?: string | null
}
export type DeclineTriageInput = { reason: string }
export type DuplicateTriageInput = { canonicalIssueRef: string }
/** `until` is unix seconds in the future. */
export type SnoozeTriageInput = { until: number }

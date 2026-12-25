/**
 * The filters older saved views of projects, initiatives and plans hold. No
 * list writes them now; the copy script and project templates still read them.
 */
import { planKindSchema, planStatusSchema } from '@876/projects/contracts'
import { z } from 'zod'

const filterStrings = z.array(z.string().trim().min(1).max(200)).max(50)

export const projectViewFilterSchema = z.strictObject({
  v: z.literal(1),
  status: filterStrings.optional(),
  health: filterStrings.optional(),
  leadUserId: filterStrings.optional(),
  teamId: filterStrings.optional(),
  memberUserId: filterStrings.optional(),
  customerId: filterStrings.optional(),
  targetDateFrom: z.number().int().optional(),
  targetDateTo: z.number().int().optional(),
  overdue: z.boolean().optional(),
  maxUpdateAgeDays: z.number().int().min(0).max(3650).optional(),
  blocked: z.boolean().optional(),
  activeRun: z.boolean().optional(),
  failedRun: z.boolean().optional(),
  verificationPending: z.boolean().optional(),
  docsPending: z.boolean().optional(),
  q: z.string().trim().max(200).optional(),
})
export type ProjectViewFilter = z.infer<typeof projectViewFilterSchema>

export const initiativeViewFilterSchema = z.strictObject({
  v: z.literal(1),
  status: filterStrings.optional(),
  health: filterStrings.optional(),
  priority: filterStrings.optional(),
  ownerUserId: filterStrings.optional(),
  /** Lead Team ids. `teamId` is the earlier name and means the same. */
  leadTeamId: filterStrings.optional(),
  teamId: filterStrings.optional(),
  labelId: filterStrings.optional(),
  /** Unix seconds; the target date must fall inside the range. */
  targetDateFrom: z.number().int().optional(),
  targetDateTo: z.number().int().optional(),
  q: z.string().trim().max(200).optional(),
})
export type InitiativeViewFilter = z.infer<typeof initiativeViewFilterSchema>

export const planViewFilterSchema = z.strictObject({
  v: z.literal(1),
  status: z.union([planStatusSchema, z.literal('all')]).optional(),
  kind: planKindSchema.optional(),
  goalId: z.string().trim().min(1).max(160).optional(),
  q: z.string().trim().min(1).max(200).optional(),
})
export type PlanViewFilter = z.infer<typeof planViewFilterSchema>

export const STORED_LIST_FILTERS = {
  project: projectViewFilterSchema,
  initiative: initiativeViewFilterSchema,
  plan: planViewFilterSchema,
} as const

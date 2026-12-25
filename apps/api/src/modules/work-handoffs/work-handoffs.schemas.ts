import { z } from 'zod'
import { WORK_HANDOFF_LIST_MAX } from '@876/projects/contracts'

export const organizationParamsSchema = z.object({
  organizationId: z.string().min(1),
})
export const handoffParamsSchema = organizationParamsSchema.extend({
  handoffId: z.string().min(1).max(200),
})
export const listWorkHandoffsSchema = z.object({
  state: z.enum(['open', 'closed', 'all']).default('open'),
  projectId: z.string().trim().min(1).max(200).optional(),
  closedAfter: z.coerce.number().int().min(0).max(9_999_999_999).optional(),
  limit: z.coerce.number().int().min(1).max(WORK_HANDOFF_LIST_MAX).default(50),
})
export type ListWorkHandoffsInput = z.output<typeof listWorkHandoffsSchema>
export const listOutsidePullRequestsSchema = z.object({
  projectId: z.string().trim().min(1).max(200).optional(),
})

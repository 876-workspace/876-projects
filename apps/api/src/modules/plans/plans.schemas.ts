import { z } from 'zod'

/**
 * Plans route params. Plans and Docs never import each other.
 * `planId` is the sole Plan identity accepted by the API.
 */
export const projectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const planIdParamsSchema = projectParamsSchema.extend({
  planId: z.string().trim().min(1).max(320),
})

export const summariesQuerySchema = z.strictObject({
  issueId: z.string().trim().min(1).optional(),
  runId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  starting_after: z.string().trim().min(1).optional(),
})

export type SummariesQuery = z.infer<typeof summariesQuerySchema>

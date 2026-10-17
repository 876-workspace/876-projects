import { z } from 'zod'

/**
 * Plans route params. Mirrors the shared project/page shapes without
 * importing the docs module: plans and docs never import each other.
 * `pageRef` here addresses a plan (wire-compatible with the legacy
 * plan-page refs), not a Docs page.
 */
export const projectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const pageRefParamsSchema = projectParamsSchema.extend({
  pageRef: z.string().trim().min(1).max(320),
})

export const summariesQuerySchema = z.strictObject({
  issueId: z.string().trim().min(1).optional(),
  runId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  starting_after: z.string().trim().min(1).optional(),
  parentPageId: z.string().trim().min(1).nullable().optional(),
})

export type SummariesQuery = z.infer<typeof summariesQuerySchema>

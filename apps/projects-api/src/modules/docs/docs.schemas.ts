import { z } from 'zod'

import {
  docsApplyInputSchema,
  docsContextInputSchema,
  docsMergeInputSchema,
} from '@876/projects/contracts'

export const projectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const contextBodySchema = docsContextInputSchema
export const applyBodySchema = docsApplyInputSchema
export const mergeBodySchema = docsMergeInputSchema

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

export const pageKeyQuerySchema = z.strictObject({
  key: z.string().trim().min(1).max(320),
})

export const revisionsQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const reviewQuerySchema = z.strictObject({
  runId: z.string().trim().min(1),
})

export const searchQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(300),
})

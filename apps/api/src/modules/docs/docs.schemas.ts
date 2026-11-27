import { z } from 'zod'

import { docsMergeInputSchema } from '@876/projects/contracts'

export const docsPageLinkTargetTypeSchema = z.enum([
  'software-entity',
  'issue',
  'goal',
  'run',
  'plan',
  'decision',
  'doc',
])

export const projectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const mergeBodySchema = docsMergeInputSchema

export const gapsQuerySchema = z.strictObject({
  entity: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  startingAfter: z.string().trim().min(1).optional(),
})

export const pageRefParamsSchema = projectParamsSchema.extend({
  pageRef: z.string().trim().min(1).max(320),
})

export const MAX_BULK_PAGE_IDS = 100

const optionalBooleanQuery = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional()

export const summariesQuerySchema = z.strictObject({
  issueId: z.string().trim().min(1).optional(),
  runId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  starting_after: z.string().trim().min(1).optional(),
  parentPageId: z.string().trim().min(1).nullable().optional(),
})

export type SummariesQuery = z.infer<typeof summariesQuerySchema>

export const listPagesQuerySchema = z.strictObject({
  includeArchived: optionalBooleanQuery,
})

export const catalogQuerySchema = z.strictObject({
  includeArchived: optionalBooleanQuery,
})

export const bulkPageIdsSchema = z
  .array(z.string().trim().min(1))
  .min(1)
  .max(MAX_BULK_PAGE_IDS)

export const bulkPagesBodySchema = z.strictObject({
  pageIds: bulkPageIdsSchema,
})

export const deletePagesBodySchema = bulkPagesBodySchema.extend({
  confirm: z.literal(true, {
    error: 'Permanent page deletion requires confirm: true.',
  }),
})

export const pageKeyQuerySchema = z.strictObject({
  key: z.string().trim().min(1).max(320),
  includePending: optionalBooleanQuery,
})

export const pageDetailQuerySchema = pageKeyQuerySchema.omit({ key: true })

export const revisionsQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const reviewQuerySchema = z.strictObject({
  runId: z.string().trim().min(1),
})

export const searchQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(300),
})

export const setMenuParamsSchema = projectParamsSchema.extend({
  setKey: z.string().trim().min(1).max(60),
})

export const setMenuQuerySchema = z.strictObject({
  product: z.string().trim().min(1).max(200).optional(),
  includeArchived: optionalBooleanQuery,
})

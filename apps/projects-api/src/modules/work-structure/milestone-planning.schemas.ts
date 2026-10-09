import { z } from 'zod'

const keySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const positionSchema = z.number().int().min(0)
const nonEmpty = (value: Record<string, unknown>) =>
  Object.keys(value).length > 0

export const milestonePlanningParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  id: z.string().trim().min(1),
})
export const milestonePlanningSectionParamsSchema =
  milestonePlanningParamsSchema.extend({ sectionId: z.string().trim().min(1) })
export const milestonePlanningCriterionParamsSchema =
  milestonePlanningParamsSchema.extend({
    criterionId: z.string().trim().min(1),
  })
export const milestonePlanningDependencyParamsSchema =
  milestonePlanningParamsSchema.extend({
    dependencyId: z.string().trim().min(1),
  })

export const createMilestoneSectionBodySchema = z.strictObject({
  key: keySchema,
  title: z.string().trim().min(1).max(100),
  bodyMarkdown: z.string().max(20000),
  position: positionSchema.optional(),
})
export const updateMilestoneSectionBodySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(100).optional(),
    bodyMarkdown: z.string().max(20000).optional(),
    position: positionSchema.optional(),
  })
  .refine(nonEmpty)

export const createMilestoneCriterionBodySchema = z.strictObject({
  description: z.string().trim().min(1).max(1000),
  position: positionSchema.optional(),
})
export const updateMilestoneCriterionBodySchema = z
  .strictObject({
    description: z.string().trim().min(1).max(1000).optional(),
    position: positionSchema.optional(),
    status: z.enum(['pending', 'passed', 'failed', 'waived']).optional(),
  })
  .refine(nonEmpty)

export const createMilestoneDependencyBodySchema = z.strictObject({
  predecessorMilestoneId: z.string().trim().min(1),
})

export type CreateMilestoneSectionBody = z.infer<
  typeof createMilestoneSectionBodySchema
>
export type UpdateMilestoneSectionBody = z.infer<
  typeof updateMilestoneSectionBodySchema
>
export type CreateMilestoneCriterionBody = z.infer<
  typeof createMilestoneCriterionBodySchema
>
export type UpdateMilestoneCriterionBody = z.infer<
  typeof updateMilestoneCriterionBodySchema
>
export type CreateMilestoneDependencyBody = z.infer<
  typeof createMilestoneDependencyBodySchema
>

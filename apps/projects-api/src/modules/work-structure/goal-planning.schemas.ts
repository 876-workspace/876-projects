import { z } from 'zod'

const keySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const positionSchema = z.number().int().min(0)
const nonEmpty = (value: Record<string, unknown>) =>
  Object.keys(value).length > 0

export const goalPlanningParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  id: z.string().trim().min(1),
})
export const goalPlanningSectionParamsSchema =
  goalPlanningParamsSchema.extend({ sectionId: z.string().trim().min(1) })
export const goalPlanningCriterionParamsSchema =
  goalPlanningParamsSchema.extend({
    criterionId: z.string().trim().min(1),
  })
export const goalPlanningDependencyParamsSchema =
  goalPlanningParamsSchema.extend({
    dependencyId: z.string().trim().min(1),
  })

export const createGoalSectionBodySchema = z.strictObject({
  key: keySchema,
  title: z.string().trim().min(1).max(100),
  bodyMarkdown: z.string().max(20000),
  position: positionSchema.optional(),
})
export const updateGoalSectionBodySchema = z
  .strictObject({
    title: z.string().trim().min(1).max(100).optional(),
    bodyMarkdown: z.string().max(20000).optional(),
    position: positionSchema.optional(),
  })
  .refine(nonEmpty)

export const createGoalCriterionBodySchema = z.strictObject({
  description: z.string().trim().min(1).max(1000),
  position: positionSchema.optional(),
})
export const updateGoalCriterionBodySchema = z
  .strictObject({
    description: z.string().trim().min(1).max(1000).optional(),
    position: positionSchema.optional(),
    status: z.enum(['pending', 'passed', 'failed', 'waived']).optional(),
  })
  .refine(nonEmpty)

export const createGoalDependencyBodySchema = z.strictObject({
  predecessorGoalId: z.string().trim().min(1),
})

export type CreateGoalSectionBody = z.infer<
  typeof createGoalSectionBodySchema
>
export type UpdateGoalSectionBody = z.infer<
  typeof updateGoalSectionBodySchema
>
export type CreateGoalCriterionBody = z.infer<
  typeof createGoalCriterionBodySchema
>
export type UpdateGoalCriterionBody = z.infer<
  typeof updateGoalCriterionBodySchema
>
export type CreateGoalDependencyBody = z.infer<
  typeof createGoalDependencyBodySchema
>

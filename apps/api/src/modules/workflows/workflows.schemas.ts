import { runFinalizeInputSchema } from '@876/projects/contracts'
import { z } from 'zod'
import { layoutConditionSchema } from '../layouts/layouts.schemas.js'

export const runFinalizeWorkflowBodySchema = runFinalizeInputSchema.extend({
  runId: z.string().trim().min(1),
})
export type RunFinalizeWorkflowBody = z.infer<
  typeof runFinalizeWorkflowBodySchema
>

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const blueprintParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  workItemTypeId: z.string().trim().min(1),
})

const stateKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

export const workflowFieldCriteriaSchema = z
  .array(
    layoutConditionSchema.refine(
      ({ value }) =>
        value === undefined ||
        (typeof value === 'string'
          ? value.length > 0 && value.length <= 500
          : value.length > 0 &&
            value.length <= 50 &&
            value.every((entry) => entry.length > 0 && entry.length <= 500)),
      { message: 'Enter a bounded comparison value.' }
    )
  )
  .max(20)

export const transitionInputSchema = z.strictObject({
  fromStateKey: stateKeySchema.nullable().optional(),
  toStateKey: stateKeySchema,
  name: z.string().trim().min(1).max(120),
  requiredPermission: z.string().trim().min(1).max(120).nullable().optional(),
  requiredFieldKeys: z
    .array(z.string().trim().min(1).max(120))
    .max(50)
    .optional(),
  fieldCriteria: workflowFieldCriteriaSchema.optional(),
  requiresComment: z.boolean().optional(),
})

export const blueprintBodySchema = z.strictObject({
  transitions: z.array(transitionInputSchema).max(200),
})

export type TransitionInput = z.infer<typeof transitionInputSchema>
export type BlueprintBody = z.infer<typeof blueprintBodySchema>

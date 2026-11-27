import { z } from 'zod'

import {
  createGoalBodySchema,
  customFieldOptionSchema,
  customFieldTypeSchema,
  customFieldValueInputSchema,
  goalStatusSchema,
} from './work-structure.schemas.js'

export const goalEventTypeSchema = z.enum([
  'created',
  'updated',
  'status-changed',
  'comment-added',
  'comment-updated',
  'comment-deleted',
  'custom-fields-updated',
])

const kebabKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const nonEmptyUpdate = (data: Record<string, unknown>) =>
  Object.keys(data).length > 0
const actorUserIdSchema = z.string().trim().min(1).nullable().optional()

export const goalDetailParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  id: z.string().trim().min(1),
})

export const goalCommentParamsSchema = goalDetailParamsSchema.extend({
  commentId: z.string().trim().min(1),
})

export const goalFieldParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  fieldId: z.string().trim().min(1),
})

export const createGoalWithActorBodySchema =
  createGoalBodySchema.extend({
    actorUserId: actorUserIdSchema,
  })
export const updateGoalWithActorBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    parentGoalId: createGoalBodySchema.shape.parentGoalId,
    summary: createGoalBodySchema.shape.summary,
    description: z.string().trim().nullable().optional(),
    status: goalStatusSchema.optional(),
    ownerUserId: z.string().trim().min(1).nullable().optional(),
    startDate: z.number().int().nullable().optional(),
    targetDate: z.number().int().nullable().optional(),
    position: z.number().int().optional(),
    actorUserId: actorUserIdSchema,
  })
  .refine((data) => Object.keys(data).some((key) => key !== 'actorUserId'), {
    message: 'At least one goal field must be provided.',
  })

export const goalCommentBodySchema = z.strictObject({
  body: z.string().trim().min(1).max(10_000),
  authorUserId: z.string().trim().min(1),
})

export const goalCommentUpdateBodySchema = z.strictObject({
  body: z.string().trim().min(1).max(10_000),
  actorUserId: z.string().trim().min(1),
})

export const goalCommentDeleteQuerySchema = z.strictObject({
  actorUserId: z.string().trim().min(1),
})

const fieldMutableFields = {
  label: z.string().trim().min(1).max(100),
  fieldType: customFieldTypeSchema,
  options: z.array(customFieldOptionSchema),
  required: z.boolean(),
  description: z.string().trim().nullable(),
  position: z.number().int(),
}

function validateFieldOptions(
  data: { fieldType?: string; options?: Array<{ key: string; label: string }> },
  ctx: z.RefinementCtx
) {
  if (data.options) {
    const keys = data.options.map((option) => option.key)
    if (new Set(keys).size !== keys.length)
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Custom field option keys must be unique.',
      })
  }
  if (!data.fieldType) return
  const optionField =
    data.fieldType === 'select' || data.fieldType === 'multi-select'
  if (optionField && (!data.options || data.options.length === 0))
    ctx.addIssue({
      code: 'custom',
      path: ['options'],
      message: 'Select fields require at least one option.',
    })
  if (!optionField && data.options !== undefined)
    ctx.addIssue({
      code: 'custom',
      path: ['options'],
      message: 'Options are only valid for select fields.',
    })
}

export const createGoalCustomFieldBodySchema = z
  .strictObject({
    key: kebabKeySchema,
    label: fieldMutableFields.label,
    fieldType: fieldMutableFields.fieldType,
    options: fieldMutableFields.options.optional(),
    required: fieldMutableFields.required.optional(),
    description: fieldMutableFields.description.optional(),
    position: fieldMutableFields.position.optional(),
  })
  .superRefine(validateFieldOptions)

export const updateGoalCustomFieldBodySchema = z
  .strictObject({
    label: fieldMutableFields.label.optional(),
    fieldType: fieldMutableFields.fieldType.optional(),
    options: fieldMutableFields.options.optional(),
    required: fieldMutableFields.required.optional(),
    description: fieldMutableFields.description.optional(),
    position: fieldMutableFields.position.optional(),
  })
  .refine(nonEmptyUpdate)
  .superRefine((data, ctx) => {
    if (data.options) {
      const keys = data.options.map((option) => option.key)
      if (new Set(keys).size !== keys.length)
        ctx.addIssue({
          code: 'custom',
          path: ['options'],
          message: 'Custom field option keys must be unique.',
        })
    }
  })

export const setGoalCustomFieldsBodySchema = z.strictObject({
  customFields: z.array(customFieldValueInputSchema),
  updatedBy: z.string().trim().min(1).nullable().optional(),
})

export const cloneGoalBodySchema = z.strictObject({
  key: kebabKeySchema,
  name: z.string().trim().min(1).max(100),
  actorUserId: actorUserIdSchema,
})

export type CreateGoalWithActorBody = z.infer<
  typeof createGoalWithActorBodySchema
>
export type UpdateGoalWithActorBody = z.infer<
  typeof updateGoalWithActorBodySchema
>
export type CreateGoalCustomFieldBody = z.infer<
  typeof createGoalCustomFieldBodySchema
>
export type UpdateGoalCustomFieldBody = z.infer<
  typeof updateGoalCustomFieldBodySchema
>
export type SetGoalCustomFieldsBody = z.infer<
  typeof setGoalCustomFieldsBodySchema
>
export type CloneGoalBody = z.infer<typeof cloneGoalBodySchema>

export const goalCommentVisibilityBodySchema = z.strictObject({
  clientVisible: z.boolean(),
})

export type GoalCommentVisibilityBody = z.infer<
  typeof goalCommentVisibilityBodySchema
>

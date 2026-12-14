import { z } from 'zod'

const kebabKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const hierarchyLevelSchema = z.number().int().min(0).max(2)
const nonEmptyUpdate = (data: Record<string, unknown>) =>
  Object.keys(data).length > 0

export const workflowCategorySchema = z.enum([
  'triage',
  'backlog',
  'unstarted',
  'started',
  'completed',
  'canceled',
])
export const customFieldTypeSchema = z.enum([
  'text',
  'textarea',
  'number',
  'decimal',
  'boolean',
  'date',
  'select',
  'multi-select',
  'user',
  'url',
])
export const goalStatusSchema = z.enum(['open', 'completed', 'canceled'])
export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})
export const resourceParamsSchema = organizationParamsSchema.extend({
  id: z.string().trim().min(1),
})
export const goalWorkspaceQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  starting_after: z.string().trim().min(1).optional(),
})
export const issueParamsSchema = organizationParamsSchema.extend({
  issueRef: z.string().trim().min(1),
})
export const customFieldValueParamsSchema = issueParamsSchema.extend({
  id: z.string().trim().min(1),
})

const workItemTypeMutableFields = {
  name: z.string().trim().min(1).max(100),
  iconKey: z.string().trim().min(1).max(100),
  color: z.string().trim().min(1).max(32),
  hierarchyLevel: hierarchyLevelSchema,
  description: z.string().trim().nullable(),
  isDefault: z.boolean(),
  position: z.number().int(),
}

export const createWorkItemTypeBodySchema = z.strictObject({
  key: kebabKeySchema,
  name: workItemTypeMutableFields.name,
  iconKey: workItemTypeMutableFields.iconKey,
  color: workItemTypeMutableFields.color,
  hierarchyLevel: hierarchyLevelSchema.default(1),
  description: workItemTypeMutableFields.description.optional(),
  isDefault: workItemTypeMutableFields.isDefault.optional(),
  position: workItemTypeMutableFields.position.optional(),
})
export const updateWorkItemTypeBodySchema = z
  .strictObject({
    name: workItemTypeMutableFields.name.optional(),
    iconKey: workItemTypeMutableFields.iconKey.optional(),
    color: workItemTypeMutableFields.color.optional(),
    hierarchyLevel: hierarchyLevelSchema.optional(),
    description: workItemTypeMutableFields.description.optional(),
    isDefault: workItemTypeMutableFields.isDefault.optional(),
    position: workItemTypeMutableFields.position.optional(),
  })
  .refine(nonEmptyUpdate)

export const createWorkflowStateBodySchema = z.strictObject({
  key: kebabKeySchema,
  name: z.string().trim().min(1).max(100),
  category: workflowCategorySchema,
  color: z.string().trim().min(1).max(32),
  description: z.string().trim().nullable().optional(),
  isDefault: z.boolean().optional(),
  position: z.number().int().optional(),
})
export const workflowStateListQuerySchema = z.strictObject({
  teamId: z.string().trim().min(1).optional(),
  scope: z.enum(['visible']).optional(),
})
export const updateWorkflowStateBodySchema = createWorkflowStateBodySchema
  .omit({ key: true })
  .partial()
  .refine(nonEmptyUpdate)
export const reorderWorkflowStatesBodySchema = z.strictObject({
  stateIds: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(100)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'State IDs must be unique.'
    ),
})
export const goalListQuerySchema = z.strictObject({
  projectId: z.string().trim().min(1),
  status: goalStatusSchema.optional(),
  q: z.string().trim().min(1).max(200).optional(),
  teamId: z.string().trim().min(1).optional(),
  ownerUserId: z.string().trim().min(1).optional(),
})
export const createGoalBodySchema = z.strictObject({
  projectId: z.string().trim().min(1),
  parentGoalId: z.string().trim().min(1).nullable().optional(),
  key: kebabKeySchema,
  name: z.string().trim().min(1).max(100),
  summary: z.string().trim().min(1).max(280).nullable().optional(),
  description: z.string().trim().nullable().optional(),
  status: goalStatusSchema.optional(),
  ownerUserId: z.string().trim().min(1).nullable().optional(),
  teamId: z.string().trim().min(1).nullable().optional(),
  startDate: z.number().int().nullable().optional(),
  targetDate: z.number().int().nullable().optional(),
  position: z.number().int().optional(),
})
export const updateGoalBodySchema = createGoalBodySchema
  .omit({ projectId: true, key: true })
  .partial()
  .refine(nonEmptyUpdate)
const queryBooleanSchema = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
export const deleteGoalQuerySchema = z.strictObject({
  clearIssues: queryBooleanSchema.optional(),
  actorUserId: z.string().trim().min(1).optional(),
})
export const customFieldOptionSchema = z.strictObject({
  key: kebabKeySchema,
  label: z.string().trim().min(1).max(100),
})

const customFieldMutableFields = {
  label: z.string().trim().min(1).max(100),
  fieldType: customFieldTypeSchema,
  options: z.array(customFieldOptionSchema),
  required: z.boolean(),
  description: z.string().trim().nullable(),
  position: z.number().int(),
  typeIds: z.array(z.string().trim().min(1)),
}

function validateOptionKeys(
  options: Array<{ key: string; label: string }> | undefined,
  ctx: z.RefinementCtx
) {
  if (!options) return
  const keys = options.map((option) => option.key)
  if (new Set(keys).size !== keys.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['options'],
      message: 'Custom field option keys must be unique.',
    })
  }
}

export const createCustomFieldBodySchema = z
  .strictObject({
    key: kebabKeySchema,
    label: customFieldMutableFields.label,
    fieldType: customFieldMutableFields.fieldType,
    options: customFieldMutableFields.options.optional(),
    required: customFieldMutableFields.required.optional(),
    description: customFieldMutableFields.description.optional(),
    position: customFieldMutableFields.position.optional(),
    typeIds: customFieldMutableFields.typeIds.optional(),
  })
  .superRefine((data, ctx) => {
    const optionField =
      data.fieldType === 'select' || data.fieldType === 'multi-select'
    if (optionField && (!data.options || data.options.length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Select fields require at least one option.',
      })
    }
    if (!optionField && data.options !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Options are only valid for select fields.',
      })
    }
    validateOptionKeys(data.options, ctx)
  })

export const updateCustomFieldBodySchema = z
  .strictObject({
    label: customFieldMutableFields.label.optional(),
    fieldType: customFieldMutableFields.fieldType.optional(),
    options: customFieldMutableFields.options.optional(),
    required: customFieldMutableFields.required.optional(),
    description: customFieldMutableFields.description.optional(),
    position: customFieldMutableFields.position.optional(),
    typeIds: customFieldMutableFields.typeIds.optional(),
  })
  .refine(nonEmptyUpdate)
  .superRefine((data, ctx) => validateOptionKeys(data.options, ctx))

export const customFieldValueInputSchema = z.strictObject({
  fieldId: z.string().trim().min(1),
  value: z.union([
    z.string(),
    z.number().int(),
    z.boolean(),
    z.array(z.string().trim().min(1)),
    z.null(),
  ]),
})
export const setCustomFieldValueBodySchema = customFieldValueInputSchema.extend(
  { updatedBy: z.string().trim().nullable().optional() }
)
export const setCustomFieldsBodySchema = z.strictObject({
  customFields: z.array(customFieldValueInputSchema),
  updatedBy: z.string().trim().nullable().optional(),
})
export const applyPresetBodySchema = z.strictObject({
  key: z.enum(['software-development', 'business-operations', 'general']),
})

export type CreateWorkItemTypeBody = z.infer<
  typeof createWorkItemTypeBodySchema
>
export type UpdateWorkItemTypeBody = z.infer<
  typeof updateWorkItemTypeBodySchema
>
export type CreateWorkflowStateBody = z.infer<
  typeof createWorkflowStateBodySchema
>
export type UpdateWorkflowStateBody = z.infer<
  typeof updateWorkflowStateBodySchema
>
export type CreateGoalBody = z.infer<typeof createGoalBodySchema>
export type UpdateGoalBody = z.infer<typeof updateGoalBodySchema>
export type DeleteGoalQuery = z.infer<typeof deleteGoalQuerySchema>
export type DeleteGoalOptions = {
  clearIssues?: boolean
  actorUserId?: string | null
}
export type CreateCustomFieldBody = z.infer<typeof createCustomFieldBodySchema>
export type UpdateCustomFieldBody = z.infer<typeof updateCustomFieldBodySchema>
export type CustomFieldValueInput = z.infer<typeof customFieldValueInputSchema>

export const goalVisibilityBodySchema = z.strictObject({
  clientVisible: z.boolean(),
})

export type GoalVisibilityBody = z.infer<
  typeof goalVisibilityBodySchema
>

export const createTeamWorkflowStateBodySchema = createWorkflowStateBodySchema
export const updateTeamWorkflowStateBodySchema = z
  .strictObject({
    name: createWorkflowStateBodySchema.shape.name.optional(),
    color: createWorkflowStateBodySchema.shape.color.optional(),
    description: createWorkflowStateBodySchema.shape.description,
    isDefault: z.boolean().optional(),
    position: z.number().int().optional(),
  })
  .refine(nonEmptyUpdate)
export const reorderTeamWorkflowStatesBodySchema = z.strictObject({
  stateIds: z.array(z.string().trim().min(1)).min(1).max(100),
})
export const archiveTeamWorkflowStateBodySchema = z.strictObject({
  replacementStateId: z.string().trim().min(1).optional(),
})

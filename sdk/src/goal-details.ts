import { z } from 'zod'

import {
  createListSchema,
  deletedSchema,
  goalSchema,
  type CreateGoalInput,
  type SetCustomFieldValueInput,
  type UpdateGoalInput,
} from './types.js'

export const goalDetailSchema = goalSchema.extend({
  ownerUserId: z.string().nullable(),
})
export type GoalDetail = z.infer<typeof goalDetailSchema>
export const goalDetailListSchema = createListSchema(goalDetailSchema).extend({
  next_cursor: z.string().nullable().optional(),
})

export const goalSectionSchema = z.strictObject({
  object: z.literal('projects.goal-section'),
  id: z.string(),
  tenantId: z.string(),
  goalId: z.string(),
  key: z.string(),
  title: z.string(),
  bodyMarkdown: z.string(),
  position: z.number().int(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type GoalSection = z.infer<typeof goalSectionSchema>

export const goalAcceptanceCriterionSchema = z.strictObject({
  object: z.literal('projects.goal-acceptance-criterion'),
  id: z.string(),
  tenantId: z.string(),
  goalId: z.string(),
  description: z.string(),
  position: z.number().int(),
  status: z.enum(['pending', 'passed', 'failed', 'waived']),
  verifiedAt: z.number().nullable(),
  verifiedByUserId: z.string().nullable(),
  verifiedByExecutionId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type GoalAcceptanceCriterion = z.infer<
  typeof goalAcceptanceCriterionSchema
>

export const goalDependencySchema = z.strictObject({
  object: z.literal('projects.goal-dependency'),
  id: z.string(),
  tenantId: z.string(),
  predecessorGoalId: z.string(),
  successorGoalId: z.string(),
  createdAt: z.number(),
})
export type GoalDependency = z.infer<typeof goalDependencySchema>

export const createGoalSectionInputSchema = z.strictObject({
  key: z.string().min(1),
  title: z.string().min(1),
  bodyMarkdown: z.string(),
  position: z.number().int().optional(),
})
export type CreateGoalSectionInput = z.infer<
  typeof createGoalSectionInputSchema
>
export const updateGoalSectionInputSchema = z
  .strictObject({
    title: z.string().min(1).optional(),
    bodyMarkdown: z.string().optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((value) => Object.keys(value).length > 0)
export type UpdateGoalSectionInput = z.infer<
  typeof updateGoalSectionInputSchema
>

export const createGoalAcceptanceCriterionInputSchema = z.strictObject({
  description: z.string().min(1),
  position: z.number().int().optional(),
})
export type CreateGoalAcceptanceCriterionInput = z.infer<
  typeof createGoalAcceptanceCriterionInputSchema
>
export const updateGoalAcceptanceCriterionInputSchema = z.strictObject({
  description: z.string().min(1).optional(),
  position: z.number().int().optional(),
  status: z.enum(['pending', 'passed', 'failed', 'waived']).optional(),
})
export type UpdateGoalAcceptanceCriterionInput = z.infer<
  typeof updateGoalAcceptanceCriterionInputSchema
>

export const createGoalDependencyInputSchema = z.strictObject({
  predecessorGoalId: z.string().min(1),
})
export type CreateGoalDependencyInput = z.infer<
  typeof createGoalDependencyInputSchema
>

export const goalPlanningSchema = z.strictObject({
  object: z.literal('projects.goal-planning'),
  goalId: z.string(),
  sections: z.array(goalSectionSchema),
  exitCriteria: z.array(goalAcceptanceCriterionSchema),
  dependencies: z.array(goalDependencySchema),
  hasMore: z.strictObject({
    sections: z.boolean(),
    exitCriteria: z.boolean(),
    dependencies: z.boolean(),
  }),
})
export type GoalPlanning = z.infer<typeof goalPlanningSchema>

const goalProgressSchema = z.object({
  issueCount: z.number().int().nonnegative(),
  completedIssueCount: z.number().int().nonnegative(),
  progressPercent: z.number().int().min(0).max(100),
})
export const goalSummarySchema = goalProgressSchema.extend({
  object: z.literal('projects.goal-summary'),
  goalId: z.string(),
  parentGoalId: z.string().nullable(),
  childGoals: z.array(
    goalSchema.pick({ id: true, key: true, name: true, status: true }).extend({
      progress: goalProgressSchema,
    })
  ),
})
export type GoalSummary = z.infer<typeof goalSummarySchema>

export const goalIssueSummarySchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  summary: z.string().max(280).nullable(),
  status: z.string(),
  stateName: z.string().nullable(),
  stateCategory: z.string().nullable(),
  typeName: z.string().nullable(),
  assigneeUserId: z.string().nullable(),
  priority: z.string(),
  parentIssueId: z.string().nullable(),
  subIssueCount: z.number().int().nonnegative(),
})
export type GoalIssueSummary = z.infer<typeof goalIssueSummarySchema>
export const goalWorkspaceSchema = z.strictObject({
  object: z.literal('projects.goal-workspace'),
  goal: goalDetailSchema,
  summary: goalSummarySchema,
  planning: goalPlanningSchema,
  issues: z.strictObject({
    items: z.array(goalIssueSummarySchema),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  }),
  updatedAt: z.number(),
})
export type GoalWorkspace = z.infer<typeof goalWorkspaceSchema>

export const goalCommentSchema = z.object({
  object: z.literal('projects.goal-comment'),
  id: z.string(),
  goalId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type GoalComment = z.infer<typeof goalCommentSchema>
export const goalCommentListSchema = createListSchema(
  goalCommentSchema
)

export const goalEventSchema = z.object({
  object: z.literal('projects.goal-event'),
  id: z.string(),
  goalId: z.string(),
  actorUserId: z.string().nullable(),
  type: z.string(),
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  /** Names of the records `fromValue` and `toValue` point at, on filtered reads. */
  fromName: z.string().nullable().optional(),
  toName: z.string().nullable().optional(),
  createdAt: z.number(),
})
export type GoalEvent = z.infer<typeof goalEventSchema>
export const goalEventListSchema = createListSchema(goalEventSchema)

export const goalCustomFieldSchema = z.object({
  object: z.literal('projects.goal-custom-field'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  label: z.string(),
  fieldType: z.string(),
  options: z.unknown(),
  required: z.boolean(),
  description: z.string().nullable(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type GoalCustomField = z.infer<typeof goalCustomFieldSchema>
export const goalCustomFieldListSchema = createListSchema(
  goalCustomFieldSchema
)

export const goalCustomFieldValueSchema = z.object({
  object: z.literal('projects.goal-custom-field-value'),
  id: z.string(),
  goalId: z.string(),
  fieldId: z.string(),
  fieldKey: z.string(),
  fieldType: z.string(),
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.null(),
  ]),
  updatedBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type GoalCustomFieldValue = z.infer<
  typeof goalCustomFieldValueSchema
>
export const goalCustomFieldValueListSchema = createListSchema(
  goalCustomFieldValueSchema
)

export type CreateGoalWithActorInput = CreateGoalInput & {
  ownerUserId?: string | null
  actorUserId?: string | null
}
export type UpdateGoalWithActorInput = UpdateGoalInput & {
  dryRun?: boolean
  ownerUserId?: string | null
  actorUserId?: string | null
}
export type CloneGoalInput = {
  key: string
  name: string
  actorUserId?: string | null
}
export type CreateGoalCommentInput = {
  body: string
  authorUserId: string
}
export type UpdateGoalCommentInput = {
  body: string
  actorUserId: string
}
export type CreateGoalCustomFieldInput = {
  key: string
  label: string
  fieldType:
    | 'text'
    | 'textarea'
    | 'number'
    | 'decimal'
    | 'boolean'
    | 'date'
    | 'select'
    | 'multi-select'
    | 'user'
    | 'url'
  options?: Array<{ key: string; label: string }>
  required?: boolean
  description?: string | null
  position?: number
}
export type UpdateGoalCustomFieldInput = Omit<
  Partial<CreateGoalCustomFieldInput>,
  'key'
>
export type SetGoalCustomFieldsInput = {
  customFields: SetCustomFieldValueInput[]
  updatedBy?: string | null
}

export const deleteGoalInputSchema = z.strictObject({
  clearIssues: z.boolean().optional(),
  actorUserId: z.string().trim().min(1).nullable().optional(),
})
export type DeleteGoalInput = z.infer<typeof deleteGoalInputSchema>

export const goalDeletedSchema = deletedSchema.extend({
  object: z.literal('projects.goal'),
  clearedIssueCount: z.number().int().nonnegative(),
})
export type GoalDeleted = z.infer<typeof goalDeletedSchema>

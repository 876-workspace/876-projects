import { z } from 'zod'

import {
  createListSchema,
  milestoneSchema,
  type CreateMilestoneInput,
  type SetCustomFieldValueInput,
  type UpdateMilestoneInput,
} from './types'

export const milestoneDetailSchema = milestoneSchema.extend({
  ownerUserId: z.string().nullable(),
})
export type MilestoneDetail = z.infer<typeof milestoneDetailSchema>
export const milestoneDetailListSchema = createListSchema(milestoneDetailSchema)

export const milestoneSectionSchema = z.strictObject({
  object: z.literal('projects.milestone-section'),
  id: z.string(),
  tenantId: z.string(),
  milestoneId: z.string(),
  key: z.string(),
  title: z.string(),
  bodyMarkdown: z.string(),
  position: z.number().int(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type MilestoneSection = z.infer<typeof milestoneSectionSchema>

export const milestoneAcceptanceCriterionSchema = z.strictObject({
  object: z.literal('projects.milestone-acceptance-criterion'),
  id: z.string(),
  tenantId: z.string(),
  milestoneId: z.string(),
  description: z.string(),
  position: z.number().int(),
  status: z.enum(['pending', 'passed', 'failed', 'waived']),
  verifiedAt: z.number().nullable(),
  verifiedByUserId: z.string().nullable(),
  verifiedByExecutionId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type MilestoneAcceptanceCriterion = z.infer<
  typeof milestoneAcceptanceCriterionSchema
>

export const milestoneDependencySchema = z.strictObject({
  object: z.literal('projects.milestone-dependency'),
  id: z.string(),
  tenantId: z.string(),
  predecessorMilestoneId: z.string(),
  successorMilestoneId: z.string(),
  createdAt: z.number(),
})
export type MilestoneDependency = z.infer<typeof milestoneDependencySchema>

export const createMilestoneSectionInputSchema = z.strictObject({
  key: z.string().min(1),
  title: z.string().min(1),
  bodyMarkdown: z.string(),
  position: z.number().int().optional(),
})
export type CreateMilestoneSectionInput = z.infer<
  typeof createMilestoneSectionInputSchema
>
export const updateMilestoneSectionInputSchema = z
  .strictObject({
    title: z.string().min(1).optional(),
    bodyMarkdown: z.string().optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((value) => Object.keys(value).length > 0)
export type UpdateMilestoneSectionInput = z.infer<
  typeof updateMilestoneSectionInputSchema
>

export const createMilestoneAcceptanceCriterionInputSchema = z.strictObject({
  description: z.string().min(1),
  position: z.number().int().optional(),
})
export type CreateMilestoneAcceptanceCriterionInput = z.infer<
  typeof createMilestoneAcceptanceCriterionInputSchema
>
export const updateMilestoneAcceptanceCriterionInputSchema = z.strictObject({
  description: z.string().min(1).optional(),
  position: z.number().int().optional(),
  status: z.enum(['pending', 'passed', 'failed', 'waived']).optional(),
})
export type UpdateMilestoneAcceptanceCriterionInput = z.infer<
  typeof updateMilestoneAcceptanceCriterionInputSchema
>

export const createMilestoneDependencyInputSchema = z.strictObject({
  predecessorMilestoneId: z.string().min(1),
})
export type CreateMilestoneDependencyInput = z.infer<
  typeof createMilestoneDependencyInputSchema
>

export const milestonePlanningSchema = z.strictObject({
  object: z.literal('projects.milestone-planning'),
  milestoneId: z.string(),
  sections: z.array(milestoneSectionSchema),
  exitCriteria: z.array(milestoneAcceptanceCriterionSchema),
  dependencies: z.array(milestoneDependencySchema),
  hasMore: z.strictObject({
    sections: z.boolean(),
    exitCriteria: z.boolean(),
    dependencies: z.boolean(),
  }),
})
export type MilestonePlanning = z.infer<typeof milestonePlanningSchema>

export const milestoneSummarySchema = z.object({
  object: z.literal('projects.milestone-summary'),
  milestoneId: z.string(),
  issueCount: z.number().int().nonnegative(),
  completedIssueCount: z.number().int().nonnegative(),
  progressPercent: z.number().int().min(0).max(100),
})
export type MilestoneSummary = z.infer<typeof milestoneSummarySchema>

export const milestoneIssueSummarySchema = z.object({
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
export type MilestoneIssueSummary = z.infer<typeof milestoneIssueSummarySchema>
export const milestoneWorkspaceSchema = z.strictObject({
  object: z.literal('projects.milestone-workspace'),
  milestone: milestoneDetailSchema,
  summary: milestoneSummarySchema,
  planning: milestonePlanningSchema,
  issues: z.strictObject({
    items: z.array(milestoneIssueSummarySchema),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  }),
  updatedAt: z.number(),
})
export type MilestoneWorkspace = z.infer<typeof milestoneWorkspaceSchema>

export const milestoneCommentSchema = z.object({
  object: z.literal('projects.milestone-comment'),
  id: z.string(),
  milestoneId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type MilestoneComment = z.infer<typeof milestoneCommentSchema>
export const milestoneCommentListSchema = createListSchema(
  milestoneCommentSchema
)

export const milestoneEventSchema = z.object({
  object: z.literal('projects.milestone-event'),
  id: z.string(),
  milestoneId: z.string(),
  actorUserId: z.string().nullable(),
  type: z.string(),
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  createdAt: z.number(),
})
export type MilestoneEvent = z.infer<typeof milestoneEventSchema>
export const milestoneEventListSchema = createListSchema(milestoneEventSchema)

export const milestoneCustomFieldSchema = z.object({
  object: z.literal('projects.milestone-custom-field'),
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
export type MilestoneCustomField = z.infer<typeof milestoneCustomFieldSchema>
export const milestoneCustomFieldListSchema = createListSchema(
  milestoneCustomFieldSchema
)

export const milestoneCustomFieldValueSchema = z.object({
  object: z.literal('projects.milestone-custom-field-value'),
  id: z.string(),
  milestoneId: z.string(),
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
export type MilestoneCustomFieldValue = z.infer<
  typeof milestoneCustomFieldValueSchema
>
export const milestoneCustomFieldValueListSchema = createListSchema(
  milestoneCustomFieldValueSchema
)

export type CreateMilestoneWithActorInput = CreateMilestoneInput & {
  ownerUserId?: string | null
  actorUserId?: string | null
}
export type UpdateMilestoneWithActorInput = UpdateMilestoneInput & {
  ownerUserId?: string | null
  actorUserId?: string | null
}
export type CloneMilestoneInput = {
  key: string
  name: string
  actorUserId?: string | null
}
export type CreateMilestoneCommentInput = {
  body: string
  authorUserId: string
}
export type UpdateMilestoneCommentInput = {
  body: string
  actorUserId: string
}
export type CreateMilestoneCustomFieldInput = {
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
export type UpdateMilestoneCustomFieldInput = Omit<
  Partial<CreateMilestoneCustomFieldInput>,
  'key'
>
export type SetMilestoneCustomFieldsInput = {
  customFields: SetCustomFieldValueInput[]
  updatedBy?: string | null
}

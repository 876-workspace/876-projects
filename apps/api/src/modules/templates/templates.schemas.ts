import {
  savedViewDisplaySchema,
  savedViewFilterSchemaFor,
} from '@876/projects/contracts'
import { z } from 'zod'

import { validateExternalUrl } from '../coordination/index.js'

export const DAY_SECONDS = 86400
export const TEMPLATE_SCHEMA_VERSION = 1 as const

const kebabKeySchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const templateKeySchema = kebabKeySchema
const refSchema = z.string().trim().min(1).max(80)
const offsetDaysSchema = z.number().int().min(-3650).max(36500)
const durationDaysSchema = z.number().int().min(0).max(36500)

export const templateIssuePrioritySchema = z.enum([
  'none',
  'low',
  'medium',
  'high',
  'urgent',
])

// Issue templates are separate from project template definitions: they describe
// defaults for a single Issue and a bounded set of direct children.
const issueTemplateDefaultsSchema = z.strictObject({
  titlePrefix: z.string().trim().max(300).optional(),
  description: z.string().max(10000).nullable().optional(),
  typeKey: kebabKeySchema.optional(),
  stateKey: kebabKeySchema.optional(),
  priority: templateIssuePrioritySchema.optional(),
  estimate: z.number().int().min(0).max(100).nullable().optional(),
  labelIds: z.array(z.string().trim().min(1)).max(50).optional(),
  assigneeUserId: z.string().trim().min(1).nullable().optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
})

export const issueTemplateDefinitionSchema = z.strictObject({
  schemaVersion: z.literal(TEMPLATE_SCHEMA_VERSION),
  defaults: issueTemplateDefaultsSchema,
  subIssues: z.array(z.strictObject({
    title: z.string().trim().min(1).max(300),
    defaults: issueTemplateDefaultsSchema.omit({ titlePrefix: true }).optional(),
  })).max(20).optional(),
})

export type IssueTemplateDefinition = z.infer<typeof issueTemplateDefinitionSchema>

export const createIssueTemplateBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  teamId: z.string().trim().min(1).nullable().optional(),
  definition: issueTemplateDefinitionSchema,
})

export const updateIssueTemplateBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    definition: issueTemplateDefinitionSchema.optional(),
  })

  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })

export const issueTemplateListQuerySchema = z.strictObject({
  teamId: z.string().trim().min(1).optional(),
})

export const issueTemplateParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
})

export const teamIssueTemplateDefaultsParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  teamId: z.string().trim().min(1),
})

export const teamIssueTemplateDefaultsBodySchema = z.strictObject({
  enabled: z.boolean(),
  memberTemplateId: z.string().trim().min(1).nullable().optional(),
  nonMemberTemplateId: z.string().trim().min(1).nullable().optional(),
})

export type TeamIssueTemplateDefaultsBody = z.infer<
  typeof teamIssueTemplateDefaultsBodySchema
>

export type CreateIssueTemplateBody = z.infer<typeof createIssueTemplateBodySchema>
export type UpdateIssueTemplateBody = z.infer<typeof updateIssueTemplateBodySchema>

export const templateDependencyTypeSchema = z.enum([
  'finish-to-start',
  'start-to-start',
  'finish-to-finish',
  'start-to-finish',
])

export const templateCustomFieldTypeSchema = z.enum([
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

export const templateBudgetScopeSchema = z.enum(['project', 'goal'])

export const templateGoalSchema = z.strictObject({
  ref: refSchema,
  key: kebabKeySchema,
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000).nullable().optional(),
  startOffsetDays: offsetDaysSchema.optional(),
  durationDays: durationDaysSchema.nullable().optional(),
  position: z.number().int().optional(),
})

export const templateTaskListSchema = z.strictObject({
  ref: refSchema,
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000).nullable().optional(),
  goalRef: refSchema.nullable().optional(),
  startOffsetDays: offsetDaysSchema.optional(),
  durationDays: durationDaysSchema.nullable().optional(),
  position: z.number().int().optional(),
})

export const templateWorkItemSchema = z.strictObject({
  ref: refSchema,
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(10000).nullable().optional(),
  typeKey: kebabKeySchema,
  stateKey: kebabKeySchema,
  priority: templateIssuePrioritySchema.optional(),
  estimate: z.number().int().min(0).max(100).nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(100)).optional(),
  goalRef: refSchema.nullable().optional(),
  taskListRef: refSchema.nullable().optional(),
  parentRef: refSchema.nullable().optional(),
  startOffsetDays: offsetDaysSchema.optional(),
  dueOffsetDays: offsetDaysSchema.optional(),
  durationDays: durationDaysSchema.nullable().optional(),
})

export const templateDependencySchema = z.strictObject({
  fromRef: refSchema,
  toRef: refSchema,
  type: templateDependencyTypeSchema.optional(),
  lagDays: z.number().int().min(0).max(36500).optional(),
})

export const templateCustomFieldOptionSchema = z.strictObject({
  key: kebabKeySchema,
  label: z.string().trim().min(1).max(100),
})

export const templateCustomFieldDefinitionSchema = z.strictObject({
  key: kebabKeySchema,
  label: z.string().trim().min(1).max(100),
  fieldType: templateCustomFieldTypeSchema,
  options: z.array(templateCustomFieldOptionSchema).optional(),
  required: z.boolean().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  typeKeys: z.array(kebabKeySchema).optional(),
})

export const templateBudgetDefaultSchema = z
  .strictObject({
    scope: templateBudgetScopeSchema,
    goalRef: refSchema.nullable().optional(),
    amountMinor: z.number().int().positive().nullable().optional(),
    hours: z.number().int().positive().nullable().optional(),
    thresholdPercent: z.number().int().min(1).max(100).optional(),
    periodStartOffsetDays: offsetDaysSchema.nullable().optional(),
    periodEndOffsetDays: offsetDaysSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      ((data.amountMinor ?? null) !== null) !== ((data.hours ?? null) !== null),
    { message: 'Exactly one of amountMinor or hours must be set' }
  )
  .refine(
    (data) =>
      (data.scope === 'goal' && (data.goalRef ?? null) !== null) ||
      (data.scope !== 'goal' && (data.goalRef ?? null) == null),
    {
      message: 'goalRef is required exactly when scope is goal',
      path: ['goalRef'],
    }
  )

const templateBillingMethodSchema = z.enum([
  'non-billable',
  'fixed-fee',
  'time-and-materials',
  'hourly',
  'goal-based',
])

export const templateUpdateCadenceSchema = z.enum([
  'off',
  'weekly',
  'biweekly',
  'monthly',
])

export const templatePinnedResourceSchema = z
  .strictObject({
    kind: z.literal('external-link').optional(),
    url: z.string().trim().min(1).max(2048),
    title: z.string().trim().min(1).max(200).optional(),
    position: z.number().int().min(0).max(1_000_000).optional(),
  })
  .superRefine((pin, context) => {
    // Same rule as a live external pin: http(s) only, no credentials.
    const checked = validateExternalUrl(pin.url)
    if (checked.error)
      context.addIssue({
        code: 'custom',
        path: ['url'],
        message: checked.error.description ?? 'The URL is not valid.',
      })
  })

export const templateSavedViewSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    subjectType: z.enum(['issue', 'project', 'initiative']).optional(),
    filters: z.unknown().optional(),
    display: z.record(z.string(), z.unknown()).optional(),
    position: z.number().int().min(0).max(1_000_000).optional(),
  })
  .superRefine((view, context) => {
    // Same schemas as a live saved view.
    if (view.filters !== undefined) {
      const parsed = savedViewFilterSchemaFor(
        view.subjectType ?? 'issue'
      ).safeParse(view.filters)
      if (!parsed.success)
        context.addIssue({
          code: 'custom',
          path: ['filters'],
          message: `Invalid filters: ${parsed.error.issues[0]?.message ?? 'unknown'}.`,
        })
    }
    if (view.display !== undefined) {
      const parsed = savedViewDisplaySchema.safeParse(view.display)
      if (!parsed.success)
        context.addIssue({
          code: 'custom',
          path: ['display'],
          message: `Invalid display: ${parsed.error.issues[0]?.message ?? 'unknown'}.`,
        })
    }
  })

export const templateProjectSettingsSchema = z
  .strictObject({
    description: z.string().trim().max(2000).nullable().optional(),
    memberMembershipIds: z.array(z.string().trim().min(1)).max(50).optional(),
    status: z
      .enum(['planned', 'active', 'paused', 'completed', 'canceled'])
      .optional(),
    health: z
      .enum(['no-signal', 'on-track', 'at-risk', 'off-track'])
      .optional(),
    updateCadence: templateUpdateCadenceSchema.optional(),
    labels: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    pinnedResources: z.array(templatePinnedResourceSchema).max(50).optional(),
    defaultSavedViews: z.array(templateSavedViewSchema).max(50).optional(),
    billingMethod: templateBillingMethodSchema.optional(),
    currency: z.string().trim().min(3).max(3).optional(),
    fixedFeeAmount: z.number().int().min(0).nullable().optional(),
  })
  .refine(
    (data) =>
      data.billingMethod !== 'fixed-fee' ||
      typeof data.fixedFeeAmount === 'number',
    {
      message: 'fixedFeeAmount is required when billingMethod is fixed-fee',
      path: ['fixedFeeAmount'],
    }
  )

export const templateDefinitionSchema = z.strictObject({
  schemaVersion: z.literal(TEMPLATE_SCHEMA_VERSION),
  project: templateProjectSettingsSchema.optional(),
  goals: z.array(templateGoalSchema).max(500).optional(),
  taskLists: z.array(templateTaskListSchema).max(500).optional(),
  workItems: z.array(templateWorkItemSchema).max(2000).optional(),
  dependencies: z.array(templateDependencySchema).max(2000).optional(),
  customFieldDefinitions: z
    .array(templateCustomFieldDefinitionSchema)
    .max(200)
    .optional(),
  budgetDefaults: z.array(templateBudgetDefaultSchema).max(200).optional(),
  pinnedResources: z.array(templatePinnedResourceSchema).max(50).optional(),
  defaultSavedViews: z.array(templateSavedViewSchema).max(50).optional(),
})

export type TemplateDefinition = z.infer<typeof templateDefinitionSchema>
export type TemplateGoal = z.infer<typeof templateGoalSchema>
export type TemplateTaskList = z.infer<typeof templateTaskListSchema>
export type TemplateWorkItem = z.infer<typeof templateWorkItemSchema>
export type TemplateDependency = z.infer<typeof templateDependencySchema>
export type TemplateProjectSettings = z.infer<
  typeof templateProjectSettingsSchema
>
export type TemplatePinnedResource = z.infer<
  typeof templatePinnedResourceSchema
>
export type TemplateSavedView = z.infer<typeof templateSavedViewSchema>
export type TemplateCustomFieldDefinition = z.infer<
  typeof templateCustomFieldDefinitionSchema
>
export type TemplateBudgetDefault = z.infer<typeof templateBudgetDefaultSchema>

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const templateParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
})

export const templateProjectParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
})

export const projectTemplateListQuerySchema = z.strictObject({
  teamId: z.string().trim().min(1).optional(),
})

const projectTemplateTeamId = z.string().trim().min(1).nullable().optional()

export const createTemplateBodySchema = z.strictObject({
  teamId: projectTemplateTeamId,
  key: templateKeySchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  definition: templateDefinitionSchema,
  sourceProjectId: z.string().trim().min(1).nullable().optional(),
})

export const updateTemplateBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    definition: templateDefinitionSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })

export const saveAsTemplateBodySchema = z.strictObject({
  teamId: projectTemplateTeamId,
  key: templateKeySchema,
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
})

const includeFlagsSchema = z.strictObject({
  includeWorkItems: z.boolean().optional(),
  includeDependencies: z.boolean().optional(),
  includeBudgets: z.boolean().optional(),
})

export const previewTemplateBodySchema = z.strictObject({
  startDate: z.number().int(),
  ...includeFlagsSchema.shape,
})

export const instantiateTemplateBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  key: z.string().trim().min(1).max(10).optional(),
  startDate: z.number().int(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
  ...includeFlagsSchema.shape,
})

export const cloneProjectBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  key: z.string().trim().min(1).max(10).optional(),
  startDate: z.number().int().nullable().optional(),
})

export type CreateTemplateBody = z.infer<typeof createTemplateBodySchema>
export type UpdateTemplateBody = z.infer<typeof updateTemplateBodySchema>
export type SaveAsTemplateBody = z.infer<typeof saveAsTemplateBodySchema>
export type PreviewTemplateBody = z.infer<typeof previewTemplateBodySchema>
export type InstantiateTemplateBody = z.infer<
  typeof instantiateTemplateBodySchema
>
export type CloneProjectBody = z.infer<typeof cloneProjectBodySchema>

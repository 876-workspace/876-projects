import {
  automationDateOffsetSchema,
  type AutomationDateOffset,
} from '@876/projects/contracts'
import { z } from 'zod'
import type { LayoutCondition } from '@876/projects/layout-rules'

export const automationTriggerInputSchema = z.enum([
  'work-item.created',
  'work-item.updated',
  'work-item.property-changed',
  'custom-record.property-changed',
  'custom-record.button-pressed',
  'work-item.state-changed',
  'goal.completed',
  'due-date.approaching',
  'date-offset',
  'time-entry.submitted',
  'budget.threshold-reached',
])

export const automationConditionInputSchema = z.strictObject({
  fieldKey: z.string().trim().min(1).max(120),
  op: z.enum(['equals', 'not-equals', 'in', 'is-empty', 'is-not-empty']),
  value: z.union([z.string(), z.array(z.string().trim().min(1))]).optional(),
})

export const automationActionInputSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('no-action') }),
  z.strictObject({
    type: z.literal('assign-github-actor'),
    overwrite: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal('set-field'),
    fieldKey: z.string().trim().min(1),
    value: z.union([
      z.string(),
      z.array(z.string().trim().min(1)),
      z.number(),
      z.boolean(),
      z.null(),
    ]),
  }),
  z.strictObject({
    type: z.literal('assign'),
    userId: z.string().trim().min(1),
  }),
  z.strictObject({
    type: z.literal('add-label'),
    label: z.string().trim().min(1),
  }),
  z.strictObject({
    type: z.literal('remove-label'),
    label: z.string().trim().min(1),
  }),
  z.strictObject({
    type: z.literal('create-reminder'),
    title: z.string().trim().min(1).max(300).optional(),
    remindAt: z.number().int().optional(),
    offsetMinutesBeforeDue: z.number().int().optional(),
  }),
  z
    .strictObject({
      type: z.literal('create-event'),
      title: z.string().trim().min(1).max(200),
      description: z.string().trim().max(10000).nullable().optional(),
      startsAt: z.number().int().nonnegative().optional(),
      daysFromNow: z.number().int().nonnegative().max(100000).optional(),
      endsAt: z.number().int().nonnegative().nullable().optional(),
    })
    .refine(
      (action) =>
        (action.startsAt === undefined) !== (action.daysFromNow === undefined),
      { message: 'Specify exactly one of startsAt or daysFromNow' }
    ),
  z.strictObject({
    type: z.literal('notify'),
    userId: z.string().trim().min(1),
    kind: z.string().trim().min(1).max(120).optional(),
    title: z.string().trim().min(1).max(300),
  }),
  z.strictObject({
    type: z.literal('call-webhook'),
    url: z.string().trim().min(1).max(2000),
  }),
  z.strictObject({
    type: z.literal('create-sub-item'),
    title: z.string().trim().min(1).max(300),
    typeKey: z.string().trim().min(1).max(100).optional(),
    assigneeUserId: z.string().trim().min(1).nullable().optional(),
  }),
])

export type AutomationActionInput = z.infer<typeof automationActionInputSchema>

export const createAutomationRuleInputSchema = z.strictObject({
  projectId: z.string().trim().min(1).nullable().optional(),
  name: z.string().trim().min(1).max(200),
  enabled: z.boolean().optional(),
  trigger: automationTriggerInputSchema,
  dateOffset: automationDateOffsetSchema.nullable().optional(),
  conditions: z.array(automationConditionInputSchema).max(50).optional(),
  actions: z.array(automationActionInputSchema).max(50),
  webhookSecret: z.string().max(500).nullable().optional(),
})

export const updateAutomationRuleInputSchema = z
  .strictObject({
    projectId: z.string().trim().min(1).nullable().optional(),
    name: z.string().trim().min(1).max(200).optional(),
    enabled: z.boolean().optional(),
    trigger: automationTriggerInputSchema.optional(),
    dateOffset: automationDateOffsetSchema.nullable().optional(),
    conditions: z.array(automationConditionInputSchema).max(50).optional(),
    actions: z.array(automationActionInputSchema).max(50).optional(),
    webhookSecret: z.string().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required.',
  })

export const testAutomationRuleInputSchema = z.strictObject({
  subjectId: z.string().trim().min(1),
  changedProperties: z
    .array(z.string().trim().min(1).max(123))
    .max(100)
    .optional(),
  projectId: z.string().trim().min(1).optional(),
})

const blueprintTransitionInputSchema = z.strictObject({
  id: z.string().nullable().optional(),
  fromStateKey: z.string().trim().min(1).nullable().optional(),
  toStateKey: z.string().trim().min(1),
  name: z.string().trim().min(1).max(200),
  requiredPermission: z.string().trim().min(1).nullable().optional(),
  requiredFieldKeys: z
    .array(z.string().trim().min(1).max(120))
    .max(100)
    .optional(),
  fieldCriteria: z.array(automationConditionInputSchema).max(20).optional(),
  requiresComment: z.boolean().optional(),
})

export const putBlueprintInputSchema = z.strictObject({
  transitions: z.array(blueprintTransitionInputSchema).max(200),
})

export type AutomationTriggerInput = z.infer<
  typeof automationTriggerInputSchema
>

export type AutomationConditionOp =
  'equals' | 'not-equals' | 'in' | 'is-empty' | 'is-not-empty'

export interface AutomationConditionInput {
  fieldKey: string
  op: AutomationConditionOp
  value?: string | string[]
}

export interface ServiceAutomationRule {
  object: string
  id: string
  projectId: string | null
  name: string
  enabled: boolean
  trigger: string
  dateOffset?: AutomationDateOffset | null
  conditions: Array<{ fieldKey: string; op: string; value?: string | string[] }>
  actions: AutomationActionInput[]
  hasWebhookSecret: boolean
  createdAt: number
  updatedAt: number
}

export interface ServiceAutomationTest {
  object: string
  ruleId: string
  subjectType: string
  subjectId: string
  matched: boolean
  scheduledAt?: number | null
  conditions: Array<{ fieldKey: string; op: string; matched: boolean }>
  plannedActions: Array<{ type: string }>
}

export interface ServiceBlueprintTransition {
  id: string
  workItemTypeId: string | null
  fromStateKey: string | null
  toStateKey: string
  name: string
  requiredPermission: string | null
  requiredFieldKeys: string[]
  fieldCriteria?: LayoutCondition[]
  requiresComment: boolean
}

export interface ServiceBlueprint {
  object: string
  workItemTypeId: string
  updatedAt: number | null
  transitions: ServiceBlueprintTransition[]
}

export interface ServiceBlueprintInput {
  transitions: Array<{
    fromStateKey?: string | null
    toStateKey: string
    name: string
    requiredPermission?: string | null
    requiredFieldKeys?: string[]
    fieldCriteria?: LayoutCondition[]
    requiresComment?: boolean
  }>
}

export interface ServiceRuleInput {
  projectId?: string | null
  name: string
  enabled?: boolean
  trigger: AutomationTriggerInput
  dateOffset?: AutomationDateOffset | null
  conditions?: AutomationConditionInput[]
  actions: AutomationActionInput[]
  webhookSecret?: string | null
}

export interface ServiceAutomationRuleDto {
  object: string
  id: string
  projectId: string | null
  name: string
  enabled: boolean
  trigger: AutomationTriggerInput
  dateOffset?: AutomationDateOffset | null
  conditions: AutomationConditionInput[]
  actions: AutomationActionInput[]
  hasWebhookSecret: boolean
  createdAt: number
  updatedAt: number
}

export interface ServiceAutomationRunDto {
  object: string
  id: string
  ruleId: string
  eventId: string
  status: 'succeeded' | 'failed' | 'skipped'
  errorCode: string | null
  attempt: number
  startedAt: number
  finishedAt: number
}

export interface AutomationRuleListDto {
  object: string
  data: ServiceAutomationRuleDto[]
}

export interface AutomationRunListDto {
  object: string
  data: ServiceAutomationRunDto[]
}

export interface CreateAutomationRuleParams {
  projectId?: string | null
  name: string
  enabled?: boolean
  trigger: AutomationTriggerInput
  conditions?: AutomationConditionInput[]
  actions: AutomationActionInput[]
  webhookSecret?: string | null
}

export interface UpdateAutomationRuleParams {
  projectId?: string | null
  name?: string
  enabled?: boolean
  trigger?: AutomationTriggerInput
  conditions?: AutomationConditionInput[]
  actions?: AutomationActionInput[]
  webhookSecret?: string | null
}

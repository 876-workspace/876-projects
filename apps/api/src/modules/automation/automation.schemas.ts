import {
  automationDateOffsetSchema,
  NOTIFICATION_REASONS,
} from '@876/projects/contracts'
import { z } from 'zod'

import { layoutConditionSchema } from '../layouts/layouts.schemas.js'
import { DEVELOPMENT_TRIGGERS } from './automation.development.js'

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const ruleParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  id: z.string().trim().min(1),
})

export const notificationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  id: z.string().trim().min(1),
})

export const automationTriggerSchema = z.enum([
  'work-item.created',
  'work-item.updated',
  'work-item.property-changed',
  'work-item.state-changed',
  ...DEVELOPMENT_TRIGGERS,
  'delivery.finalized',
  'run.completed',
  'execution.completed',
  'execution.started',
  'execution.failed',
  'execution.canceled',
  'execution.interrupted',
  'execution.quota-exhausted',
  'execution.killed',
  'goal.completed',
  'due-date.approaching',
  'date-offset',
  'time-entry.submitted',
  'budget.threshold-reached',
  'custom-record.created',
  'custom-record.updated',
  'custom-record.property-changed',
  'custom-record.button-pressed',
  'custom-record.status-changed',
])

export const automationSubjectTypeSchema = z.enum([
  'work-item',
  'goal',
  'project',
  'time-entry',
  'budget',
  'custom-record',
])

export const setFieldActionSchema = z.strictObject({
  type: z.literal('set-field'),
  fieldKey: z.string().trim().min(1).max(120),
  value: z.union([
    z.string(),
    z.array(z.string()),
    z.number(),
    z.boolean(),
    z.null(),
  ]),
})

export const assignActionSchema = z.strictObject({
  type: z.literal('assign'),
  userId: z.string().trim().min(1),
})

export const addLabelActionSchema = z.strictObject({
  type: z.literal('add-label'),
  label: z.string().trim().min(1),
})

export const removeLabelActionSchema = z.strictObject({
  type: z.literal('remove-label'),
  label: z.string().trim().min(1),
})

export const createReminderActionSchema = z.strictObject({
  type: z.literal('create-reminder'),
  title: z.string().trim().min(1).max(200).optional(),
  remindAt: z.number().int().nonnegative().optional(),
  offsetMinutesBeforeDue: z.number().int().min(0).max(525600).optional(),
})

export const createEventActionSchema = z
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
  )

export const notifyActionSchema = z.strictObject({
  type: z.literal('notify'),
  userId: z.string().trim().min(1),
  kind: z.string().trim().min(1).max(60).optional(),
  title: z.string().trim().min(1).max(200),
})

export const callWebhookActionSchema = z.strictObject({
  type: z.literal('call-webhook'),
  url: z.string().trim().url().max(2000),
})

export const createSubItemActionSchema = z.strictObject({
  type: z.literal('create-sub-item'),
  title: z.string().trim().min(1).max(300),
  typeKey: z.string().trim().min(1).optional(),
  assigneeUserId: z.string().trim().nullable().optional(),
})

/** Development rules only: records that this event intentionally does nothing. */
export const noActionActionSchema = z.strictObject({
  type: z.literal('no-action'),
})

/**
 * Assigns the GitHub actor, resolved through the admin-managed GitHub user
 * link. Never guesses by name and keeps an existing assignee unless told to overwrite.
 */
export const assignGitHubActorActionSchema = z.strictObject({
  type: z.literal('assign-github-actor'),
  overwrite: z.boolean().optional(),
})

export const automationActionSchema = z.discriminatedUnion('type', [
  noActionActionSchema,
  assignGitHubActorActionSchema,
  setFieldActionSchema,
  assignActionSchema,
  addLabelActionSchema,
  removeLabelActionSchema,
  createReminderActionSchema,
  createEventActionSchema,
  notifyActionSchema,
  callWebhookActionSchema,
  createSubItemActionSchema,
])

const branchMatcherSchema = z.strictObject({
  type: z.enum(['exact', 'regex']),
  value: z.string().min(1).max(255),
})
export const developmentConditionsSchema = z.strictObject({
  targetBranch: branchMatcherSchema.optional(),
  sourceBranch: branchMatcherSchema.optional(),
  repositoryId: z.string().trim().min(1).optional(),
  draft: z.boolean().optional(),
})
export const ruleModeSchema = z.enum(['active', 'shadow'])

export const previewRuleBodySchema = z.strictObject({
  trigger: z.enum(DEVELOPMENT_TRIGGERS),
  projectId: z.string().trim().min(1).nullable().optional(),
  teamId: z.string().trim().min(1).nullable().optional(),
  repositoryId: z.string().trim().min(1).nullable().optional(),
  targetBranch: z.string().min(1).max(255).nullable().optional(),
  sourceBranch: z.string().min(1).max(255).nullable().optional(),
  draft: z.boolean().nullable().optional(),
})

export const createRuleBodySchema = z.strictObject({
  mode: ruleModeSchema.optional(),
  priority: z.number().int().min(-1000).max(1000).optional(),
  teamId: z.string().trim().min(1).nullable().optional(),
  developmentConditions: developmentConditionsSchema.optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  name: z.string().trim().min(1).max(120),
  enabled: z.boolean().optional(),
  trigger: automationTriggerSchema,
  dateOffset: automationDateOffsetSchema.nullable().optional(),
  conditions: z.array(layoutConditionSchema).max(25).optional(),
  actions: z.array(automationActionSchema).min(1).max(10),
  webhookSecret: z.string().min(1).max(500).nullable().optional(),
})

export const updateRuleBodySchema = z
  .strictObject({
    mode: ruleModeSchema.optional(),
    priority: z.number().int().min(-1000).max(1000).optional(),
    teamId: z.string().trim().min(1).nullable().optional(),
    developmentConditions: developmentConditionsSchema.optional(),
    projectId: z.string().trim().min(1).nullable().optional(),
    name: z.string().trim().min(1).max(120).optional(),
    enabled: z.boolean().optional(),
    trigger: automationTriggerSchema.optional(),
    dateOffset: automationDateOffsetSchema.nullable().optional(),
    conditions: z.array(layoutConditionSchema).max(25).optional(),
    actions: z.array(automationActionSchema).min(1).max(10).optional(),
    webhookSecret: z.string().min(1).max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })

export const testRuleBodySchema = z.strictObject({
  subjectId: z.string().trim().min(1),
  changedProperties: z
    .array(z.string().trim().min(1).max(123))
    .max(100)
    .optional(),
})

export const listNotificationsQuerySchema = z.strictObject({
  userId: z.string().trim().min(1),
})

export const inboxListQuerySchema = z.strictObject({
  userId: z.string().trim().min(1),
  state: z.enum(['inbox', 'done', 'snoozed']).optional(),
  reason: z.enum(NOTIFICATION_REASONS).optional(),
  cursor: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const snoozeNotificationBodySchema = z.strictObject({
  /** Unix seconds; the item is hidden until then. */
  until: z.number().int().positive(),
})

export const markNotificationsDoneBodySchema = z.strictObject({
  reason: z.enum(NOTIFICATION_REASONS).optional(),
  kind: z.string().trim().min(1).max(100).optional(),
  groupKey: z.string().trim().min(1).max(300).optional(),
})

export const drainBodySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(200).optional(),
})

export type AutomationTrigger = z.infer<typeof automationTriggerSchema>
export type AutomationSubjectType = z.infer<typeof automationSubjectTypeSchema>
export type AutomationAction = z.infer<typeof automationActionSchema>
export type CreateRuleBody = z.infer<typeof createRuleBodySchema>
export type UpdateRuleBody = z.infer<typeof updateRuleBodySchema>
export type PreviewRuleBody = z.infer<typeof previewRuleBodySchema>
export type TestRuleBody = z.infer<typeof testRuleBodySchema>

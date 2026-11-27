import { z } from 'zod'

import { customFieldValueInputSchema } from '../work-structure/work-structure.schemas.js'

/** Actor types accepted on HTTP Issue mutations (excludes server-only `'integration'`). */
export const issueActorTypeSchema = z.enum(['user', 'agent', 'system'])

/** Persisted `IssueEvent.actorType` values, including GitHub/external integration syncs. */
export const issueEventActorTypeSchema = z.enum([
  ...issueActorTypeSchema.options,
  'integration',
])

export const issueEventTypeSchema = z.enum([
  'created',
  'deleted',
  'archived',
  'restored',
  'title-changed',
  'description-changed',
  'due-date-changed',
  'status-changed',
  'closed',
  'reopened',
  'priority-changed',
  'work-kind-changed',
  'assigned',
  'unassigned',
  'project-changed',
  'issue.team_changed',
  'goal-changed',
  'task-list-changed',
  'cycle-changed',
  'release-changed',
  'introduced-in-release-changed',
  'labeled',
  'unlabeled',
  'properties-changed',
  'identifier-changed',
  'visibility-changed',
  'parent-changed',
  'relation-added',
  'relation-removed',
  'duplicate-marked',
  'dependency-added',
  'dependency-updated',
  'dependency-removed',
  'plan.superseded',
  'github-issue-published',
  'github-issue-linked',
  'github-issue-updated',
  'github-issue-closed-remotely',
  'github-issue-reopened-remotely',
  'github-issue-refreshed',
  'github-issue-unlinked',
])

export const issueActorSchema = z.strictObject({
  type: issueActorTypeSchema,
  id: z.string().trim().min(1).nullable().optional(),
})

export const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

export const issueParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  issueRef: z.string().trim().min(1),
})

export const issueStatusSchema = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

export const issuePrioritySchema = z.enum([
  'none',
  'low',
  'medium',
  'high',
  'urgent',
])

export const issueOrderSchema = z.enum([
  'manual',
  'updated',
  'created',
  'priority',
])

export const issueWorkKindSchema = z.enum([
  'cleanup',
  'refactor',
  'documentation',
  'testing',
  'performance',
  'security',
  'infrastructure',
  'migration',
  'design',
  'investigation',
])

export const listIssuesQuerySchema = z
  .strictObject({
    filter: z.string().min(1).optional(),
    github: z.enum(['linked', 'not-linked', 'open', 'closed']).optional(),
    project: z.string().trim().min(1).optional(),
    team: z.string().trim().min(1).optional(),
    team_id: z.string().trim().min(1).optional(),
    goalId: z.string().trim().min(1).optional(),
    cycleId: z.string().trim().min(1).optional(),
    releaseId: z.string().trim().min(1).optional(),
    release: z.string().trim().min(1).optional(),
    typeKey: z.string().trim().min(1).optional(),
    workKind: z.string().trim().min(1).optional(),
    status: z.string().trim().min(1).optional(),
    status_ids: z.string().trim().min(1).optional(),
    priority: z.string().trim().min(1).optional(),
    assignee: z.string().trim().min(1).optional(),
    label: z.union([z.string(), z.array(z.string())]).optional(),
    parent: z.string().trim().min(1).optional(),
    q: z.string().trim().min(1).optional(),
    updated_since: z.coerce.number().int().nonnegative().optional(),
    include_deleted: z.enum(['true', 'false']).optional(),
    include_archived: z.enum(['true', 'false']).optional(),
    creator: z.string().trim().min(1).optional(),
    order: issueOrderSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    starting_after: z.string().trim().min(1).optional(),
    ending_before: z.string().trim().min(1).optional(),
  })
  .refine((query) => !(query.starting_after && query.ending_before), {
    message: 'starting_after and ending_before are mutually exclusive',
  })

export const createIssueBodySchema = z.strictObject({
  templateId: z.string().trim().min(1).optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  teamId: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(300),
  actor: issueActorSchema.optional(),
  summary: z.string().trim().min(1).max(280).nullable().optional(),
  description: z.string().trim().nullable().optional(),
  status: issueStatusSchema.optional(),
  typeKey: z.string().trim().min(1).optional(),
  workKind: issueWorkKindSchema.nullable().optional(),
  goalId: z.string().trim().nullable().optional(),
  taskListId: z.string().trim().nullable().optional(),
  cycleId: z.string().trim().nullable().optional(),
  releaseId: z.string().trim().nullable().optional(),
  introducedInReleaseId: z.string().trim().nullable().optional(),
  priority: issuePrioritySchema.optional(),
  assigneeUserId: z.string().trim().min(1).nullable().optional(),
  creatorUserId: z.string().trim().min(1).nullable().optional(),
  parentIssueId: z.string().trim().nullable().optional(),
  estimate: z.number().int().min(0).max(100).nullable().optional(),
  dueDate: z.number().int().nullable().optional(),
  plannedStartDate: z.number().int().nullable().optional(),
  plannedFinishDate: z.number().int().nullable().optional(),
  plannedDurationMinutes: z.number().int().min(0).nullable().optional(),
  labelIds: z.array(z.string().trim().min(1)).optional(),
  customFields: z.array(customFieldValueInputSchema).optional(),
  position: z.number().int().optional(),
})

export const issueVisibilityBodySchema = z.strictObject({
  actor: issueActorSchema.optional(),
  clientVisible: z.boolean(),
})

export type IssueVisibilityBody = z.infer<typeof issueVisibilityBodySchema>

export const updateIssueBodySchema = z
  .strictObject({
    projectId: z.string().trim().min(1).nullable().optional(),
    teamId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    summary: z.string().trim().min(1).max(280).nullable().optional(),
    description: z.string().trim().nullable().optional(),
    status: z.string().trim().min(1).optional(),
    typeKey: z.string().trim().min(1).optional(),
    workKind: issueWorkKindSchema.nullable().optional(),
    goalId: z.string().trim().nullable().optional(),
    taskListId: z.string().trim().nullable().optional(),
    cycleId: z.string().trim().nullable().optional(),
  releaseId: z.string().trim().nullable().optional(),
  introducedInReleaseId: z.string().trim().nullable().optional(),
    priority: issuePrioritySchema.optional(),
    assigneeUserId: z.string().trim().min(1).nullable().optional(),
    creatorUserId: z.string().trim().min(1).nullable().optional(),
    parentIssueId: z.string().trim().nullable().optional(),
    estimate: z.number().int().min(0).max(100).nullable().optional(),
    dueDate: z.number().int().nullable().optional(),
    plannedStartDate: z.number().int().nullable().optional(),
    plannedFinishDate: z.number().int().nullable().optional(),
    plannedDurationMinutes: z.number().int().min(0).nullable().optional(),
    labelIds: z.array(z.string().trim().min(1)).optional(),
    customFields: z.array(customFieldValueInputSchema).optional(),
    position: z.number().int().optional(),
    expectedRevision: z.number().int().min(0).optional(),
    actorUserId: z.string().trim().min(1).nullable().optional(),
    actor: issueActorSchema.optional(),
    comment: z.string().trim().max(10000).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })

export type IssueStatus = z.infer<typeof issueStatusSchema>
export type IssuePriority = z.infer<typeof issuePrioritySchema>
export type IssueOrder = z.infer<typeof issueOrderSchema>
export type IssueWorkKind = z.infer<typeof issueWorkKindSchema>
export type ListIssuesQuery = z.infer<typeof listIssuesQuerySchema>
export type CreateIssueBody = z.infer<typeof createIssueBodySchema>
export const createSubIssuesBodySchema = z.strictObject({
  titles: z.array(z.string().trim().min(1).max(300)).min(1).max(50),
})
export type CreateSubIssuesBody = z.infer<typeof createSubIssuesBodySchema>
export const reorderIssueBodySchema = z
  .strictObject({
    beforeIssueRef: z.string().trim().min(1).optional(),
    afterIssueRef: z.string().trim().min(1).optional(),
  })
  .refine((body) => Boolean(body.beforeIssueRef || body.afterIssueRef), {
    message: 'Choose at least one neighbouring issue.',
  })
export type ReorderIssueBody = z.infer<typeof reorderIssueBodySchema>
export type UpdateIssueBody = z.infer<typeof updateIssueBodySchema>

export const bulkIssueOperationSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('set-status'), value: issueStatusSchema }),
  z.strictObject({
    type: z.literal('set-priority'),
    value: issuePrioritySchema,
  }),
  z.strictObject({
    type: z.literal('set-assignee'),
    userId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-project'),
    projectId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-cycle'),
    cycleId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-estimate'),
    estimate: z.number().int().min(0).max(100).nullable(),
  }),
  z.strictObject({
    type: z.literal('set-due-date'),
    dueDate: z.number().int().nullable(),
  }),
  z.strictObject({
    type: z.literal('add-label'),
    labelId: z.string().trim().min(1),
  }),
  z.strictObject({
    type: z.literal('remove-label'),
    labelId: z.string().trim().min(1),
  }),
  z.strictObject({
    type: z.literal('set-parent'),
    parentIssueId: z.string().trim().min(1).nullable(),
  }),
  z.strictObject({ type: z.literal('archive') }),
])

export const bulkUpdateIssuesBodySchema = z
  .strictObject({
    issueIds: z
      .array(z.string().trim().min(1))
      .min(1)
      .max(250)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        'Issue IDs must be unique.'
      ),
    operations: z.array(bulkIssueOperationSchema).min(1).max(10),
    operationsByIssue: z
      .record(z.string(), z.array(bulkIssueOperationSchema).min(1).max(10))
      .optional(),
    expectedRevisions: z.record(z.string(), z.number().int().min(0)).optional(),
  })
  .refine(
    (body) =>
      !body.operationsByIssue ||
      (Object.keys(body.operationsByIssue).length === body.issueIds.length &&
        body.issueIds.every(
          (id) =>
            body.operationsByIssue?.[id] &&
            body.expectedRevisions?.[id] !== undefined
        )),
    'Per-issue operations require an operation and expected revision for every issue.'
  )

export type BulkUpdateIssuesBody = z.infer<typeof bulkUpdateIssuesBodySchema>

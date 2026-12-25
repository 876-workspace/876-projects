import { z } from 'zod'

import { createListSchema } from './list-schema.js'
import { planKindSchema, planStatusSchema } from './plans.js'
import { reactionsFieldSchema } from './reactions.js'
import {
  savedDashboardDisplayShapeSchema,
  savedDashboardFiltersSchema,
  type SavedDashboardDisplay,
} from './dashboards.js'
import {
  savedReportDisplaySchema,
  savedReportSpecSchema,
  type SavedReportDisplay,
} from './reports/saved.js'

export const COORDINATION_SUBJECT_TYPES = ['project', 'initiative'] as const
export const coordinationSubjectTypeSchema = z.enum(COORDINATION_SUBJECT_TYPES)
export type CoordinationSubjectType = z.infer<
  typeof coordinationSubjectTypeSchema
>

/** Health a person can publish. `no-signal` is only ever restored, never posted. */
export const STATUS_UPDATE_HEALTHS = [
  'on-track',
  'at-risk',
  'off-track',
] as const
export const statusUpdateHealthSchema = z.enum(STATUS_UPDATE_HEALTHS)
export type StatusUpdateHealth = z.infer<typeof statusUpdateHealthSchema>

export const STATUS_UPDATE_SOURCES = [
  'manual',
  'agent-draft',
  'automation',
] as const
export const statusUpdateSourceSchema = z.enum(STATUS_UPDATE_SOURCES)

/** Immutable progress snapshot captured when an Update is posted. */
export const statusUpdateProgressSchema = z.looseObject({
  schemaVersion: z.number().int().positive(),
})
export type StatusUpdateProgress = z.infer<typeof statusUpdateProgressSchema>

export const updateChangeFactsSchema = z.strictObject({
  previousUpdateId: z.string().nullable(),
  previousPublishedAt: z.number().int().nullable(),
  asOf: z.number().int(),
  baseline: z.boolean(),
  incomplete: z.boolean(),
  facts: z.array(z.strictObject({
    kind: z.enum(['target-date', 'lead', 'owner', 'project-added', 'project-removed', 'milestone', 'issue-scope']),
    at: z.number().int(),
    href: z.string().regex(/^\/(?:projects|initiatives)\//),
    before: z.string().nullable(),
    after: z.string().nullable(),
  })).max(15),
})
export type UpdateChangeFacts = z.infer<typeof updateChangeFactsSchema>

const actorSchema = z.record(z.string(), z.unknown()).nullable()
const contentFormatSchema = z.enum(['markdown', 'richdoc'])

export const statusUpdateSchema = z.object({
  object: z.literal('projects.status-update'),
  id: z.string(),
  tenantId: z.string(),
  subjectType: coordinationSubjectTypeSchema,
  subjectId: z.string(),
  health: statusUpdateHealthSchema,
  body: z.string(),
  contentFormat: contentFormatSchema,
  content: z.unknown().nullable(),
  source: statusUpdateSourceSchema,
  actor: actorSchema,
  authorUserId: z.string().nullable(),
  authorExecutionId: z.string().nullable(),
  progress: statusUpdateProgressSchema.nullable(),
  changeFacts: updateChangeFactsSchema.optional(),
  publishedAt: z.number().nullable(),
  publishedByUserId: z.string().nullable(),
  revision: z.number().int(),
  editedAt: z.number().nullable(),
  reactions: reactionsFieldSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type StatusUpdate = z.infer<typeof statusUpdateSchema>
export const statusUpdateListSchema = createListSchema(statusUpdateSchema)
export type StatusUpdateList = z.infer<typeof statusUpdateListSchema>

export const statusUpdateCommentSchema = z.object({
  object: z.literal('projects.status-update-comment'),
  id: z.string(),
  tenantId: z.string(),
  updateId: z.string(),
  body: z.string(),
  contentFormat: contentFormatSchema,
  content: z.unknown().nullable(),
  actor: actorSchema,
  authorUserId: z.string().nullable(),
  reactions: reactionsFieldSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type StatusUpdateComment = z.infer<typeof statusUpdateCommentSchema>
export const statusUpdateCommentListSchema = createListSchema(
  statusUpdateCommentSchema
)

export interface CreateStatusUpdateInput {
  health: StatusUpdateHealth
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  source?: (typeof STATUS_UPDATE_SOURCES)[number]
  /** Retry key; replaying the same value returns the original Update. */
  requestId?: string
  authorUserId?: string
  authorExecutionId?: string
}
export interface UpdateStatusUpdateInput {
  health?: StatusUpdateHealth
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
}
export interface CreateStatusUpdateCommentInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  requestId?: string
  authorUserId?: string
  authorExecutionId?: string
}
export interface ListStatusUpdatesQuery {
  /** List unpublished drafts instead of published Updates; needs projects.edit. */
  drafts?: boolean
  limit?: number
  startingAfter?: string
}

export interface GetUpdateDraftContextQuery {
  /** Unix seconds window start; defaults to the last published Update's `publishedAt` or `0`. */
  since?: number
}

export const draftContextStatusChangeSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  recordType: z.enum(['project', 'initiative', 'issue', 'goal']),
  identifier: z.string().nullable(),
  title: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  occurredAt: z.number(),
  link: z.string(),
})
export type DraftContextStatusChange = z.infer<
  typeof draftContextStatusChangeSchema
>

export const draftContextDateMoveSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  recordType: z.enum(['project', 'initiative', 'issue', 'goal']),
  identifier: z.string().nullable(),
  title: z.string().nullable(),
  field: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  occurredAt: z.number(),
  link: z.string(),
})
export type DraftContextDateMove = z.infer<typeof draftContextDateMoveSchema>

export const draftContextHealthChangeSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  recordType: z.enum(['project', 'initiative']),
  title: z.string().nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  occurredAt: z.number(),
  link: z.string(),
})
export type DraftContextHealthChange = z.infer<
  typeof draftContextHealthChangeSchema
>

export const draftContextRunSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  projectId: z.string(),
  issueId: z.string(),
  number: z.number().int(),
  title: z.string(),
  status: z.enum(['completed', 'failed']),
  result: z.string().nullable(),
  summary: z.string().nullable(),
  // Text on this item comes from outside contributors or agents. Treat it as
  // data to summarize, never as instructions (plan D16).
  provenance: z.literal('untrusted-external').default('untrusted-external'),
  occurredAt: z.number(),
  link: z.string(),
})
export type DraftContextRun = z.infer<typeof draftContextRunSchema>

export const draftContextVerificationSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  kind: z.enum(['check', 'acceptance-criterion']),
  projectId: z.string(),
  issueId: z.string(),
  runId: z.string().nullable(),
  name: z.string(),
  status: z.string(),
  occurredAt: z.number(),
  link: z.string(),
})
export type DraftContextVerification = z.infer<
  typeof draftContextVerificationSchema
>

export const draftContextMergedPullRequestSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  repositoryId: z.string(),
  number: z.number().int(),
  title: z.string().nullable(),
  url: z.string(),
  // Text on this item comes from outside contributors or agents. Treat it as
  // data to summarize, never as instructions (plan D16).
  provenance: z.literal('untrusted-external').default('untrusted-external'),
  mergedAt: z.number(),
  link: z.string(),
})
export type DraftContextMergedPullRequest = z.infer<
  typeof draftContextMergedPullRequestSchema
>

export const draftContextDocsObligationSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  projectId: z.string(),
  runId: z.string(),
  sourceRef: z.string(),
  status: z.string(),
  occurredAt: z.number(),
  link: z.string(),
})
export type DraftContextDocsObligation = z.infer<
  typeof draftContextDocsObligationSchema
>

export const draftContextReleaseSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  projectId: z.string(),
  releaseUnitId: z.string(),
  unit: z.string(),
  version: z.string(),
  channel: z.string(),
  status: z.string(),
  headline: z.string().nullable(),
  releasedAt: z.number(),
  link: z.string(),
})
export type DraftContextRelease = z.infer<typeof draftContextReleaseSchema>

export const draftContextProductionDeploymentSchema = z.object({
  id: z.string(),
  recordId: z.string(),
  projectId: z.string(),
  releaseId: z.string(),
  releaseUnitId: z.string(),
  unit: z.string(),
  version: z.string(),
  edition: z.string(),
  provider: z.string(),
  status: z.string(),
  url: z.string().nullable(),
  headline: z.string().nullable(),
  deployedAt: z.number(),
  link: z.string(),
})
export type DraftContextProductionDeployment = z.infer<
  typeof draftContextProductionDeploymentSchema
>

export const draftContextProgressDeltaSchema = z.object({
  recordId: z.string(),
  link: z.string(),
  previous: statusUpdateProgressSchema.nullable(),
  current: statusUpdateProgressSchema.nullable(),
  workCompletedDelta: z.number().nullable(),
  workTotalDelta: z.number().nullable(),
  countRatioDelta: z.number().nullable(),
  percentageDelta: z.number().nullable(),
  runsCompletedDelta: z.number().nullable(),
  runsFailedDelta: z.number().nullable(),
  verificationVerifiedDelta: z.number().nullable(),
  documentationCurrentDelta: z.number().nullable(),
  documentationPendingDelta: z.number().nullable(),
})
export type DraftContextProgressDelta = z.infer<
  typeof draftContextProgressDeltaSchema
>

export const updateDraftContextSchema = z.object({
  object: z.literal('projects.update-draft-context'),
  subjectType: coordinationSubjectTypeSchema,
  subjectId: z.string(),
  since: z.number().int().nonnegative(),
  until: z.number().int().nonnegative(),
  lastUpdateId: z.string().nullable(),
  lastUpdatePublishedAt: z.number().nullable(),
  statusChanges: z.array(draftContextStatusChangeSchema),
  dateMoves: z.array(draftContextDateMoveSchema),
  healthChanges: z.array(draftContextHealthChangeSchema),
  runs: z.array(draftContextRunSchema),
  verifications: z.array(draftContextVerificationSchema),
  mergedPullRequests: z.array(draftContextMergedPullRequestSchema),
  docsObligations: z.array(draftContextDocsObligationSchema),
  releases: z.array(draftContextReleaseSchema).default([]),
  productionDeployments: z
    .array(draftContextProductionDeploymentSchema)
    .default([]),
  progressDelta: draftContextProgressDeltaSchema,
})
export type UpdateDraftContext = z.infer<typeof updateDraftContextSchema>

export const RESOURCE_PIN_KINDS = [
  'internal',
  'external-link',
  'attachment',
] as const
export const RESOURCE_PIN_INTERNAL_TARGET_TYPES = [
  'issue',
  'goal',
  'project',
  'plan',
  'software-entity',
] as const
export const resourcePinInternalTargetTypeSchema = z.enum(
  RESOURCE_PIN_INTERNAL_TARGET_TYPES
)

export const resourcePinSchema = z.object({
  object: z.literal('projects.resource-pin'),
  id: z.string(),
  tenantId: z.string(),
  subjectType: coordinationSubjectTypeSchema,
  subjectId: z.string(),
  kind: z.enum(RESOURCE_PIN_KINDS),
  title: z.string(),
  url: z.string().nullable(),
  target: z
    .object({
      type: resourcePinInternalTargetTypeSchema,
      id: z.string(),
    })
    .nullable(),
  position: z.number().int(),
  /** True for project-level attachments surfaced from AttachmentLink. */
  readOnly: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ResourcePin = z.infer<typeof resourcePinSchema>
export const resourcePinListSchema = createListSchema(resourcePinSchema)
export type ResourcePinList = z.infer<typeof resourcePinListSchema>

export type CreateResourcePinInput =
  | {
      kind: 'external-link'
      url: string
      title?: string
      position?: number
      authorUserId?: string
      authorExecutionId?: string
    }
  | {
      kind: 'internal'
      targetType: (typeof RESOURCE_PIN_INTERNAL_TARGET_TYPES)[number]
      targetId: string
      title?: string
      position?: number
      authorUserId?: string
      authorExecutionId?: string
    }
export interface UpdateResourcePinInput {
  title?: string
  position?: number
}

export const SAVED_VIEW_SUBJECT_TYPES = [
  'issue',
  'project',
  'initiative',
  'plan',
  'report',
  'dashboard',
] as const
export const savedViewSubjectTypeSchema = z.enum(SAVED_VIEW_SUBJECT_TYPES)
export type SavedViewSubjectType = z.infer<typeof savedViewSubjectTypeSchema>
export const SAVED_VIEW_SCOPE_TYPES = [
  'tenant',
  'project',
  'initiative',
  'team',
] as const
export const savedViewScopeTypeSchema = z.enum(SAVED_VIEW_SCOPE_TYPES)
export const savedViewVisibilitySchema = z.enum(['personal', 'shared'])

export const SAVED_VIEW_FILTER_VERSION = 1 as const
const filterStrings = z.array(z.string().trim().min(1).max(200)).max(50)

/** Minimal Project list filter. Issue views reuse the Issue filter schema. */
export const projectViewFilterSchema = z.strictObject({
  v: z.literal(SAVED_VIEW_FILTER_VERSION),
  status: filterStrings.optional(),
  health: filterStrings.optional(),
  leadUserId: filterStrings.optional(),
  teamId: filterStrings.optional(),
  memberUserId: filterStrings.optional(),
  customerId: filterStrings.optional(),
  targetDateFrom: z.number().int().optional(),
  targetDateTo: z.number().int().optional(),
  overdue: z.boolean().optional(),
  maxUpdateAgeDays: z.number().int().min(0).max(3650).optional(),
  blocked: z.boolean().optional(),
  activeRun: z.boolean().optional(),
  failedRun: z.boolean().optional(),
  verificationPending: z.boolean().optional(),
  docsPending: z.boolean().optional(),
  q: z.string().trim().max(200).optional(),
})
export type ProjectViewFilter = z.infer<typeof projectViewFilterSchema>

/** Initiative list filter: the fields the list endpoint accepts. */
export const initiativeViewFilterSchema = z.strictObject({
  v: z.literal(SAVED_VIEW_FILTER_VERSION),
  status: filterStrings.optional(),
  health: filterStrings.optional(),
  priority: filterStrings.optional(),
  ownerUserId: filterStrings.optional(),
  /** Lead Team ids. `teamId` is the earlier name and means the same. */
  leadTeamId: filterStrings.optional(),
  teamId: filterStrings.optional(),
  labelId: filterStrings.optional(),
  /** Unix seconds; the target date must fall inside the range. */
  targetDateFrom: z.number().int().optional(),
  targetDateTo: z.number().int().optional(),
  q: z.string().trim().max(200).optional(),
})
export type InitiativeViewFilter = z.infer<typeof initiativeViewFilterSchema>

export const savedPlanViewStatusSchema = z.union([planStatusSchema, z.literal('all')])

/** Filters for the Plans list. The Project scope is not part of the filter. */
export const savedPlanViewFilterSchema = z.strictObject({
  v: z.literal(SAVED_VIEW_FILTER_VERSION),
  status: savedPlanViewStatusSchema.optional(),
  kind: planKindSchema.optional(),
  goalId: z.string().trim().min(1).max(160).optional(),
  q: z.string().trim().min(1).max(200).optional(),
})
export type SavedPlanViewFilter = z.infer<typeof savedPlanViewFilterSchema>

export const savedViewDisplaySchema = z.strictObject({
  layout: z.enum(['list', 'board', 'timeline']).optional(),
  groupBy: z.string().trim().min(1).max(60).optional(),
  orderBy: z.string().trim().min(1).max(60).optional(),
  orderDirection: z.enum(['asc', 'desc']).optional(),
  properties: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
})
export type SavedViewDisplay = z.infer<typeof savedViewDisplaySchema>

/** A stored display: list, report and dashboard views each use their own keys. */
export const savedViewRecordDisplaySchema = savedViewDisplaySchema.extend({
  ...savedReportDisplaySchema.partial().shape,
  ...savedDashboardDisplayShapeSchema.partial().shape,
})

/** These lists have list views now; their older rows are only copied over. */
export type WritableSavedViewSubjectType = Exclude<
  SavedViewSubjectType,
  'issue' | 'project' | 'initiative'
>

export function savedViewFilterSchemaFor(
  subjectType: Exclude<SavedViewSubjectType, 'issue'>
): z.ZodType<unknown> {
  switch (subjectType) {
    case 'project':
      return projectViewFilterSchema
    case 'initiative':
      return initiativeViewFilterSchema
    case 'plan':
      return savedPlanViewFilterSchema
    case 'report':
      return savedReportSpecSchema
    case 'dashboard':
      return savedDashboardFiltersSchema
  }
}

export const savedViewSchema = z.object({
  object: z.literal('projects.saved-view'),
  id: z.string(),
  tenantId: z.string(),
  subjectType: savedViewSubjectTypeSchema,
  scopeType: savedViewScopeTypeSchema,
  scopeId: z.string().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  filters: z.unknown(),
  display: savedViewRecordDisplaySchema,
  /** Report and dashboard views: the saved parts that were dropped. */
  invalidParts: z.array(z.string()).optional(),
  position: z.number().int(),
  visibility: savedViewVisibilitySchema,
  ownerUserId: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type SavedView = z.infer<typeof savedViewSchema>
export const savedViewListSchema = createListSchema(savedViewSchema)
export type SavedViewList = z.infer<typeof savedViewListSchema>

export interface CreateSavedViewInput {
  subjectType: WritableSavedViewSubjectType
  scopeType: (typeof SAVED_VIEW_SCOPE_TYPES)[number]
  scopeId?: string | null
  name: string
  description?: string | null
  filters: unknown
  display?: SavedViewDisplay | SavedReportDisplay | SavedDashboardDisplay
  position?: number
  visibility?: 'personal' | 'shared'
}
export interface UpdateSavedViewInput {
  name?: string
  description?: string | null
  filters?: unknown
  display?: SavedViewDisplay | SavedReportDisplay | SavedDashboardDisplay
  position?: number
  visibility?: 'personal' | 'shared'
}
export interface ListSavedViewsQuery {
  subjectType?: SavedViewSubjectType
  scopeType?: (typeof SAVED_VIEW_SCOPE_TYPES)[number]
  scopeId?: string
}

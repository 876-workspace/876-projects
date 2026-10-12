import { externalTrackingReferenceSchema } from './types/external-work-item'
import { runDocumentationEvidenceSchema } from './documentation-evidence'
export { runDocumentationEvidenceSchema } from './documentation-evidence'
export type { RunDocumentationEvidence } from './documentation-evidence'
import type { ServiceCredential } from '@876/core/service-auth/client'
import { z } from 'zod'
import {
  runStatusSchema,
  runStrategySchema,
  executionPatternSchema,
  runOutcomeSchema,
  stepStatusSchema,
  stepKindSchema,
  taskStatusSchema,
  briefStatusSchema,
  dependencyNodeTypeSchema,
  decisionStatusSchema,
  executionRoleSchema,
  reasoningEffortSchema,
  canonicalReasoningEffortSchema,
  executionStatusSchema,
  reportOutcomeSchema,
  checkKindSchema,
  checkLevelSchema,
  checkStatusSchema,
  criterionStatusSchema,
} from './delivery-enums'
import { createListSchema } from './list-schema'
import type {
  RuntimeSelectionInput,
  AgentExecutionUsageInput,
} from './ai-execution-runtime'
import {
  aiHarnessKindSchema,
  aiHarnessStatusSchema,
  aiLifecycleSchema,
  catalogRecordClassSchema,
  executionConfigurationSchema,
  verificationStatusSchema,
} from './ai-runtime'
import {
  completionBlockerSchema,
  executionAttributionResolutionSchema,
  trackingHealthResultSchema,
  type CompletionBlocker,
} from './delivery-provenance-types'

export * from './delivery-enums'
export * from './delivery-provenance-types'
export * from './ai-runtime'
export { createListSchema } from './list-schema'

export interface ClientError {
  code: string
  message: string
  blockers?: CompletionBlocker[]
  /**
   * Caller-safe machine-readable error metadata. Conflict errors carry
   * `{ expectedRevisionId, currentRevisionId }` (IDs only, never bodies).
   */
  details?: unknown
}

export type Result<T> =
  { data: T; error: null } | { data: null; error: ClientError }

export interface ClientOptions {
  baseUrl?: string
  /** First-party service credential for the `projects` audience. Server-only. */
  credential: ServiceCredential
  fetch?: typeof fetch
  requestId?: string
}

export interface RequestOptions {
  signal?: AbortSignal
}

export const ISSUE_STATUSES = [
  'backlog',
  'todo',
  'in-progress',
  'in-review',
  'done',
  'canceled',
] as const
/**
 * Legacy software-development preset values. Workflow-state keys themselves
 * are tenant-extensible and must not be parsed with this enum at API/client
 * boundaries.
 */
export const issueStatusSchema = z.enum(ISSUE_STATUSES)
export type IssueStatus = z.infer<typeof issueStatusSchema>
export const workflowStateKeySchema = z.string().trim().min(1)
export type WorkflowStateKey = z.infer<typeof workflowStateKeySchema>

export const ISSUE_PRIORITIES = [
  'none',
  'low',
  'medium',
  'high',
  'urgent',
] as const
export const issuePrioritySchema = z.enum(ISSUE_PRIORITIES)
export type IssuePriority = z.infer<typeof issuePrioritySchema>

export const ISSUE_ORDERS = [
  'manual',
  'updated',
  'created',
  'priority',
] as const
export const issueOrderSchema = z.enum(ISSUE_ORDERS)
export type IssueOrder = z.infer<typeof issueOrderSchema>

export const WORK_KINDS = [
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
] as const
export const workKindSchema = z.enum(WORK_KINDS)
export type WorkKind = z.infer<typeof workKindSchema>

export const PROJECT_STATUSES = [
  'planned',
  'active',
  'paused',
  'completed',
  'canceled',
] as const
export const projectStatusSchema = z.enum(PROJECT_STATUSES)
export type ProjectStatus = z.infer<typeof projectStatusSchema>

export const PROJECT_HEALTHS = ['on-track', 'at-risk', 'off-track'] as const
export const projectHealthSchema = z.enum(PROJECT_HEALTHS)
export type ProjectHealth = z.infer<typeof projectHealthSchema>

export const PROJECT_MEMBER_ROLES = ['lead', 'member', 'viewer'] as const
export const projectMemberRoleSchema = z.enum(PROJECT_MEMBER_ROLES)
export type ProjectMemberRole = z.infer<typeof projectMemberRoleSchema>

export const tenantSchema = z.object({
  object: z.literal('projects.tenant'),
  id: z.string(),
  organizationId: z.string(),
  triageProjectId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Tenant = z.infer<typeof tenantSchema>

export const labelSchema = z.object({
  object: z.literal('projects.label'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  color: z.string(),
  description: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Label = z.infer<typeof labelSchema>

export const CAPTURE_STATUSES = ['inbox', 'promoted', 'discarded'] as const
export const CAPTURE_SOURCES = ['mcp', 'web', 'mobile'] as const
export const captureStatusSchema = z.enum(CAPTURE_STATUSES)
export const captureSourceSchema = z.enum(CAPTURE_SOURCES)
export const captureSchema = z.object({
  object: z.literal('capture'),
  id: z.string(),
  tenantId: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  status: captureStatusSchema,
  source: captureSourceSchema.nullable(),
  createdBy: z.string(),
  projectId: z.string().nullable(),
  promotedIssueId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Capture = z.infer<typeof captureSchema>

export const projectMemberSchema = z.object({
  object: z.literal('projects.project-member'),
  id: z.string(),
  projectId: z.string(),
  userId: z.string(),
  role: projectMemberRoleSchema,
  createdAt: z.number(),
})
export type ProjectMember = z.infer<typeof projectMemberSchema>

export const workItemTypeSchema = z.object({
  object: z.literal('projects.work-item-type'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  name: z.string(),
  iconKey: z.string(),
  color: z.string(),
  hierarchyLevel: z.number(),
  description: z.string().nullable(),
  isDefault: z.boolean(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type WorkItemType = z.infer<typeof workItemTypeSchema>

export const workflowStateSchema = z.object({
  object: z.literal('projects.workflow-state'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  name: z.string(),
  category: z.string(),
  color: z.string(),
  description: z.string().nullable(),
  isDefault: z.boolean(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type WorkflowState = z.infer<typeof workflowStateSchema>

export const milestoneSchema = z.object({
  object: z.literal('projects.milestone'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  key: z.string(),
  name: z.string(),
  summary: z.string().max(280).nullable().optional(),
  description: z.string().nullable(),
  status: z.string(),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  completedAt: z.number().nullable(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Milestone = z.infer<typeof milestoneSchema>

export const taskListProgressSchema = z.object({
  total: z.number(),
  completed: z.number(),
})
export type TaskListProgress = z.infer<typeof taskListProgressSchema>

export const taskListSchema = z.object({
  object: z.literal('task-list'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  milestoneId: z.string().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  ownerUserId: z.string().nullable(),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  progress: taskListProgressSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type TaskList = z.infer<typeof taskListSchema>

export const cycleProgressSchema = z.object({
  total: z.number(),
  completed: z.number(),
  estimatePoints: z.number(),
  completedEstimatePoints: z.number(),
})
export type CycleProgress = z.infer<typeof cycleProgressSchema>

export const cycleThroughputSchema = z.object({
  completedInWindow: z.number(),
  windowStart: z.number(),
  windowEnd: z.number(),
})
export type CycleThroughput = z.infer<typeof cycleThroughputSchema>

export const cycleSchema = z.object({
  object: z.literal('cycle'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string().nullable(),
  number: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  goal: z.string().nullable(),
  startsAt: z.number(),
  endsAt: z.number(),
  completedAt: z.number().nullable(),
  status: z.enum(['upcoming', 'active', 'completed']),
  progress: cycleProgressSchema,
  throughput: cycleThroughputSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Cycle = z.infer<typeof cycleSchema>

export const workBreakdownIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  status: z.string(),
  taskListId: z.string().nullable(),
  milestoneId: z.string().nullable(),
  parentIssueId: z.string().nullable(),
  subIssueCount: z.number(),
})
export type WorkBreakdownIssue = z.infer<typeof workBreakdownIssueSchema>

export const workBreakdownTaskListSchema = z.object({
  taskList: taskListSchema,
  issues: z.array(workBreakdownIssueSchema),
})
export type WorkBreakdownTaskList = z.infer<typeof workBreakdownTaskListSchema>

export const workBreakdownPhaseSchema = z.object({
  milestone: milestoneSchema,
  taskLists: z.array(workBreakdownTaskListSchema),
  unlistedIssues: z.array(workBreakdownIssueSchema),
})
export type WorkBreakdownPhase = z.infer<typeof workBreakdownPhaseSchema>

export const workBreakdownSchema = z.object({
  object: z.literal('work-breakdown'),
  projectId: z.string(),
  phases: z.array(workBreakdownPhaseSchema),
  unphasedTaskLists: z.array(workBreakdownTaskListSchema),
  unlistedIssues: z.array(workBreakdownIssueSchema),
})
export type WorkBreakdown = z.infer<typeof workBreakdownSchema>

export const customFieldSchema = z.object({
  object: z.literal('projects.custom-field'),
  id: z.string(),
  tenantId: z.string(),
  key: z.string(),
  label: z.string(),
  fieldType: z.string(),
  options: z.unknown(),
  required: z.boolean(),
  description: z.string().nullable(),
  position: z.number(),
  typeIds: z.array(z.string()),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomField = z.infer<typeof customFieldSchema>

export const customFieldValueSchema = z.object({
  object: z.literal('projects.custom-field-value'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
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
export type CustomFieldValue = z.infer<typeof customFieldValueSchema>

export const projectCustomFieldSchema = z.object({
  object: z.literal('projects.project-custom-field'),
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
export type ProjectCustomField = z.infer<typeof projectCustomFieldSchema>

export const projectCustomFieldValueSchema = z.object({
  object: z.literal('projects.project-custom-field-value'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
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
export type ProjectCustomFieldValue = z.infer<
  typeof projectCustomFieldValueSchema
>

const baseLayoutEntitySchema = z.enum(['project', 'phase', 'work-item'])
const customModuleLayoutEntitySchema = z
  .string()
  .regex(/^custom-module:[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
export type LayoutEntity =
  'project' | 'phase' | 'work-item' | `custom-module:${string}`
export const layoutEntitySchema = z.union([
  baseLayoutEntitySchema,
  customModuleLayoutEntitySchema,
]) as z.ZodType<LayoutEntity>

export function isCustomModuleLayoutEntity(entity: string): boolean {
  return entity.startsWith('custom-module:')
}

export function customModuleKeyFromLayoutEntity(entity: string): string | null {
  if (!isCustomModuleLayoutEntity(entity)) return null
  const key = entity.slice('custom-module:'.length)
  return key.length > 0 ? key : null
}

export const layoutFieldSchema = z.object({
  fieldKey: z.string(),
  width: z.union([z.literal(1), z.literal(2)]),
  visible: z.boolean(),
})
export type LayoutField = z.infer<typeof layoutFieldSchema>

export const layoutSectionSchema = z.object({
  key: z.string(),
  title: z.string(),
  columns: z.union([z.literal(1), z.literal(2)]),
  fields: z.array(layoutFieldSchema),
})
export type LayoutSection = z.infer<typeof layoutSectionSchema>

export const layoutConditionSchema = z.object({
  fieldKey: z.string(),
  op: z.enum(['equals', 'not-equals', 'in', 'is-empty', 'is-not-empty']),
  value: z.union([z.string(), z.array(z.string())]).optional(),
})
export type LayoutCondition = z.infer<typeof layoutConditionSchema>

export const layoutEffectSchema = z.object({
  fieldKey: z.string(),
  effect: z.enum(['show', 'hide', 'require', 'disable']),
})
export type LayoutEffect = z.infer<typeof layoutEffectSchema>

export const layoutRuleSchema = z.object({
  key: z.string(),
  when: z.array(layoutConditionSchema),
  then: z.array(layoutEffectSchema),
})
export type LayoutRule = z.infer<typeof layoutRuleSchema>

export const layoutSchema = z.object({
  object: z.literal('projects.layout'),
  id: z.string().nullable(),
  entity: layoutEntitySchema,
  workItemTypeId: z.string().nullable(),
  name: z.string(),
  version: z.number(),
  isDefault: z.boolean(),
  builtIn: z.boolean(),
  sections: z.array(layoutSectionSchema),
  rules: z.array(layoutRuleSchema),
})
export type Layout = z.infer<typeof layoutSchema>

export const projectSchema = z.object({
  object: z.literal('projects.project'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  key: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  leadUserId: z.string().nullable(),
  status: projectStatusSchema,
  health: projectHealthSchema,
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  nextIssueNumber: z.number(),
  customerId: z.string().nullable(),
  defaultWorkItemTypeId: z.string().nullable(),
  position: z.number(),
  archivedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
  memberCount: z.number(),
  customFields: z.array(projectCustomFieldValueSchema),
})
export type Project = z.infer<typeof projectSchema>

export const issueSchema = z.object({
  externalWorkItems: z.array(externalTrackingReferenceSchema).optional(),
  object: z.literal('projects.issue'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  projectKey: z.string(),
  number: z.number(),
  identifier: z.string(),
  title: z.string(),
  summary: z.string().max(280).nullable().optional(),
  description: z.string().nullable(),
  status: workflowStateKeySchema,
  typeKey: z.string(),
  workKind: workKindSchema.nullable().optional(),
  type: workItemTypeSchema.nullable(),
  state: workflowStateSchema.nullable(),
  milestone: milestoneSchema.nullable(),
  taskListId: z.string().nullable(),
  cycleId: z.string().nullable(),
  customFields: z.array(customFieldValueSchema),
  priority: issuePrioritySchema,
  assigneeUserId: z.string().nullable(),
  creatorUserId: z.string().nullable(),
  parentIssueId: z.string().nullable(),
  estimate: z.number().nullable(),
  dueDate: z.number().nullable(),
  plannedStartDate: z.number().nullable(),
  plannedFinishDate: z.number().nullable(),
  plannedDurationMinutes: z.number().nullable(),
  blocked: z.boolean(),
  relationCount: z.number(),
  dependencyCount: z.number(),
  position: z.number(),
  labels: z.array(labelSchema),
  commentCount: z.number(),
  subIssueCount: z.number(),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  canceledAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Issue = z.infer<typeof issueSchema>

export const DEVELOPMENT_LINK_KINDS = [
  'branch',
  'pull-request',
  'commit',
  'deploy',
] as const
export const developmentLinkKindSchema = z.enum(DEVELOPMENT_LINK_KINDS)
export const DEVELOPMENT_LINK_STATES = [
  'open',
  'merged',
  'closed',
  'succeeded',
  'failed',
] as const
export const developmentLinkStateSchema = z.enum(DEVELOPMENT_LINK_STATES)
export const developmentLinkSchema = z.object({
  object: z.literal('development-link'),
  id: z.string(),
  tenantId: z.string(),
  workItemId: z.string(),
  kind: developmentLinkKindSchema,
  url: z.url(),
  label: z.string().nullable(),
  externalId: z.string().nullable(),
  state: developmentLinkStateSchema.nullable(),
  implementationRunId: z.string().nullable(),
  agentExecutionId: z.string().nullable().default(null),
  repositoryId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export const developmentLinkListSchema = createListSchema(developmentLinkSchema)
export type DevelopmentLink = z.infer<typeof developmentLinkSchema>
export type CreateDevelopmentLinkInput = {
  agentExecutionId?: string | null
  kind: z.infer<typeof developmentLinkKindSchema>
  url: string
  label?: string | null
  externalId?: string | null
  state?: z.infer<typeof developmentLinkStateSchema> | null
  implementationRunId?: string | null
  repositoryId?: string | null
  metadata?: Record<string, unknown> | null
}
export type UpdateDevelopmentLinkInput = {
  agentExecutionId?: string | null
  label?: string | null
  state?: z.infer<typeof developmentLinkStateSchema> | null
  implementationRunId?: string | null
  repositoryId?: string | null
  metadata?: Record<string, unknown> | null
}

export const issueEventSchema = z.object({
  object: z.literal('projects.issue-event'),
  id: z.string(),
  issueId: z.string(),
  actorUserId: z.string().nullable(),
  type: z.string(),
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  createdAt: z.number(),
})
export type IssueEvent = z.infer<typeof issueEventSchema>

export const ISSUE_RELATION_TYPES = [
  'relates-to',
  'duplicates',
  'blocks',
] as const
export const issueRelationTypeSchema = z.enum(ISSUE_RELATION_TYPES)
export type IssueRelationType = z.infer<typeof issueRelationTypeSchema>

export const ISSUE_DEPENDENCY_TYPES = [
  'finish-to-start',
  'start-to-start',
  'finish-to-finish',
  'start-to-finish',
] as const
export const issueDependencyTypeSchema = z.enum(ISSUE_DEPENDENCY_TYPES)
export type IssueDependencyType = z.infer<typeof issueDependencyTypeSchema>

export const issueRelationSchema = z.object({
  object: z.literal('issue-relation'),
  id: z.string(),
  tenantId: z.string(),
  sourceIssueId: z.string(),
  targetIssueId: z.string(),
  type: issueRelationTypeSchema,
  createdBy: z.string().nullable(),
  createdAt: z.number(),
})
export type IssueRelation = z.infer<typeof issueRelationSchema>

export const issueDependencySchema = z.object({
  object: z.literal('issue-dependency'),
  id: z.string(),
  tenantId: z.string(),
  predecessorIssueId: z.string(),
  successorIssueId: z.string(),
  type: issueDependencyTypeSchema,
  lagMinutes: z.number(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
})
export type IssueDependency = z.infer<typeof issueDependencySchema>

export const issueDependencyViewSchema = z.object({
  predecessors: z.array(issueDependencySchema),
  successors: z.array(issueDependencySchema),
})
export type IssueDependencyView = z.infer<typeof issueDependencyViewSchema>

export const scheduleConstraintSchema = z.object({
  issueId: z.string(),
  identifier: z.string(),
  type: issueDependencyTypeSchema,
  lagMinutes: z.number(),
})
export type ScheduleConstraint = z.infer<typeof scheduleConstraintSchema>

export const scheduleSuggestionSchema = z.object({
  earliestStart: z.number().nullable(),
  earliestFinish: z.number().nullable(),
  constrainedBy: z.array(scheduleConstraintSchema),
})
export type ScheduleSuggestion = z.infer<typeof scheduleSuggestionSchema>

export const GANTT_ZOOMS = ['day', 'week', 'month'] as const
export const ganttZoomSchema = z.enum(GANTT_ZOOMS)
export type GanttZoom = z.infer<typeof ganttZoomSchema>

export const GANTT_ROW_KINDS = [
  'phase',
  'task-list',
  'work-item',
  'sub-item',
] as const
export const ganttRowKindSchema = z.enum(GANTT_ROW_KINDS)
export type GanttRowKind = z.infer<typeof ganttRowKindSchema>

export const ganttRowSchema = z.object({
  object: z.literal('gantt-row'),
  id: z.string(),
  kind: ganttRowKindSchema,
  parentRowId: z.string().nullable(),
  issueId: z.string().nullable(),
  name: z.string(),
  plannedStart: z.number().nullable(),
  plannedFinish: z.number().nullable(),
  actualStart: z.number().nullable(),
  actualFinish: z.number().nullable(),
  percentComplete: z.number(),
  isCritical: z.boolean(),
})
export type GanttRow = z.infer<typeof ganttRowSchema>

export const ganttEdgeSchema = z.object({
  object: z.literal('gantt-edge'),
  id: z.string(),
  predecessorIssueId: z.string(),
  successorIssueId: z.string(),
  type: issueDependencyTypeSchema,
  lagMinutes: z.number(),
})
export type GanttEdge = z.infer<typeof ganttEdgeSchema>

export const ganttSchema = z.object({
  object: z.literal('gantt'),
  rows: z.array(ganttRowSchema),
  edges: z.array(ganttEdgeSchema),
  criticalIssueIds: z.array(z.string()),
  range: z.object({
    start: z.number().nullable(),
    end: z.number().nullable(),
  }),
})
export type Gantt = z.infer<typeof ganttSchema>

export const baselineSchema = z.object({
  object: z.literal('projects.baseline'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  name: z.string(),
  capturedBy: z.string().nullable(),
  capturedAt: z.number(),
  note: z.string().nullable(),
  itemCount: z.number(),
})
export type Baseline = z.infer<typeof baselineSchema>

export const baselineItemSchema = z.object({
  object: z.literal('projects.baseline-item'),
  id: z.string(),
  baselineId: z.string(),
  issueId: z.string(),
  plannedStartDate: z.number().nullable(),
  plannedFinishDate: z.number().nullable(),
  plannedDurationMinutes: z.number().nullable(),
  status: z.string(),
})
export type BaselineItem = z.infer<typeof baselineItemSchema>

export const baselineDetailSchema = baselineSchema.extend({
  items: z.array(baselineItemSchema),
})
export type BaselineDetail = z.infer<typeof baselineDetailSchema>

export const baselineComparisonItemSchema = z.object({
  object: z.literal('baseline-comparison-item'),
  issueId: z.string(),
  identifier: z.string(),
  baselineStart: z.number().nullable(),
  baselineFinish: z.number().nullable(),
  currentStart: z.number().nullable(),
  currentFinish: z.number().nullable(),
  startVarianceMinutes: z.number().nullable(),
  finishVarianceMinutes: z.number().nullable(),
})
export type BaselineComparisonItem = z.infer<
  typeof baselineComparisonItemSchema
>

export const baselineComparisonSchema = z.object({
  object: z.literal('baseline-comparison'),
  baselineId: z.string(),
  projectId: z.string(),
  items: z.array(baselineComparisonItemSchema),
})
export type BaselineComparison = z.infer<typeof baselineComparisonSchema>

export const commentSchema = z.object({
  object: z.literal('projects.comment'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Comment = z.infer<typeof commentSchema>

export const presetSchema = z.object({
  key: z.enum(['software-development', 'business-operations', 'general']),
  name: z.string(),
  workItemTypes: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      iconKey: z.string(),
      color: z.string(),
      hierarchyLevel: z.number(),
      isDefault: z.boolean(),
      position: z.number(),
    })
  ),
  workflowStates: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      category: z.string(),
      color: z.string(),
      isDefault: z.boolean(),
      position: z.number(),
    })
  ),
  customFields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      fieldType: z.string(),
      position: z.number(),
    })
  ),
})
export type Preset = z.infer<typeof presetSchema>

export const deletedSchema = z.object({
  object: z.string(),
  id: z.string(),
  deleted: z.literal(true),
})
export type Deleted = z.infer<typeof deletedSchema>

export const listEnvelopeSchema = z.object({
  object: z.literal('list'),
  data: z.array(z.unknown()),
  has_more: z.boolean(),
  total_count: z.number().nullable(),
  url: z.string(),
})

export const tenantListSchema = createListSchema(tenantSchema)
export type TenantList = z.infer<typeof tenantListSchema>

export const projectListSchema = createListSchema(projectSchema)
export type ProjectList = z.infer<typeof projectListSchema>

export const projectMemberListSchema = createListSchema(projectMemberSchema)
export type ProjectMemberList = z.infer<typeof projectMemberListSchema>

export const issueListSchema = createListSchema(issueSchema)
export type IssueList = z.infer<typeof issueListSchema>

export const issueEventListSchema = createListSchema(issueEventSchema)
export type IssueEventList = z.infer<typeof issueEventListSchema>

export const issueRelationListSchema = createListSchema(issueRelationSchema)
export type IssueRelationList = z.infer<typeof issueRelationListSchema>

export const commentListSchema = createListSchema(commentSchema)
export type CommentList = z.infer<typeof commentListSchema>

export const labelListSchema = createListSchema(labelSchema)
export type LabelList = z.infer<typeof labelListSchema>
export const captureListSchema = createListSchema(captureSchema)
export type CaptureList = z.infer<typeof captureListSchema>

export const workItemTypeListSchema = createListSchema(workItemTypeSchema)
export type WorkItemTypeList = z.infer<typeof workItemTypeListSchema>

export const workflowStateListSchema = createListSchema(workflowStateSchema)
export type WorkflowStateList = z.infer<typeof workflowStateListSchema>

export const milestoneListSchema = createListSchema(milestoneSchema)
export type MilestoneList = z.infer<typeof milestoneListSchema>

export const taskListListSchema = createListSchema(taskListSchema)
export type TaskListList = z.infer<typeof taskListListSchema>

export const cycleListSchema = createListSchema(cycleSchema)
export type CycleList = z.infer<typeof cycleListSchema>

export const customFieldListSchema = createListSchema(customFieldSchema)
export type CustomFieldList = z.infer<typeof customFieldListSchema>

export const customFieldValueListSchema = createListSchema(
  customFieldValueSchema
)
export type CustomFieldValueList = z.infer<typeof customFieldValueListSchema>

export const projectCustomFieldListSchema = createListSchema(
  projectCustomFieldSchema
)
export type ProjectCustomFieldList = z.infer<
  typeof projectCustomFieldListSchema
>

export const projectCustomFieldValueListSchema = createListSchema(
  projectCustomFieldValueSchema
)
export type ProjectCustomFieldValueList = z.infer<
  typeof projectCustomFieldValueListSchema
>

export const layoutListSchema = createListSchema(layoutSchema)
export type LayoutList = z.infer<typeof layoutListSchema>

export const baselineListSchema = createListSchema(baselineSchema)
export type BaselineList = z.infer<typeof baselineListSchema>

export const workflowTransitionSchema = z.object({
  object: z.literal('projects.workflow-transition'),
  id: z.string(),
  workItemTypeId: z.string().nullable(),
  fromStateKey: z.string().nullable(),
  toStateKey: z.string(),
  name: z.string(),
  requiredPermission: z.string().nullable(),
  requiredFieldKeys: z.array(z.string()),
  requiresComment: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type WorkflowTransition = z.infer<typeof workflowTransitionSchema>

export const workflowBlueprintSchema = z.object({
  object: z.literal('projects.workflow-blueprint'),
  workItemTypeId: z.string(),
  updatedAt: z.number().nullable(),
  transitions: z.array(workflowTransitionSchema),
})
export type WorkflowBlueprint = z.infer<typeof workflowBlueprintSchema>

export const automationTriggerSchema = z.enum([
  'work-item.created',
  'work-item.updated',
  'work-item.state-changed',
  'phase.completed',
  'due-date.approaching',
  'time-entry.submitted',
  'budget.threshold-reached',
  'custom-record.created',
  'custom-record.updated',
  'custom-record.status-changed',
])
export type AutomationTrigger = z.infer<typeof automationTriggerSchema>

export const automationActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('set-field'),
    fieldKey: z.string(),
    value: z.union([
      z.string(),
      z.array(z.string()),
      z.number(),
      z.boolean(),
      z.null(),
    ]),
  }),
  z.object({ type: z.literal('assign'), userId: z.string() }),
  z.object({ type: z.literal('add-label'), label: z.string() }),
  z.object({ type: z.literal('remove-label'), label: z.string() }),
  z.object({
    type: z.literal('create-reminder'),
    title: z.string().optional(),
    remindAt: z.number().optional(),
    offsetMinutesBeforeDue: z.number().optional(),
  }),
  z.object({
    type: z.literal('create-event'),
    title: z.string(),
    description: z.string().nullable().optional(),
    startsAt: z.number(),
    endsAt: z.number().nullable().optional(),
  }),
  z.object({
    type: z.literal('notify'),
    userId: z.string(),
    kind: z.string().optional(),
    title: z.string(),
  }),
  z.object({ type: z.literal('call-webhook'), url: z.string() }),
  z.object({
    type: z.literal('create-sub-item'),
    title: z.string(),
    typeKey: z.string().optional(),
    assigneeUserId: z.string().nullable().optional(),
  }),
])
export type AutomationAction = z.infer<typeof automationActionSchema>

export const automationRuleSchema = z.object({
  object: z.literal('projects.automation-rule'),
  id: z.string(),
  projectId: z.string().nullable(),
  name: z.string(),
  enabled: z.boolean(),
  trigger: automationTriggerSchema,
  conditions: z.array(layoutConditionSchema),
  actions: z.array(automationActionSchema),
  hasWebhookSecret: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AutomationRule = z.infer<typeof automationRuleSchema>

export const automationRuleListSchema = createListSchema(automationRuleSchema)
export type AutomationRuleList = z.infer<typeof automationRuleListSchema>

export const automationRunSchema = z.object({
  object: z.literal('projects.automation-run'),
  id: z.string(),
  ruleId: z.string(),
  eventId: z.string(),
  status: z.enum(['succeeded', 'failed', 'skipped']),
  errorCode: z.string().nullable(),
  attempt: z.number(),
  responseCode: z.number().nullable(),
  startedAt: z.number(),
  finishedAt: z.number(),
  durationMs: z.number(),
})
export type AutomationRun = z.infer<typeof automationRunSchema>

export const automationRunListSchema = createListSchema(automationRunSchema)
export type AutomationRunList = z.infer<typeof automationRunListSchema>

export const automationTestSchema = z.object({
  object: z.literal('projects.automation-test'),
  ruleId: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  matched: z.boolean(),
  conditions: z.array(
    z.object({ fieldKey: z.string(), op: z.string(), matched: z.boolean() })
  ),
  plannedActions: z.array(z.object({ type: z.string() })),
})
export type AutomationTest = z.infer<typeof automationTestSchema>

export const notificationSchema = z.object({
  object: z.literal('projects.notification'),
  id: z.string(),
  userId: z.string(),
  kind: z.string(),
  title: z.string(),
  subjectType: z.string().nullable(),
  subjectId: z.string().nullable(),
  readAt: z.number().nullable(),
  createdAt: z.number(),
})
export type Notification = z.infer<typeof notificationSchema>

export const notificationListSchema = createListSchema(notificationSchema)
export type NotificationList = z.infer<typeof notificationListSchema>

export const presetListSchema = z.array(presetSchema)
export type PresetList = z.infer<typeof presetListSchema>

export interface EnsureTenantInput {
  organizationId: string
}

export interface ListProjectsQuery {
  status?: ProjectStatus
  lead?: string
  q?: string
  includeArchived?: boolean
  limit?: number
  startingAfter?: string
  endingBefore?: string
}

export interface CreateProjectInput {
  name: string
  key?: string
  description?: string | null
  leadUserId?: string | null
  status?: ProjectStatus
  health?: ProjectHealth
  startDate?: number | null
  targetDate?: number | null
  customerId?: string | null
  defaultWorkItemTypeId?: string | null
  position?: number
}

export interface UpdateProjectInput {
  name?: string
  key?: string
  description?: string | null
  leadUserId?: string | null
  status?: ProjectStatus
  health?: ProjectHealth
  startDate?: number | null
  targetDate?: number | null
  customerId?: string | null
  defaultWorkItemTypeId?: string | null
  position?: number
}

export interface AddProjectMemberInput {
  userId: string
  role?: ProjectMemberRole
}

export interface ListIssuesQuery {
  github?: 'linked' | 'not-linked' | 'open' | 'closed'
  project?: string
  milestoneId?: string
  workKind?: WorkKind | WorkKind[]
  status?: WorkflowStateKey | WorkflowStateKey[]
  priority?: IssuePriority | IssuePriority[] | string | string[]
  assignee?: string
  label?: string | string[]
  parent?: string
  q?: string
  updatedSince?: number
  includeDeleted?: boolean
  order?: IssueOrder
  limit?: number
  startingAfter?: string
  endingBefore?: string
}

export interface CreateIssueInput {
  projectId?: string
  title: string
  summary?: string | null
  description?: string | null
  status?: WorkflowStateKey
  typeKey?: string
  workKind?: WorkKind | null
  milestoneId?: string | null
  taskListId?: string | null
  cycleId?: string | null
  priority?: IssuePriority
  assigneeUserId?: string | null
  creatorUserId?: string | null
  parentIssueId?: string | null
  estimate?: number | null
  dueDate?: number | null
  plannedStartDate?: number | null
  plannedFinishDate?: number | null
  plannedDurationMinutes?: number | null
  labelIds?: string[]
  customFields?: SetCustomFieldValueInput[]
  position?: number
}

export interface UpdateIssueInput {
  projectId?: string
  title?: string
  summary?: string | null
  description?: string | null
  status?: WorkflowStateKey
  typeKey?: string
  workKind?: WorkKind | null
  milestoneId?: string | null
  taskListId?: string | null
  cycleId?: string | null
  priority?: IssuePriority
  assigneeUserId?: string | null
  creatorUserId?: string | null
  parentIssueId?: string | null
  estimate?: number | null
  dueDate?: number | null
  plannedStartDate?: number | null
  plannedFinishDate?: number | null
  plannedDurationMinutes?: number | null
  labelIds?: string[]
  customFields?: SetCustomFieldValueInput[]
  position?: number
  actorUserId?: string | null
}

export interface CreateIssueRelationInput {
  targetIssueId: string
  type: IssueRelationType
  actorUserId?: string | null
}

export interface CreateIssueDependencyInput {
  predecessorIssueId: string
  successorIssueId: string
  type?: IssueDependencyType
  lagMinutes?: number
  actorUserId?: string | null
}

export interface UpdateIssueDependencyInput {
  type?: IssueDependencyType
  lagMinutes?: number
}

export interface CreateLabelInput {
  name: string
  color?: string
  description?: string | null
}

export interface UpdateLabelInput {
  name?: string
  color?: string
  description?: string | null
}

export interface CreateCaptureInput {
  title: string
  body?: string | null
  projectId?: string | null
  source?: Capture['source']
  createdBy: string
}
export interface UpdateCaptureInput {
  title?: string
  body?: string | null
  projectId?: string | null
}
export interface PromoteCaptureInput {
  projectId: string
  typeKey?: string
  status?: string
  creatorUserId?: string | null
}

export interface ListCommentsQuery {
  limit?: number
  startingAfter?: string
  endingBefore?: string
}

export interface CreateCommentInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  authorUserId?: string
}

export interface UpdateCommentInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
}

export interface CreateWorkItemTypeInput {
  key: string
  name: string
  iconKey: string
  color: string
  hierarchyLevel?: number
  description?: string | null
  isDefault?: boolean
  position?: number
}

export interface UpdateWorkItemTypeInput {
  name?: string
  iconKey?: string
  color?: string
  hierarchyLevel?: number
  description?: string | null
  isDefault?: boolean
  position?: number
}

export interface CreateWorkflowStateInput {
  key: string
  name: string
  category: 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled'
  color: string
  description?: string | null
  isDefault?: boolean
  position?: number
}

export interface UpdateWorkflowStateInput {
  name?: string
  category?: 'backlog' | 'unstarted' | 'started' | 'completed' | 'canceled'
  color?: string
  description?: string | null
  isDefault?: boolean
  position?: number
}

export interface CreateMilestoneInput {
  projectId: string
  key: string
  name: string
  summary?: string | null
  description?: string | null
  status?: 'open' | 'completed' | 'canceled'
  startDate?: number | null
  targetDate?: number | null
  position?: number
}

export interface UpdateMilestoneInput {
  name?: string
  summary?: string | null
  description?: string | null
  status?: 'open' | 'completed' | 'canceled'
  startDate?: number | null
  targetDate?: number | null
  position?: number
}

export interface MilestoneListParams {
  projectId: string
  status?: 'open' | 'completed' | 'canceled'
}

export interface TaskListListParams {
  includeArchived?: boolean
}

export interface CreateTaskListInput {
  name: string
  description?: string | null
  milestoneId?: string | null
  ownerUserId?: string | null
  startDate?: number | null
  targetDate?: number | null
  position?: number
  actorUserId?: string | null
}

export interface UpdateTaskListInput {
  name?: string
  description?: string | null
  milestoneId?: string | null
  ownerUserId?: string | null
  startDate?: number | null
  targetDate?: number | null
  position?: number
  actorUserId?: string | null
}

export interface ReorderTaskListsInput {
  orderedIds: string[]
  actorUserId?: string | null
}

export interface MoveTaskListIssuesInput {
  issueIds: string[]
  actorUserId?: string | null
}

export interface ListCyclesQuery {
  projectId?: string
  status?: 'upcoming' | 'active' | 'completed'
}

export interface CreateCycleInput {
  projectId?: string | null
  number?: number
  name: string
  description?: string | null
  goal?: string | null
  startsAt: number
  endsAt: number
  actorUserId?: string | null
}

export interface UpdateCycleInput {
  projectId?: string | null
  name?: string
  description?: string | null
  goal?: string | null
  startsAt?: number
  endsAt?: number
  completedAt?: number | null
  actorUserId?: string | null
}

export interface AssignCycleIssuesInput {
  issueIds: string[]
  actorUserId?: string | null
}

export interface CustomFieldOption {
  key: string
  label: string
}

export interface CreateCustomFieldInput {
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
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
  typeIds?: string[]
}

export interface UpdateCustomFieldInput {
  label?: string
  fieldType?: CreateCustomFieldInput['fieldType']
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
  typeIds?: string[]
}

export interface SetCustomFieldValueInput {
  fieldId: string
  value: string | number | boolean | string[] | null
}

export type CustomFieldType =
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

export interface CreateProjectCustomFieldInput {
  key: string
  label: string
  fieldType: CustomFieldType
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
}

export interface UpdateProjectCustomFieldInput {
  label?: string
  fieldType?: CustomFieldType
  options?: CustomFieldOption[]
  required?: boolean
  description?: string | null
  position?: number
}

export interface SetProjectCustomFieldValuesInput {
  customFields: SetCustomFieldValueInput[]
  updatedBy?: string | null
}

export interface LayoutFieldInput {
  fieldKey: string
  width: 1 | 2
  visible: boolean
}

export interface LayoutSectionInput {
  key: string
  title: string
  columns: 1 | 2
  fields: LayoutFieldInput[]
}

export interface LayoutConditionInput {
  fieldKey: string
  op: 'equals' | 'not-equals' | 'in' | 'is-empty' | 'is-not-empty'
  value?: string | string[]
}

export interface LayoutEffectInput {
  fieldKey: string
  effect: 'show' | 'hide' | 'require' | 'disable'
}

export interface LayoutRuleInput {
  key: string
  when: LayoutConditionInput[]
  then: LayoutEffectInput[]
}

export interface CreateLayoutInput {
  entity: LayoutEntity
  workItemTypeId?: string | null
  name: string
  sections: LayoutSectionInput[]
  rules?: LayoutRuleInput[]
  isDefault?: boolean
}

export interface UpdateLayoutInput {
  name?: string
  sections?: LayoutSectionInput[]
  rules?: LayoutRuleInput[]
}

export interface ListLayoutsQuery {
  entity?: LayoutEntity
  workItemTypeId?: string
}

export interface ResolveLayoutQuery {
  entity: LayoutEntity
  workItemTypeId?: string
}

export interface ApplyPresetInput {
  key: 'software-development' | 'business-operations' | 'general'
}

export interface GetGanttQuery {
  zoom?: GanttZoom
  includeSubItems?: boolean
}

export interface CreateBaselineInput {
  name: string
  note?: string | null
  capturedBy?: string | null
}

export const EVENT_KINDS = ['event', 'meeting'] as const
export const eventKindSchema = z.enum(EVENT_KINDS)
export type EventKind = z.infer<typeof eventKindSchema>

export const ATTENDEE_RESPONSES = [
  'invited',
  'accepted',
  'declined',
  'tentative',
] as const
export const attendeeResponseSchema = z.enum(ATTENDEE_RESPONSES)
export type AttendeeResponse = z.infer<typeof attendeeResponseSchema>

export const RECURRENCE_FREQUENCIES = [
  'daily',
  'weekly',
  'monthly',
  'yearly',
] as const
export const recurrenceFrequencySchema = z.enum(RECURRENCE_FREQUENCIES)
export type RecurrenceFrequency = z.infer<typeof recurrenceFrequencySchema>

export const recurrenceRuleSchema = z.object({
  freq: recurrenceFrequencySchema,
  interval: z.number(),
  byWeekday: z.array(z.number()),
  until: z.number().nullable(),
  count: z.number().nullable(),
})
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>

export const eventAttendeeSchema = z.object({
  object: z.literal('projects.event-attendee'),
  id: z.string(),
  eventId: z.string(),
  userId: z.string(),
  response: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type EventAttendee = z.infer<typeof eventAttendeeSchema>

export const projectEventSchema = z.object({
  object: z.literal('projects.event'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  milestoneId: z.string().nullable(),
  issueId: z.string().nullable(),
  kind: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  startsAt: z.number(),
  endsAt: z.number().nullable(),
  allDay: z.boolean(),
  location: z.string().nullable(),
  meetingUrl: z.string().nullable(),
  createdBy: z.string().nullable(),
  recurrence: recurrenceRuleSchema.nullable(),
  attendees: z.array(eventAttendeeSchema),
})
export type ProjectEvent = z.infer<typeof projectEventSchema>

export const reminderSchema = z.object({
  object: z.literal('projects.reminder'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string().nullable(),
  milestoneId: z.string().nullable(),
  eventId: z.string().nullable(),
  remindAt: z.number().nullable(),
  offsetMinutesBeforeDue: z.number().nullable(),
  recurrence: recurrenceRuleSchema.nullable(),
  channel: z.string(),
  createdBy: z.string(),
  active: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Reminder = z.infer<typeof reminderSchema>

export const dueReminderSchema = reminderSchema.extend({
  dueAt: z.number(),
})
export type DueReminder = z.infer<typeof dueReminderSchema>

export const CALENDAR_ENTRY_KINDS = [
  'project',
  'phase',
  'work-item',
  'event',
  'meeting',
] as const
export const calendarEntryKindSchema = z.enum(CALENDAR_ENTRY_KINDS)
export type CalendarEntryKind = z.infer<typeof calendarEntryKindSchema>

export const calendarEntrySchema = z.object({
  object: z.literal('calendar-entry'),
  kind: calendarEntryKindSchema,
  id: z.string(),
  occurrenceStart: z.number(),
  occurrenceEnd: z.number().nullable(),
  allDay: z.boolean(),
  title: z.string(),
  projectId: z.string(),
  issueIdentifier: z.string().optional(),
})
export type CalendarEntry = z.infer<typeof calendarEntrySchema>

export const calendarSchema = z.object({
  object: z.literal('calendar'),
  entries: z.array(calendarEntrySchema),
})
export type Calendar = z.infer<typeof calendarSchema>

export const myWorkIssueSchema = z.object({
  object: z.literal('projects.my-work-issue'),
  id: z.string(),
  projectId: z.string(),
  identifier: z.string(),
  title: z.string(),
  status: z.string(),
  dueDate: z.number().nullable(),
  plannedStartDate: z.number().nullable(),
  plannedFinishDate: z.number().nullable(),
})
export type MyWorkIssue = z.infer<typeof myWorkIssueSchema>

export const myWorkSchema = z.object({
  object: z.literal('my-work'),
  userId: z.string(),
  assignedIssues: z.array(myWorkIssueSchema),
  upcomingEvents: z.array(projectEventSchema),
  dueReminders: z.array(dueReminderSchema),
})
export type MyWork = z.infer<typeof myWorkSchema>

export const eventListSchema = createListSchema(projectEventSchema)
export type EventList = z.infer<typeof eventListSchema>

export const reminderListSchema = createListSchema(reminderSchema)
export type ReminderList = z.infer<typeof reminderListSchema>

export const dueReminderListSchema = createListSchema(dueReminderSchema)
export type DueReminderList = z.infer<typeof dueReminderListSchema>

export interface RecurrenceInput {
  freq: RecurrenceFrequency
  interval?: number
  byWeekday?: number[]
  until?: number
  count?: number
}

export interface ListEventsQuery {
  projectId?: string
}

export interface CreateEventInput {
  projectId: string
  milestoneId?: string | null
  issueId?: string | null
  kind?: EventKind
  title: string
  description?: string | null
  startsAt: number
  endsAt?: number | null
  allDay?: boolean
  location?: string | null
  meetingUrl?: string | null
  createdBy?: string | null
  recurrence?: RecurrenceInput | null
}

export interface UpdateEventInput {
  milestoneId?: string | null
  issueId?: string | null
  kind?: EventKind
  title?: string
  description?: string | null
  startsAt?: number
  endsAt?: number | null
  allDay?: boolean
  location?: string | null
  meetingUrl?: string | null
  recurrence?: RecurrenceInput | null
}

export interface AddEventAttendeeInput {
  userId: string
  response?: AttendeeResponse
}

export interface RespondEventAttendeeInput {
  response: AttendeeResponse
}

export interface CreateReminderInput {
  issueId?: string | null
  milestoneId?: string | null
  eventId?: string | null
  remindAt?: number | null
  offsetMinutesBeforeDue?: number | null
  recurrence?: RecurrenceInput | null
  channel?: 'in-app'
  createdBy: string
  active?: boolean
}

export interface UpdateReminderInput {
  issueId?: string | null
  milestoneId?: string | null
  eventId?: string | null
  remindAt?: number | null
  offsetMinutesBeforeDue?: number | null
  recurrence?: RecurrenceInput | null
  active?: boolean
}

export interface ListDueRemindersQuery {
  at?: number
  createdBy?: string
}

export interface GetCalendarQuery {
  from: number
  to: number
  projectId?: string
  kinds?: CalendarEntryKind[]
}

export const TIME_APPROVAL_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
] as const
export const timeApprovalStatusSchema = z.enum(TIME_APPROVAL_STATUSES)
export type TimeApprovalStatus = z.infer<typeof timeApprovalStatusSchema>

export const TIMESHEET_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
] as const
export const timesheetStatusSchema = z.enum(TIMESHEET_STATUSES)
export type TimesheetStatus = z.infer<typeof timesheetStatusSchema>

export const TIME_SUMMARY_GROUPS = ['project', 'user', 'issue', 'day'] as const
export const timeSummaryGroupBySchema = z.enum(TIME_SUMMARY_GROUPS)
export type TimeSummaryGroupBy = z.infer<typeof timeSummaryGroupBySchema>

export const timeEntrySchema = z.object({
  object: z.literal('projects.time-entry'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string().nullable(),
  milestoneId: z.string().nullable(),
  taskListId: z.string().nullable(),
  userId: z.string(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  durationMinutes: z.number().nullable(),
  billable: z.boolean(),
  note: z.string().nullable(),
  approvalStatus: z.string(),
  timesheetId: z.string().nullable(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type TimeEntry = z.infer<typeof timeEntrySchema>

export const timerStartResultSchema = z.object({
  stopped: timeEntrySchema.nullable(),
  started: timeEntrySchema,
})
export type TimerStartResult = z.infer<typeof timerStartResultSchema>

export const timeTotalsSchema = z.object({
  totalMinutes: z.number(),
  billableMinutes: z.number(),
  nonBillableMinutes: z.number(),
  entryCount: z.number(),
})
export type TimeTotals = z.infer<typeof timeTotalsSchema>

export const timesheetSchema = z.object({
  object: z.literal('projects.timesheet'),
  id: z.string(),
  tenantId: z.string(),
  userId: z.string(),
  periodStart: z.number(),
  periodEnd: z.number(),
  status: z.string(),
  submittedAt: z.number().nullable(),
  decidedAt: z.number().nullable(),
  decidedBy: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Timesheet = z.infer<typeof timesheetSchema>

export const timesheetDetailSchema = timesheetSchema.extend({
  entries: z.array(timeEntrySchema),
  totals: timeTotalsSchema,
})
export type TimesheetDetail = z.infer<typeof timesheetDetailSchema>

export const timesheetEventSchema = z.object({
  object: z.literal('projects.timesheet-event'),
  id: z.string(),
  tenantId: z.string(),
  timesheetId: z.string(),
  actorUserId: z.string(),
  from: z.string(),
  to: z.string(),
  note: z.string().nullable(),
  createdAt: z.number(),
})
export type TimesheetEvent = z.infer<typeof timesheetEventSchema>

export const timeSummaryGroupSchema = z.object({
  key: z.string().nullable(),
  totalMinutes: z.number(),
  billableMinutes: z.number(),
  nonBillableMinutes: z.number(),
  entryCount: z.number(),
})
export type TimeSummaryGroupResult = z.infer<typeof timeSummaryGroupSchema>

export const timeSummarySchema = z.object({
  object: z.literal('projects.time-summary'),
  groupBy: z.string(),
  from: z.number(),
  to: z.number(),
  groups: z.array(timeSummaryGroupSchema),
  totals: timeTotalsSchema,
})
export type TimeSummary = z.infer<typeof timeSummarySchema>

export const timeEntryListSchema = createListSchema(timeEntrySchema)
export type TimeEntryList = z.infer<typeof timeEntryListSchema>

export const timesheetListSchema = createListSchema(timesheetSchema)
export type TimesheetList = z.infer<typeof timesheetListSchema>

export const timesheetEventListSchema = createListSchema(timesheetEventSchema)
export type TimesheetEventList = z.infer<typeof timesheetEventListSchema>

export interface ListTimeEntriesQuery {
  userId?: string
  projectId?: string
  issueId?: string
  from?: number
  to?: number
  billable?: boolean
  approvalStatus?: TimeApprovalStatus
}

export interface CreateTimeEntryInput {
  userId: string
  projectId: string
  issueId?: string | null
  milestoneId?: string | null
  taskListId?: string | null
  startedAt: number
  endedAt: number
  durationMinutes?: number
  billable?: boolean
  note?: string | null
  createdBy?: string | null
}

export interface UpdateTimeEntryInput {
  projectId?: string
  issueId?: string | null
  milestoneId?: string | null
  taskListId?: string | null
  startedAt?: number
  endedAt?: number | null
  durationMinutes?: number | null
  billable?: boolean
  note?: string | null
}

export interface StartTimerInput {
  userId: string
  projectId: string
  issueId?: string | null
  milestoneId?: string | null
  taskListId?: string | null
  note?: string | null
  billable?: boolean
  startedAt?: number
}

export interface StopTimerInput {
  userId: string
  endedAt?: number
}

export interface GetTimeSummaryQuery {
  groupBy: TimeSummaryGroupBy
  from: number
  to: number
  userId?: string
  projectId?: string
  issueId?: string
}

export interface CreateTimesheetInput {
  userId: string
  periodStart: number
  periodEnd: number
  note?: string | null
  entryIds?: string[]
}

export interface ListTimesheetsQuery {
  userId?: string
  status?: TimesheetStatus
}

export interface ApproveTimesheetInput {
  decidedBy: string
  note?: string | null
}

export interface RejectTimesheetInput {
  decidedBy: string
  note: string
}

export const BILLING_METHODS = [
  'non-billable',
  'fixed-fee',
  'time-and-materials',
  'hourly',
  'phase-based',
] as const
export const billingMethodSchema = z.enum(BILLING_METHODS)
export type BillingMethod = z.infer<typeof billingMethodSchema>

export const BUDGET_SCOPES = ['project', 'milestone', 'user'] as const
export const budgetScopeSchema = z.enum(BUDGET_SCOPES)
export type BudgetScope = z.infer<typeof budgetScopeSchema>

export const RATE_SCOPES = ['project', 'user', 'project-user'] as const
export const rateScopeSchema = z.enum(RATE_SCOPES)
export type RateScope = z.infer<typeof rateScopeSchema>

export const projectBillingSchema = z.object({
  object: z.literal('projects.project-billing'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  billingMethod: billingMethodSchema,
  currency: z.string(),
  billingCustomerId: z.string().nullable(),
  fixedFeeAmount: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectBilling = z.infer<typeof projectBillingSchema>

export const budgetSchema = z.object({
  object: z.literal('projects.budget'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  scope: budgetScopeSchema,
  milestoneId: z.string().nullable(),
  userId: z.string().nullable(),
  amountMinor: z.number().nullable(),
  hours: z.number().nullable(),
  thresholdPercent: z.number(),
  periodStart: z.number().nullable(),
  periodEnd: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Budget = z.infer<typeof budgetSchema>

export const budgetListSchema = createListSchema(budgetSchema)
export type BudgetList = z.infer<typeof budgetListSchema>

export const rateSchema = z.object({
  object: z.literal('projects.rate'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string().nullable(),
  userId: z.string().nullable(),
  scope: rateScopeSchema,
  billRateMinor: z.number(),
  costRateMinor: z.number(),
  currency: z.string(),
  effectiveFrom: z.number().nullable(),
  effectiveTo: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Rate = z.infer<typeof rateSchema>

export const rateListSchema = createListSchema(rateSchema)
export type RateList = z.infer<typeof rateListSchema>

export const moneyPlannedActualSchema = z.object({
  plannedMinor: z.number().nullable(),
  actualMinor: z.number(),
  varianceMinor: z.number().nullable(),
})
export type MoneyPlannedActual = z.infer<typeof moneyPlannedActualSchema>

export const minutesPlannedActualSchema = z.object({
  plannedMinutes: z.number(),
  actualMinutes: z.number(),
  varianceMinutes: z.number(),
})
export type MinutesPlannedActual = z.infer<typeof minutesPlannedActualSchema>

export const budgetConsumptionSchema = z.object({
  budgetId: z.string(),
  scope: z.string(),
  kind: z.enum(['amount', 'hours']),
  spent: z.number(),
  budget: z.number(),
  percent: z.number(),
  overThreshold: z.boolean(),
  overBudget: z.boolean(),
  remaining: z.number(),
})
export type BudgetConsumption = z.infer<typeof budgetConsumptionSchema>

export const financialSummarySchema = z.object({
  object: z.literal('projects.financial-summary'),
  tenantId: z.string(),
  projectId: z.string(),
  from: z.number(),
  to: z.number(),
  minutes: minutesPlannedActualSchema,
  cost: moneyPlannedActualSchema,
  revenue: moneyPlannedActualSchema,
  unpricedMinutes: z.number(),
  budgets: z.array(budgetConsumptionSchema),
})
export type FinancialSummary = z.infer<typeof financialSummarySchema>

export const invoiceDraftSchema = z.object({
  object: z.literal('projects.invoice-draft'),
  invoiceId: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  from: z.number(),
  to: z.number(),
  idempotencyKey: z.string(),
  billedEntryIds: z.array(z.string()),
  billedCount: z.number(),
  billedAmountMinor: z.number(),
})
export type InvoiceDraft = z.infer<typeof invoiceDraftSchema>

export interface PutProjectBillingInput {
  billingMethod: BillingMethod
  currency?: string
  billingCustomerId?: string | null
  fixedFeeAmount?: number | null
}

export interface CreateBudgetInput {
  scope: BudgetScope
  milestoneId?: string | null
  userId?: string | null
  amountMinor?: number | null
  hours?: number | null
  thresholdPercent?: number
  periodStart?: number | null
  periodEnd?: number | null
}

export interface UpdateBudgetInput {
  amountMinor?: number | null
  hours?: number | null
  thresholdPercent?: number
  periodStart?: number | null
  periodEnd?: number | null
  milestoneId?: string | null
  userId?: string | null
}

export interface CreateRateInput {
  scope: RateScope
  userId?: string | null
  billRateMinor: number
  costRateMinor: number
  currency?: string
  effectiveFrom?: number | null
  effectiveTo?: number | null
}

export interface UpdateRateInput {
  userId?: string | null
  billRateMinor?: number
  costRateMinor?: number
  currency?: string
  effectiveFrom?: number | null
  effectiveTo?: number | null
}

export interface GetFinancialSummaryQuery {
  from: number
  to: number
}

export interface CreateInvoiceDraftInput {
  from: number
  to: number
}

export type ReportFormat = 'json' | 'csv'

export const reportPeriodSchema = z.object({
  from: z.number(),
  to: z.number(),
})
export type ReportPeriod = z.infer<typeof reportPeriodSchema>

export const countRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  count: z.number(),
})
export type CountRow = z.infer<typeof countRowSchema>

export const workReportSchema = z.object({
  object: z.literal('projects.work-report'),
  period: reportPeriodSchema,
  byState: z.array(countRowSchema),
  byType: z.array(countRowSchema),
  byAssignee: z.array(countRowSchema),
  overdue: z.number(),
  total: z.number(),
})
export type WorkReport = z.infer<typeof workReportSchema>

export const PROJECT_HEALTH_STATES = [
  'on-track',
  'at-risk',
  'off-track',
  'unknown',
] as const
export const projectHealthStateSchema = z.enum(PROJECT_HEALTH_STATES)
export type ProjectHealthState = z.infer<typeof projectHealthStateSchema>

export const projectHealthRowSchema = z.object({
  projectId: z.string(),
  name: z.string(),
  health: projectHealthStateSchema,
  progressPercent: z.number().nullable(),
  overdue: z.number(),
  openItems: z.number(),
  budgetConsumedPercent: z.number().nullable(),
})
export type ProjectHealthRow = z.infer<typeof projectHealthRowSchema>

export const healthReportSchema = z.object({
  object: z.literal('projects.health-report'),
  data: z.array(projectHealthRowSchema),
})
export type HealthReport = z.infer<typeof healthReportSchema>

export const TIME_REPORT_GROUPS = ['project', 'user', 'issue'] as const
export const timeReportGroupSchema = z.enum(TIME_REPORT_GROUPS)
export type TimeReportGroup = z.infer<typeof timeReportGroupSchema>

export const timeReportRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  billableMinutes: z.number(),
  nonBillableMinutes: z.number(),
})
export type TimeReportRow = z.infer<typeof timeReportRowSchema>

export const timeReportSchema = z.object({
  object: z.literal('projects.time-report'),
  groupBy: timeReportGroupSchema,
  period: reportPeriodSchema,
  data: z.array(timeReportRowSchema),
})
export type TimeReport = z.infer<typeof timeReportSchema>

export const budgetVarianceRowSchema = z.object({
  projectId: z.string(),
  name: z.string(),
  currency: z.string().nullable(),
  budgetMinor: z.string().nullable(),
  actualCostMinor: z.string().nullable(),
  varianceMinor: z.string().nullable(),
  budgetMinutes: z.number().nullable(),
  actualMinutes: z.number(),
})
export type BudgetVarianceRow = z.infer<typeof budgetVarianceRowSchema>

export const budgetVarianceReportSchema = z.object({
  object: z.literal('projects.budget-variance-report'),
  period: reportPeriodSchema,
  data: z.array(budgetVarianceRowSchema),
})
export type BudgetVarianceReport = z.infer<typeof budgetVarianceReportSchema>

export const workloadRowSchema = z.object({
  userId: z.string(),
  label: z.string(),
  assignedOpenItems: z.number(),
  plannedMinutes: z.number(),
  loggedMinutes: z.number(),
  capacityMinutes: z.number().nullable(),
  utilisationPercent: z.number().nullable(),
})
export type WorkloadRow = z.infer<typeof workloadRowSchema>

export const workloadReportSchema = z.object({
  object: z.literal('projects.workload-report'),
  period: reportPeriodSchema,
  data: z.array(workloadRowSchema),
})
export type WorkloadReport = z.infer<typeof workloadReportSchema>

export const memberCapacitySchema = z.object({
  object: z.literal('projects.member-capacity'),
  id: z.string(),
  tenantId: z.string(),
  userId: z.string(),
  minutesPerWeek: z.number(),
  effectiveFrom: z.number(),
  effectiveTo: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type MemberCapacity = z.infer<typeof memberCapacitySchema>

export const memberCapacityListSchema = createListSchema(memberCapacitySchema)
export type MemberCapacityList = z.infer<typeof memberCapacityListSchema>

export interface GetWorkReportQuery {
  projectId?: string
  from: number
  to: number
  format?: ReportFormat
}

export interface GetHealthReportQuery {
  format?: ReportFormat
}

export interface GetTimeReportQuery {
  groupBy: TimeReportGroup
  from: number
  to: number
  projectId?: string
  format?: ReportFormat
}

export interface GetBudgetVarianceReportQuery {
  from: number
  to: number
  format?: ReportFormat
}

export interface GetWorkloadReportQuery {
  from: number
  to: number
  projectId?: string
  format?: ReportFormat
}

export interface ListCapacitiesQuery {
  userId?: string
}

export interface CreateCapacityInput {
  userId: string
  minutesPerWeek: number
  effectiveFrom: number
  effectiveTo?: number | null
}

export interface UpdateCapacityInput {
  minutesPerWeek?: number
  effectiveFrom?: number
  effectiveTo?: number | null
}

export const templateDefinitionSchema = z.object({
  schemaVersion: z.literal(1),
  project: z
    .object({
      description: z.string().nullable().optional(),
      status: projectStatusSchema.optional(),
      health: projectHealthSchema.optional(),
      billingMethod: z.string().optional(),
      currency: z.string().optional(),
      fixedFeeAmount: z.number().nullable().optional(),
    })
    .optional(),
  phases: z
    .array(
      z.object({
        ref: z.string(),
        key: z.string(),
        name: z.string(),
        description: z.string().nullable().optional(),
        startOffsetDays: z.number().optional(),
        durationDays: z.number().nullable().optional(),
        position: z.number().optional(),
      })
    )
    .optional(),
  taskLists: z
    .array(
      z.object({
        ref: z.string(),
        name: z.string(),
        description: z.string().nullable().optional(),
        phaseRef: z.string().nullable().optional(),
        startOffsetDays: z.number().optional(),
        durationDays: z.number().nullable().optional(),
        position: z.number().optional(),
      })
    )
    .optional(),
  workItems: z
    .array(
      z.object({
        ref: z.string(),
        title: z.string(),
        description: z.string().nullable().optional(),
        typeKey: z.string(),
        stateKey: z.string(),
        priority: issuePrioritySchema.optional(),
        estimate: z.number().nullable().optional(),
        labels: z.array(z.string()).optional(),
        phaseRef: z.string().nullable().optional(),
        taskListRef: z.string().nullable().optional(),
        parentRef: z.string().nullable().optional(),
        startOffsetDays: z.number().optional(),
        dueOffsetDays: z.number().optional(),
        durationDays: z.number().nullable().optional(),
      })
    )
    .optional(),
  dependencies: z
    .array(
      z.object({
        fromRef: z.string(),
        toRef: z.string(),
        type: issueDependencyTypeSchema.optional(),
        lagDays: z.number().optional(),
      })
    )
    .optional(),
  customFieldDefinitions: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        fieldType: z.string(),
        options: z
          .array(z.object({ key: z.string(), label: z.string() }))
          .optional(),
        required: z.boolean().optional(),
        description: z.string().nullable().optional(),
        typeKeys: z.array(z.string()).optional(),
      })
    )
    .optional(),
  budgetDefaults: z
    .array(
      z.object({
        scope: z.string(),
        phaseRef: z.string().nullable().optional(),
        amountMinor: z.number().nullable().optional(),
        hours: z.number().nullable().optional(),
        thresholdPercent: z.number().optional(),
        periodStartOffsetDays: z.number().nullable().optional(),
        periodEndOffsetDays: z.number().nullable().optional(),
      })
    )
    .optional(),
})
export type TemplateDefinition = z.infer<typeof templateDefinitionSchema>

export const templateCountsSchema = z.object({
  phases: z.number(),
  taskLists: z.number(),
  workItems: z.number(),
  dependencies: z.number(),
})
export type TemplateCounts = z.infer<typeof templateCountsSchema>

export const projectTemplateSchema = z.object({
  object: z.literal('projects.project-template'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  currentVersion: z.number(),
  sourceProjectId: z.string().nullable(),
  counts: templateCountsSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectTemplate = z.infer<typeof projectTemplateSchema>

export const projectTemplateListSchema = createListSchema(projectTemplateSchema)
export type ProjectTemplateList = z.infer<typeof projectTemplateListSchema>

export const projectTemplateVersionSchema = z.object({
  object: z.literal('projects.project-template-version'),
  id: z.string(),
  templateId: z.string(),
  version: z.number(),
  createdAt: z.number(),
})
export type ProjectTemplateVersion = z.infer<
  typeof projectTemplateVersionSchema
>

export const projectTemplateVersionListSchema = createListSchema(
  projectTemplateVersionSchema
)
export type ProjectTemplateVersionList = z.infer<
  typeof projectTemplateVersionListSchema
>

export const templatePreviewSchema = z.object({
  object: z.literal('projects.template-preview'),
  startDate: z.number(),
  phases: z.array(
    z.object({
      ref: z.string(),
      name: z.string(),
      start: z.number().nullable(),
      end: z.number().nullable(),
    })
  ),
  workItems: z.array(
    z.object({
      ref: z.string(),
      title: z.string(),
      start: z.number().nullable(),
      due: z.number().nullable(),
    })
  ),
  missing: z.object({
    workItemTypes: z.array(z.string()),
    workflowStates: z.array(z.string()),
    labels: z.array(z.string()),
  }),
})
export type TemplatePreview = z.infer<typeof templatePreviewSchema>

export interface CreateProjectTemplateInput {
  key: string
  name: string
  description?: string | null
  definition: TemplateDefinition
  sourceProjectId?: string | null
}

export interface UpdateProjectTemplateInput {
  name?: string
  description?: string | null
  definition?: TemplateDefinition
}

export interface SaveAsTemplateInput {
  key: string
  name?: string
  description?: string | null
}

export interface TemplateIncludeFlags {
  includeWorkItems?: boolean
  includeDependencies?: boolean
  includeBudgets?: boolean
}

export interface PreviewTemplateInput extends TemplateIncludeFlags {
  startDate: number
}

export interface InstantiateTemplateInput extends TemplateIncludeFlags {
  name: string
  key?: string
  startDate: number
  idempotencyKey?: string
}

export interface CloneProjectInput {
  name: string
  key?: string
  startDate?: number | null
}

export const followerSchema = z.object({
  object: z.literal('projects.follower'),
  id: z.string(),
  tenantId: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  userId: z.string(),
  createdAt: z.number(),
})
export type Follower = z.infer<typeof followerSchema>
export const followerListSchema = createListSchema(followerSchema)
export type FollowerList = z.infer<typeof followerListSchema>

export const activityItemSchema = z.object({
  object: z.literal('projects.activity-item'),
  id: z.string(),
  kind: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  actorUserId: z.string().nullable(),
  type: z.string(),
  fromValue: z.string().nullable(),
  toValue: z.string().nullable(),
  createdAt: z.number(),
})
export type ActivityItem = z.infer<typeof activityItemSchema>

export const activityFeedSchema = z.object({
  object: z.literal('projects.activity-feed'),
  items: z.array(activityItemSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})
export type ActivityFeed = z.infer<typeof activityFeedSchema>

export const discussionSchema = z.object({
  object: z.literal('projects.discussion'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  title: z.string(),
  body: z.string(),
  pinned: z.boolean(),
  locked: z.boolean(),
  clientVisible: z.boolean(),
  authorUserId: z.string().nullable(),
  postCount: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Discussion = z.infer<typeof discussionSchema>
export const discussionListSchema = createListSchema(discussionSchema)
export type DiscussionList = z.infer<typeof discussionListSchema>

export const discussionPostSchema = z.object({
  object: z.literal('projects.discussion-post'),
  id: z.string(),
  tenantId: z.string(),
  discussionId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  editCount: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DiscussionPost = z.infer<typeof discussionPostSchema>
export const discussionPostListSchema = createListSchema(discussionPostSchema)
export type DiscussionPostList = z.infer<typeof discussionPostListSchema>

export const WIKI_PAGE_KINDS = [
  'plan',
  'document',
  'specification',
  'implementation-plan',
  'investigation',
  'architecture',
  'decision-record',
  'runbook',
  'handoff',
  'postmortem',
] as const
export const wikiPageKindSchema = z.enum(WIKI_PAGE_KINDS)

export const wikiPageSchema = z.object({
  object: z.literal('projects.wiki-page'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  currentRevisionId: z.string().nullable().optional(),
  parentPageId: z.string().nullable(),
  issueId: z.string().nullable(),
  implementationRunId: z.string().nullable(),
  kind: wikiPageKindSchema.nullable(),
  implementationPlanStatus: z
    .enum(['draft', 'active', 'superseded', 'completed'])
    .nullable()
    .default(null),
  implementationPlanSourceRef: z.string().nullable().default(null),
  implementationPlanSummary: z.string().nullable().default(null),
  revisionCount: z.number(),
  authorUserId: z.string().nullable().default(null),
  authorExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type WikiPage = z.infer<typeof wikiPageSchema>
export const wikiPageSummarySchema = wikiPageSchema.omit({
  body: true,
  content: true,
  contentFormat: true,
  contentSchemaVersion: true,
  revisionCount: true,
  authorUserId: true,
  authorExecutionId: true,
})
export type WikiPageSummary = z.infer<typeof wikiPageSummarySchema>
export const wikiPageSummaryListSchema = createListSchema(wikiPageSummarySchema)
export type WikiPageSummaryList = z.infer<typeof wikiPageSummaryListSchema>
export const wikiPageListSchema = createListSchema(wikiPageSchema)
export type WikiPageList = z.infer<typeof wikiPageListSchema>

export const wikiRevisionSchema = z.object({
  object: z.literal('projects.wiki-revision'),
  id: z.string(),
  pageId: z.string(),
  title: z.string(),
  body: z.string(),
  contentFormat: z.string().optional(),
  content: z.unknown().optional(),
  contentSchemaVersion: z.number().nullable().optional(),
  authorUserId: z.string().nullable(),
  authorExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
})
export type WikiRevision = z.infer<typeof wikiRevisionSchema>
export const wikiRevisionListSchema = createListSchema(wikiRevisionSchema)
export type WikiRevisionList = z.infer<typeof wikiRevisionListSchema>

export const clientGrantSchema = z.object({
  object: z.literal('projects.client-grant'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  userId: z.string(),
  allowComments: z.boolean(),
  allowDiscussions: z.boolean(),
  allowFiles: z.boolean(),
  allowTime: z.boolean(),
  allowInvoices: z.boolean(),
  allowWiki: z.boolean(),
  invitedBy: z.string().nullable(),
  revokedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ClientGrant = z.infer<typeof clientGrantSchema>
export const clientGrantListSchema = createListSchema(clientGrantSchema)
export type ClientGrantList = z.infer<typeof clientGrantListSchema>

export const attachmentLinkSchema = z.object({
  object: z.literal('projects.attachment-link'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string().nullable(),
  milestoneId: z.string().nullable(),
  url: z.string(),
  name: z.string().nullable(),
  clientVisible: z.boolean(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AttachmentLink = z.infer<typeof attachmentLinkSchema>
export const attachmentLinkListSchema = createListSchema(attachmentLinkSchema)
export type AttachmentLinkList = z.infer<typeof attachmentLinkListSchema>

export const visibilityResultSchema = z.object({
  object: z.string(),
  id: z.string(),
  clientVisible: z.boolean(),
})
export type VisibilityResult = z.infer<typeof visibilityResultSchema>

export interface FollowInput {
  subjectType: 'project' | 'phase' | 'work-item'
  subjectId: string
  userId: string
}

export interface ListFollowersQuery {
  subjectType: 'project' | 'phase' | 'work-item'
  subjectId: string
  limit?: number
  startingAfter?: string
}

export interface UnfollowInput {
  subjectType: 'project' | 'phase' | 'work-item'
  subjectId: string
  userId: string
}

export interface ListDiscussionsQuery {
  limit?: number
  startingAfter?: string
}

export interface CreateDiscussionInput {
  title: string
  body: string
  authorUserId?: string
  pinned?: boolean
}

export interface UpdateDiscussionInput {
  title?: string
  body?: string
  pinned?: boolean
  locked?: boolean
}

export interface CreateDiscussionPostInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  authorUserId?: string
}

export interface UpdateDiscussionPostInput {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  authorUserId: string
}

export interface ListWikiPagesQuery {
  issueId?: string
  implementationRunId?: string
  limit?: number
  startingAfter?: string
  parentPageId?: string | null
}

export interface CreateWikiPageInput {
  title: string
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  slug?: string
  parentPageId?: string | null
  issueId?: string | null
  implementationRunId?: string | null
  implementationPlanStatus?:
    'draft' | 'active' | 'superseded' | 'completed' | null
  implementationPlanSourceRef?: string | null
  implementationPlanSummary?: string | null
  kind?: z.infer<typeof wikiPageKindSchema> | null
  authorUserId?: string
  authorExecutionId?: string
}

export interface UpdateWikiPageInput {
  title?: string
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  expectedRevisionId?: string
  parentPageId?: string | null
  issueId?: string | null
  implementationRunId?: string | null
  implementationPlanStatus?:
    'draft' | 'active' | 'superseded' | 'completed' | null
  implementationPlanSourceRef?: string | null
  implementationPlanSummary?: string | null
  kind?: z.infer<typeof wikiPageKindSchema> | null
  authorUserId?: string
  authorExecutionId?: string
}

export interface RestoreWikiRevisionInput {
  revisionId: string
  expectedRevisionId?: string
  authorUserId?: string
  authorExecutionId?: string
}

export interface InviteClientGrantInput {
  userId: string
  invitedBy?: string
  allowComments?: boolean
  allowDiscussions?: boolean
  allowFiles?: boolean
  allowTime?: boolean
  allowInvoices?: boolean
  allowWiki?: boolean
}

export interface UpdateClientGrantInput {
  allowComments?: boolean
  allowDiscussions?: boolean
  allowFiles?: boolean
  allowTime?: boolean
  allowInvoices?: boolean
  allowWiki?: boolean
}

export interface CreateAttachmentLinkInput {
  url: string
  name?: string
  issueId?: string | null
  milestoneId?: string | null
  createdBy?: string
}

export interface UpdateAttachmentLinkInput {
  url?: string
  name?: string | null
}

export const portalIssueSchema = z.object({
  object: z.literal('portal.issue'),
  id: z.string(),
  projectId: z.string(),
  identifier: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  priority: z.string(),
  milestoneId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalIssue = z.infer<typeof portalIssueSchema>
export const portalIssueListSchema = createListSchema(portalIssueSchema)
export type PortalIssueList = z.infer<typeof portalIssueListSchema>

export const portalMilestoneSchema = z.object({
  object: z.literal('portal.milestone'),
  id: z.string(),
  projectId: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  startDate: z.number().nullable(),
  targetDate: z.number().nullable(),
  completedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalMilestone = z.infer<typeof portalMilestoneSchema>
export const portalMilestoneListSchema = createListSchema(portalMilestoneSchema)
export type PortalMilestoneList = z.infer<typeof portalMilestoneListSchema>

export const portalCommentSchema = z.object({
  object: z.literal('portal.comment'),
  id: z.string(),
  issueId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalComment = z.infer<typeof portalCommentSchema>
export const portalCommentListSchema = createListSchema(portalCommentSchema)
export type PortalCommentList = z.infer<typeof portalCommentListSchema>

export const portalMilestoneCommentSchema = z.object({
  object: z.literal('portal.milestone-comment'),
  id: z.string(),
  milestoneId: z.string(),
  authorUserId: z.string().nullable(),
  body: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalMilestoneComment = z.infer<
  typeof portalMilestoneCommentSchema
>
export const portalMilestoneCommentListSchema = createListSchema(
  portalMilestoneCommentSchema
)
export type PortalMilestoneCommentList = z.infer<
  typeof portalMilestoneCommentListSchema
>

export const portalDiscussionSchema = z.object({
  object: z.literal('portal.discussion'),
  id: z.string(),
  projectId: z.string(),
  title: z.string(),
  body: z.string(),
  pinned: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type PortalDiscussion = z.infer<typeof portalDiscussionSchema>
export const portalDiscussionListSchema = createListSchema(
  portalDiscussionSchema
)
export type PortalDiscussionList = z.infer<typeof portalDiscussionListSchema>

export const portalDiscussionDetailSchema = z.object({
  discussion: portalDiscussionSchema,
  posts: z.array(
    z.object({
      object: z.literal('portal.discussion-post'),
      id: z.string(),
      discussionId: z.string(),
      authorUserId: z.string().nullable(),
      body: z.string(),
      createdAt: z.number(),
      updatedAt: z.number(),
    })
  ),
})
export type PortalDiscussionDetail = z.infer<
  typeof portalDiscussionDetailSchema
>

export const portalWikiPageSchema = z.object({
  object: z.literal('portal.wiki-page'),
  id: z.string(),
  projectId: z.string(),
  slug: z.string(),
  title: z.string(),
  body: z.string(),
  parentPageId: z.string().nullable(),
  updatedAt: z.number(),
})
export type PortalWikiPage = z.infer<typeof portalWikiPageSchema>
export const portalWikiPageListSchema = createListSchema(portalWikiPageSchema)
export type PortalWikiPageList = z.infer<typeof portalWikiPageListSchema>

export const portalAttachmentSchema = z.object({
  object: z.literal('portal.attachment'),
  id: z.string(),
  issueId: z.string().nullable(),
  milestoneId: z.string().nullable(),
  url: z.string(),
  name: z.string().nullable(),
  createdAt: z.number(),
})
export type PortalAttachment = z.infer<typeof portalAttachmentSchema>
export const portalAttachmentListSchema = createListSchema(
  portalAttachmentSchema
)
export type PortalAttachmentList = z.infer<typeof portalAttachmentListSchema>

export const portalActivityItemSchema = z.object({
  object: z.literal('portal.activity-item'),
  id: z.string(),
  kind: z.string(),
  subjectType: z.string(),
  subjectId: z.string(),
  type: z.string(),
  createdAt: z.number(),
})
export type PortalActivityItem = z.infer<typeof portalActivityItemSchema>

export const portalActivityFeedSchema = z.object({
  items: z.array(portalActivityItemSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})
export type PortalActivityFeed = z.infer<typeof portalActivityFeedSchema>

export const portalPhaseHoursSchema = z.object({
  object: z.literal('portal.phase-hours'),
  milestoneId: z.string().nullable(),
  milestoneName: z.string().nullable(),
  hours: z.number(),
})
export type PortalPhaseHours = z.infer<typeof portalPhaseHoursSchema>

export const portalInvoiceSchema = z.object({
  object: z.literal('portal.invoice'),
  invoiceId: z.string(),
  status: z.string(),
  billedHours: z.number(),
  entryCount: z.number(),
})
export type PortalInvoice = z.infer<typeof portalInvoiceSchema>

export const portalCommentArraySchema = z.array(portalCommentSchema)
export type PortalCommentArray = z.infer<typeof portalCommentArraySchema>

export const portalMilestoneCommentArraySchema = z.array(
  portalMilestoneCommentSchema
)
export type PortalMilestoneCommentArray = z.infer<
  typeof portalMilestoneCommentArraySchema
>

export const portalPhaseHoursArraySchema = z.array(portalPhaseHoursSchema)
export type PortalPhaseHoursArray = z.infer<typeof portalPhaseHoursArraySchema>

export const portalInvoiceArraySchema = z.array(portalInvoiceSchema)
export type PortalInvoiceArray = z.infer<typeof portalInvoiceArraySchema>

export interface PortalClientOptions {
  baseUrl?: string
  /** First-party service credential for the `projects` audience. Server-only. */
  credential: ServiceCredential
  actingUserId: string
  fetch?: typeof fetch
  requestId?: string
}

export const unfollowResultSchema = z.object({
  unfollowed: z.boolean(),
})
export type UnfollowResult = z.infer<typeof unfollowResultSchema>

export interface ListActivityQuery {
  limit?: number
  cursor?: string
}

export interface ListClientGrantsQuery {
  limit?: number
  startingAfter?: string
  includeRevoked?: boolean
}

export interface PortalListQuery {
  limit?: number
  startingAfter?: string
}

export interface PortalActivityQuery {
  limit?: number
  cursor?: string
}

export const customModuleScopeSchema = z.enum(['org', 'project'])
export type CustomModuleScope = z.infer<typeof customModuleScopeSchema>

export const customModuleSchema = z.object({
  object: z.literal('projects.custom-module'),
  id: z.string(),
  scope: customModuleScopeSchema,
  projectId: z.string().nullable(),
  key: z.string(),
  singularName: z.string(),
  pluralName: z.string(),
  icon: z.string().nullable(),
  version: z.number(),
  restrictedToRoleKeys: z.array(z.string()),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomModule = z.infer<typeof customModuleSchema>
export const customModuleListSchema = createListSchema(customModuleSchema)
export type CustomModuleList = z.infer<typeof customModuleListSchema>

export const customModuleFieldSchema = z.object({
  object: z.literal('projects.custom-module-field'),
  id: z.string(),
  moduleId: z.string(),
  key: z.string(),
  label: z.string(),
  fieldType: z.string(),
  options: z.unknown(),
  required: z.boolean(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomModuleField = z.infer<typeof customModuleFieldSchema>
export const customModuleFieldListSchema = createListSchema(
  customModuleFieldSchema
)
export type CustomModuleFieldList = z.infer<typeof customModuleFieldListSchema>

export const customModuleStatusSchema = z.object({
  object: z.literal('projects.custom-module-status'),
  id: z.string(),
  moduleId: z.string(),
  key: z.string(),
  label: z.string(),
  category: z.enum(['open', 'in-progress', 'done']),
  position: z.number(),
  isDefault: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomModuleStatus = z.infer<typeof customModuleStatusSchema>
export const customModuleStatusListSchema = createListSchema(
  customModuleStatusSchema
)
export type CustomModuleStatusList = z.infer<
  typeof customModuleStatusListSchema
>

export const customRecordSchema = z.object({
  object: z.literal('projects.custom-record'),
  id: z.string(),
  moduleId: z.string(),
  moduleKey: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  statusKey: z.string(),
  fields: z.record(
    z.string(),
    z.union([
      z.string(),
      z.number(),
      z.boolean(),
      z.array(z.string()),
      z.null(),
    ])
  ),
  createdBy: z.string().nullable(),
  updatedBy: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type CustomRecord = z.infer<typeof customRecordSchema>
export const customRecordListSchema = createListSchema(customRecordSchema)
export type CustomRecordList = z.infer<typeof customRecordListSchema>

export const customModuleLinkSchema = z.object({
  object: z.literal('projects.custom-module-link'),
  id: z.string(),
  sourceRecordId: z.string(),
  targetType: z.enum(['record', 'work-item', 'project', 'phase']),
  targetId: z.string(),
  relation: z.string(),
  createdBy: z.string().nullable(),
  createdAt: z.number(),
})
export type CustomModuleLink = z.infer<typeof customModuleLinkSchema>
export const customModuleLinkListSchema = createListSchema(
  customModuleLinkSchema
)
export type CustomModuleLinkList = z.infer<typeof customModuleLinkListSchema>

export const customModuleCountRowSchema = z.object({
  key: z.string(),
  label: z.string(),
  count: z.number(),
})
export type CustomModuleCountRow = z.infer<typeof customModuleCountRowSchema>

export const customModuleStatusReportSchema = z.object({
  object: z.literal('projects.custom-module-status-report'),
  moduleId: z.string(),
  moduleKey: z.string(),
  total: z.number(),
  byStatus: z.array(customModuleCountRowSchema),
})
export type CustomModuleStatusReport = z.infer<
  typeof customModuleStatusReportSchema
>

export const customModuleFieldReportSchema = z.object({
  object: z.literal('projects.custom-module-field-report'),
  moduleId: z.string(),
  moduleKey: z.string(),
  fieldKey: z.string(),
  total: z.number(),
  byValue: z.array(customModuleCountRowSchema),
})
export type CustomModuleFieldReport = z.infer<
  typeof customModuleFieldReportSchema
>

export const customModuleCreatedReportSchema = z.object({
  object: z.literal('projects.custom-module-created-report'),
  moduleId: z.string(),
  moduleKey: z.string(),
  from: z.number(),
  to: z.number(),
  total: z.number(),
  perDay: z.array(z.object({ day: z.string(), count: z.number() })),
})
export type CustomModuleCreatedReport = z.infer<
  typeof customModuleCreatedReportSchema
>

export const dashboardWidgetSchema = z.object({
  object: z.literal('projects.dashboard-widget'),
  id: z.string(),
  userId: z.string().nullable(),
  kind: z.enum(['record-count', 'status-breakdown', 'recent-records']),
  moduleId: z.string(),
  config: z.unknown(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>
export const dashboardWidgetListSchema = createListSchema(dashboardWidgetSchema)
export type DashboardWidgetList = z.infer<typeof dashboardWidgetListSchema>

export interface CreateCustomModuleInput {
  scope: 'org' | 'project'
  projectId?: string | null
  key: string
  singularName: string
  pluralName: string
  icon?: string | null
  restrictedToRoleKeys?: string[]
}

export interface UpdateCustomModuleInput {
  scope?: 'org' | 'project'
  projectId?: string | null
  singularName?: string
  pluralName?: string
  icon?: string | null
  restrictedToRoleKeys?: string[] | null
}

export interface CreateCustomModuleFieldInput {
  key: string
  label: string
  fieldType: string
  options?: Array<{ key: string; label: string }>
  required?: boolean
  position?: number
}

export interface UpdateCustomModuleFieldInput {
  label?: string
  fieldType?: string
  options?: Array<{ key: string; label: string }>
  required?: boolean
  position?: number
}

export interface CreateCustomModuleStatusInput {
  key: string
  label: string
  category: 'open' | 'in-progress' | 'done'
  position?: number
  isDefault?: boolean
}

export interface UpdateCustomModuleStatusInput {
  label?: string
  category?: 'open' | 'in-progress' | 'done'
  position?: number
  isDefault?: boolean
}

export interface CustomRecordFieldInput {
  key: string
  value: string | number | boolean | string[] | null
}

export interface CreateCustomRecordInput {
  projectId?: string | null
  title: string
  statusKey?: string
  fields?: CustomRecordFieldInput[]
  createdBy?: string | null
}

export interface UpdateCustomRecordInput {
  projectId?: string | null
  title?: string
  statusKey?: string
  fields?: CustomRecordFieldInput[]
  updatedBy?: string | null
}

export interface ListCustomRecordsQuery {
  limit?: number
  startingAfter?: string
  endingBefore?: string
  status?: string
  projectId?: string
  q?: string
  fieldKey?: string
  fieldValue?: string
}

export interface CreateCustomModuleLinkInput {
  targetType: 'record' | 'work-item' | 'project' | 'phase'
  targetId: string
  relation: string
  createdBy?: string | null
}

export interface GetCustomModuleReportQuery {
  from?: number
  to?: number
  fieldKey?: string
  format?: 'json' | 'csv'
}

export interface CreateDashboardWidgetInput {
  kind: 'record-count' | 'status-breakdown' | 'recent-records'
  moduleId: string
  userId?: string | null
  config?: Record<string, unknown>
  position?: number
}

export interface UpdateDashboardWidgetInput {
  kind?: 'record-count' | 'status-breakdown' | 'recent-records'
  userId?: string | null
  config?: Record<string, unknown>
  position?: number
}

export interface ListDashboardWidgetsQuery {
  moduleId?: string
  userId?: string
}

export const repositorySchema = z.object({
  object: z.literal('projects.repository'),
  id: z.string(),
  tenantId: z.string(),
  name: z.string(),
  url: z.string().nullable(),
  providerKey: z.string().nullable(),
  defaultBranch: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type Repository = z.infer<typeof repositorySchema>
export const repositoryListSchema = createListSchema(repositorySchema)
export type RepositoryList = z.infer<typeof repositoryListSchema>
export type CreateRepositoryInput = {
  name: string
  url?: string | null
  providerKey?: string | null
  defaultBranch?: string | null
}
export type UpdateRepositoryInput = {
  name?: string
  url?: string | null
  providerKey?: string | null
  defaultBranch?: string | null
}

export const projectRepositorySchema = z.object({
  object: z.literal('projects.project-repository'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  repositoryId: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ProjectRepository = z.infer<typeof projectRepositorySchema>
export const projectRepositoryListSchema = createListSchema(
  projectRepositorySchema
)
export type ProjectRepositoryList = z.infer<typeof projectRepositoryListSchema>

export const HARNESS_SESSION_STATUSES = ['active', 'completed'] as const
export const harnessSessionStatusSchema = z.enum(HARNESS_SESSION_STATUSES)
export type HarnessSessionStatus = z.infer<typeof harnessSessionStatusSchema>

export const harnessSessionSchema = z.object({
  object: z.literal('projects.harness-session'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string().nullable(),
  repositoryId: z.string().nullable(),
  userId: z.string().nullable(),
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  clientName: z.string().nullable(),
  clientVersion: z.string().nullable(),
  externalSessionId: z.string().nullable(),
  sourceRef: z.string().nullable(),
  parentSessionId: z.string().nullable(),
  status: harnessSessionStatusSchema,
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  lastSeenAt: z.number(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type HarnessSession = z.infer<typeof harnessSessionSchema>
export const harnessSessionListSchema = createListSchema(harnessSessionSchema)
export type HarnessSessionList = z.infer<typeof harnessSessionListSchema>
export type CreateHarnessSessionInput = {
  projectId?: string | null
  repositoryId?: string | null
  userId?: string | null
  harnessKey?: string | null
  harnessVersion?: string | null
  clientName?: string | null
  clientVersion?: string | null
  externalSessionId?: string | null
  sourceRef?: string | null
  parentSessionId?: string | null
  metadata?: Record<string, unknown> | null
  startedAt?: number | null
}

export const aiProviderSchema = z.object({
  object: z.literal('projects.ai-provider'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  iconKey: z.string().nullable(),
  organizationKey: z.string().nullable().optional(),
  websiteUrl: z.string().nullable().optional(),
  documentationUrl: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiProvider = z.infer<typeof aiProviderSchema>
export const aiProviderListSchema = createListSchema(aiProviderSchema)
export type AiProviderList = z.infer<typeof aiProviderListSchema>

export const aiModelSchema = z.object({
  object: z.literal('projects.ai-model'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  providerKey: z.string(),
  iconKey: z.string().nullable(),
  aliases: z.array(z.string()),
  family: z.string().nullable().optional(),
  upstreamModelId: z.string().nullable().optional(),
  developerOrgKey: z.string().nullable().optional(),
  firstSeenAt: z.number().nullable().optional(),
  lastSeenAt: z.number().nullable().optional(),
  lastVerifiedAt: z.number().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  lifecycle: aiLifecycleSchema.nullable().optional(),
  recordClass: catalogRecordClassSchema.nullable().optional(),
  verificationStatus: verificationStatusSchema.nullable().optional(),
  capabilities: z.record(z.string(), z.boolean()).nullable().optional(),
  contextWindow: z.number().int().positive().nullable().optional(),
  maxOutputTokens: z.number().int().positive().nullable().optional(),
  releasedAt: z.number().nullable().optional(),
  deprecatedAt: z.number().nullable().optional(),
  documentationUrl: z.string().nullable().optional(),
  sourceKey: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiModel = z.infer<typeof aiModelSchema>
export const aiModelListSchema = createListSchema(aiModelSchema)
export type AiModelList = z.infer<typeof aiModelListSchema>

export const aiHarnessSchema = z.object({
  object: z.literal('projects.ai-harness'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  iconKey: z.string().nullable(),
  providerKey: z.string().nullable(),
  capabilities: z.array(z.string()),
  kind: aiHarnessKindSchema.nullable().optional(),
  status: aiHarnessStatusSchema.nullable().optional(),
  organizationKey: z.string().nullable().optional(),
  websiteUrl: z.string().nullable().optional(),
  documentationUrl: z.string().nullable().optional(),
  openSource: z.boolean().nullable().optional(),
  repositoryUrl: z.string().nullable().optional(),
  discoveryAdapter: z.string().nullable().optional(),
  sourceKey: z.string().nullable().optional(),
  firstSeenAt: z.number().nullable().optional(),
  lastSeenAt: z.number().nullable().optional(),
  lastVerifiedAt: z.number().nullable().optional(),
  verificationStatus: verificationStatusSchema.nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiHarness = z.infer<typeof aiHarnessSchema>
export const aiHarnessListSchema = createListSchema(aiHarnessSchema)
export type AiHarnessList = z.infer<typeof aiHarnessListSchema>

export const aiRouteSchema = z.object({
  object: z.literal('projects.ai-route'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
  gatewayProviderKey: z.string().nullable(),
  kind: z
    .enum(['native', 'gateway', 'subscription', 'local'])
    .nullable()
    .optional(),
  status: z
    .enum(['active', 'deprecated', 'retired', 'observed', 'unknown'])
    .nullable()
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AiRoute = z.infer<typeof aiRouteSchema>
export const aiRouteListSchema = createListSchema(aiRouteSchema)
export type AiRouteList = z.infer<typeof aiRouteListSchema>

export const aiHarnessRouteSchema = z.object({
  object: z.literal('projects.ai-harness-route'),
  id: z.string(),
  harnessKey: z.string(),
  routeKey: z.string(),
  providerKey: z.string().nullable(),
  createdAt: z.number(),
})
export type AiHarnessRoute = z.infer<typeof aiHarnessRouteSchema>
export const aiHarnessRouteListSchema = createListSchema(aiHarnessRouteSchema)
export type AiHarnessRouteList = z.infer<typeof aiHarnessRouteListSchema>

export type ResolveAiAttributionInput = {
  harnessKey?: string | null
  modelKey?: string | null
  routeKey?: string | null
}
export const resolvedAiAttributionSchema = z.object({
  object: z.literal('projects.ai-attribution'),
  provider: aiProviderSchema.nullable(),
  harness: aiHarnessSchema.nullable(),
  model: aiModelSchema.nullable(),
  route: aiRouteSchema.nullable(),
  harnessRoute: aiHarnessRouteSchema.nullable(),
})
export type ResolvedAiAttribution = z.infer<typeof resolvedAiAttributionSchema>

export const trackingPolicySnapshotSchema = z.object({
  version: z.number().int().min(1).max(2),
  trackingMode: z.enum(['light', 'standard', 'strict']),
  planPolicy: z.enum(['off', 'on-demand', 'required']),
  reportPolicy: z.enum(['none', 'delegated-only', 'all-executions']),
  verificationPolicy: z.enum(['off', 'recommended', 'required']),
  docsImpactPolicy: z.enum(['off', 'ask-on-change', 'required']),
  reconciliationPolicy: z.enum(['off', 'recommended', 'required']),
  developmentLinkPolicy: z.enum(['off', 'when-known', 'required-for-health']),
})
export type TrackingPolicySnapshot = z.infer<
  typeof trackingPolicySnapshotSchema
>

export const implementationRunSchema = z.object({
  object: z.literal('projects.implementation-run'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  projectId: z.string(),
  number: z.number(),
  title: z.string(),
  status: runStatusSchema,
  strategy: runStrategySchema,
  baseBranch: z.string().nullable(),
  workingBranch: z.string().nullable(),
  targets: z.array(z.string()),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  declaredWait: z
    .object({ reason: z.string(), expectedUntil: z.number().int() })
    .nullable()
    .optional(),
  createdByUserId: z.string().nullable(),
  sourceRef: z.string().nullable(),
  planPageId: z.string().nullable().default(null),
  planRevisionId: z.string().nullable().default(null),
  harnessSessionId: z.string().nullable().default(null),
  executionPattern: executionPatternSchema.nullable().default(null),
  baseRevision: z.string().nullable().default(null),
  outcome: runOutcomeSchema.nullable().default(null),
  completionSummary: z.string().nullable().default(null),
  trackingPolicySnapshot: trackingPolicySnapshotSchema.nullable().default(null),
  reconciledAt: z.number().nullable().optional(),
  reconciledByExecutionId: z.string().nullable().optional(),
  reconciliationSourceRef: z.string().nullable().optional(),
  documentationEvidence: z
    .array(runDocumentationEvidenceSchema)
    .max(100)
    .optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ImplementationRun = z.infer<typeof implementationRunSchema>
export const implementationRunListSchema = createListSchema(
  implementationRunSchema
)
export type ImplementationRunList = z.infer<typeof implementationRunListSchema>

export const implementationRunPlanAdoptionSchema = z.object({
  object: z.literal('projects.implementation-run-plan-adoption'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  sequence: z.number().int(),
  planPageId: z.string(),
  planRevisionId: z.string(),
  relation: z.enum(['initial', 'adopted']),
  reason: z.string().nullable(),
  stepId: z.string().nullable(),
  executionId: z.string().nullable(),
  adoptedByUserId: z.string().nullable(),
  adoptedByExecutionId: z.string().nullable(),
  adoptedAt: z.number(),
})
export type ImplementationRunPlanAdoption = z.infer<
  typeof implementationRunPlanAdoptionSchema
>
export const implementationRunPlanAdoptionListSchema = createListSchema(
  implementationRunPlanAdoptionSchema
)
export type CreateImplementationRunInput = {
  title: string
  strategy?: z.infer<typeof runStrategySchema>
  baseBranch?: string | null
  workingBranch?: string | null
  targets?: string[]
  sourceRef?: string | null
  createdByUserId?: string | null
  planPageId?: string | null
  planRevisionId?: string | null
  harnessSessionId?: string | null
  executionPattern?: z.infer<typeof executionPatternSchema> | null
  baseRevision?: string | null
  outcome?: z.infer<typeof runOutcomeSchema> | null
  completionSummary?: string | null
}
export type UpdateImplementationRunInput = {
  declaredWait?: { reason: string; expectedUntil: number } | null
  title?: string
  status?: z.infer<typeof runStatusSchema>
  strategy?: z.infer<typeof runStrategySchema>
  baseBranch?: string | null
  workingBranch?: string | null
  targets?: string[]
  startedAt?: number | null
  completedAt?: number | null
  planPageId?: string | null
  planRevisionId?: string | null
  expectedCurrentRevisionId?: string | null
  planAdoptionReason?: string | null
  stepId?: string | null
  harnessSessionId?: string | null
  executionPattern?: z.infer<typeof executionPatternSchema> | null
  baseRevision?: string | null
  outcome?: z.infer<typeof runOutcomeSchema> | null
  completionSummary?: string | null
  agentExecutionId?: string | null
}
export type CompleteImplementationRunInput = {
  outcome: NonNullable<UpdateImplementationRunInput['outcome']>
  completionSummary: string
}

export const implementationStepSchema = z.object({
  object: z.literal('projects.implementation-step'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  key: z.string(),
  title: z.string(),
  descriptionMarkdown: z.string(),
  status: stepStatusSchema,
  kind: stepKindSchema.nullable().default(null),
  goalMarkdown: z.string().nullable().default(null),
  completionCriteria: z.array(z.string()).nullable().default(null),
  sourceRef: z.string().nullable().default(null),
  position: z.number(),
  startedAt: z.number().nullable().default(null),
  finishedAt: z.number().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ImplementationStep = z.infer<typeof implementationStepSchema>
export const implementationStepListSchema = createListSchema(
  implementationStepSchema
)
export type ImplementationStepList = z.infer<
  typeof implementationStepListSchema
>
export type CreateImplementationStepInput = {
  key: string
  title: string
  descriptionMarkdown?: string
  status?: z.infer<typeof stepStatusSchema>
  kind?: z.infer<typeof stepKindSchema> | null
  goalMarkdown?: string | null
  completionCriteria?: string[] | null
  sourceRef?: string | null
  position?: number
  agentExecutionId?: string | null
}
export type UpdateImplementationStepInput = {
  title?: string
  descriptionMarkdown?: string | null
  status?: z.infer<typeof stepStatusSchema>
  kind?: z.infer<typeof stepKindSchema> | null
  goalMarkdown?: string | null
  completionCriteria?: string[] | null
  sourceRef?: string | null
  position?: number
  startedAt?: number | null
  finishedAt?: number | null
  agentExecutionId?: string | null
}

export const implementationPlanSchema = z.object({
  object: z.literal('projects.implementation-plan'),
  webUrl: z.string().optional(),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string().nullable().default(null),
  runId: z.string().nullable().default(null),
  revisionId: z.string().nullable().default(null),
  status: z
    .enum(['draft', 'active', 'superseded', 'completed'])
    .default('active'),
  sourceRef: z.string().nullable().default(null),
  createdByUserId: z.string().nullable().default(null),
  createdByExecutionId: z.string().nullable().default(null),
  title: z.string(),
  summary: z.string().nullable().default(null),
  bodyMarkdown: z.string().nullable(),
  contentFormat: z.enum(['markdown', 'richdoc']).default('markdown'),
  revisionCount: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ImplementationPlan = z.infer<typeof implementationPlanSchema>
export type CreateImplementationPlanInput = {
  title?: string
  summary?: string | null
  bodyMarkdown?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
  expectedRevisionId?: string
  status?: 'draft' | 'active' | 'superseded' | 'completed'
  sourceRef?: string | null
  createdByUserId?: string | null
  createdByExecutionId?: string | null
  runId?: string | null
}
export type UpdateImplementationPlanInput = {
  title?: string
  bodyMarkdown?: string
  status?: 'draft' | 'active' | 'superseded' | 'completed'
  sourceRef?: string | null
}

export const implementationPlanRevisionSchema = z.object({
  object: z.literal('projects.implementation-plan-revision'),
  id: z.string(),
  planId: z.string(),
  version: z.number().int().positive(),
  title: z.string(),
  bodyMarkdown: z.string(),
  createdByUserId: z.string().nullable().default(null),
  createdByExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
})
export type ImplementationPlanRevision = z.infer<
  typeof implementationPlanRevisionSchema
>
export const implementationPlanRevisionListSchema = createListSchema(
  implementationPlanRevisionSchema
)
export type ImplementationPlanRevisionList = z.infer<
  typeof implementationPlanRevisionListSchema
>

export const implementationTaskAttemptSchema = z.object({
  object: z.literal('projects.implementation-task-attempt'),
  id: z.string(),
  tenantId: z.string(),
  taskId: z.string(),
  runId: z.string(),
  executionId: z.string().nullable(),
  status: z.union([taskStatusSchema, z.literal('failed')]),
  attemptNumber: z.number().int().positive().default(1),
  sourceRef: z.string().nullable().default(null),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  failureReason: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ImplementationTaskAttempt = z.infer<
  typeof implementationTaskAttemptSchema
>
export const implementationTaskAttemptListSchema = createListSchema(
  implementationTaskAttemptSchema
)
export type ImplementationTaskAttemptList = z.infer<
  typeof implementationTaskAttemptListSchema
>
export const implementationTaskSyncLinkSchema = z
  .object({
    object: z.literal('projects.implementation-task-sync-link'),
    id: z.string(),
    tenantId: z.string(),
    taskId: z.string(),
    harnessSessionId: z.string(),
    harnessKey: z.string().optional(),
    /** @deprecated Use harnessKey; this is a harness/source, not a model provider. */
    provider: z.string().optional(),
    externalListId: z.string().nullable(),
    externalTaskId: z.string(),
    lastExternalRevision: z.number().int().nullable(),
    lastSyncedAt: z.number(),
    metadata: z.record(z.string(), z.unknown()).nullable(),
  })
  .transform((row, context) => {
    const harnessKey = row.harnessKey ?? row.provider
    if (!harnessKey) {
      context.addIssue({
        code: 'custom',
        message: 'A sync link requires its harness/source key.',
      })
      return z.NEVER
    }
    return { ...row, harnessKey, provider: harnessKey }
  })
export type ImplementationTaskSyncLink = z.infer<
  typeof implementationTaskSyncLinkSchema
>

export const implementationTaskSchema = z.object({
  object: z.literal('projects.implementation-task'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  issueId: z.string(),
  planPageId: z.string().nullable(),
  phaseKey: z.string().nullable(),
  parentTaskId: z.string().nullable(),
  key: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  status: taskStatusSchema,
  position: z.number(),
  priority: z.string(),
  origin: z.enum(['projects', 'harness', 'agent', 'imported']),
  revision: z.number(),
  sourceRef: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  assignedExecutionId: z.string().nullable(),
  blockingReason: z.string().nullable(),
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  canceledAt: z.number().nullable(),
  runAttempt: implementationTaskAttemptSchema.nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ImplementationTask = z.infer<typeof implementationTaskSchema>
export const implementationTaskListSchema = createListSchema(
  implementationTaskSchema
)
export type ImplementationTaskList = z.infer<
  typeof implementationTaskListSchema
>
export type CreateImplementationTaskInput = {
  key?: string | null
  title: string
  description?: string
  planPageId?: string | null
  phaseKey?: string | null
  parentTaskId?: string | null
  status?: z.infer<typeof taskStatusSchema>
  position?: number
  priority?: string
  origin?: z.infer<typeof implementationTaskSchema.shape.origin>
  sourceRef?: string | null
  createdByUserId?: string | null
  createdByExecutionId?: string | null
  assignedExecutionId?: string | null
  blockingReason?: string | null
  runId?: string | null
}
export type UpdateImplementationTaskInput = {
  retry?: boolean
  attemptStatus?: z.infer<typeof implementationTaskAttemptSchema.shape.status>
  attemptSourceRef?: string | null
  title?: string
  description?: string
  planPageId?: string | null
  phaseKey?: string | null
  parentTaskId?: string | null
  status?: z.infer<typeof taskStatusSchema>
  position?: number
  priority?: string
  sourceRef?: string | null
  assignedExecutionId?: string | null
  blockingReason?: string | null
  startedAt?: number | null
  completedAt?: number | null
  canceledAt?: number | null
  runId?: string | null
}
export type SyncImplementationTaskInput = {
  externalTaskId: string
  title: string
  status?: z.infer<typeof taskStatusSchema>
  parentExternalTaskId?: string | null
  position?: number
  metadata?: Record<string, unknown> | null
}
export type SyncImplementationTasksInput = {
  source: {
    harnessKey: string
    sessionId: string
    listId?: string | null
  }
  tasks: SyncImplementationTaskInput[]
  revision?: number | null
  authoritative?: boolean
}
export const implementationTaskSyncResultSchema = z.object({
  object: z.literal('projects.implementation-task-sync-result'),
  created: z.array(z.string()),
  updated: z.array(z.string()),
  unchanged: z.array(z.string()),
  removed: z.array(z.string()),
  revision: z.number(),
})
export type ImplementationTaskSyncResult = z.infer<
  typeof implementationTaskSyncResultSchema
>
export const implementationTaskDeletedSchema = z.object({
  object: z.literal('projects.implementation-task'),
  id: z.string(),
  deleted: z.literal(true),
})
export type ImplementationTaskDeleted = z.infer<
  typeof implementationTaskDeletedSchema
>

export const implementationBriefSchema = z.object({
  object: z.literal('projects.implementation-brief'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  stepId: z.string().nullable(),
  key: z.string(),
  title: z.string(),
  bodyMarkdown: z.string(),
  goal: z.string().nullable(),
  predecessorBriefId: z.string().nullable().optional(),
  lineageKind: z
    .enum(['continuation', 'follow-up', 'replacement'])
    .nullable()
    .optional(),
  continuationReason: z.string().nullable().optional(),
  issuedAt: z.number().nullable().optional(),
  closedAt: z.number().nullable().optional(),
  authorExecutionId: z.string().nullable().optional(),
  authorUserId: z.string().nullable().optional(),
  successorCount: z.number().int().nonnegative().optional(),
  executionCount: z.number().int().nonnegative().optional(),
  status: briefStatusSchema,
  scopePaths: z.array(z.string()),
  forbiddenPaths: z.array(z.string()),
  recommendedCapability: z.string().nullable(),
  position: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ImplementationBrief = z.infer<typeof implementationBriefSchema>
export const implementationBriefListSchema = createListSchema(
  implementationBriefSchema
)
export type ImplementationBriefList = z.infer<
  typeof implementationBriefListSchema
>
export type CreateImplementationBriefInput = {
  key: string
  title: string
  bodyMarkdown: string
  goal?: string | null
  predecessorBriefId?: string | null
  lineageKind?: 'continuation' | 'follow-up' | 'replacement' | null
  continuationReason?: string | null
  stepId?: string | null
  status?: z.infer<typeof briefStatusSchema>
  scopePaths?: string[]
  forbiddenPaths?: string[]
  recommendedCapability?: string | null
  position?: number
  agentExecutionId?: string | null
}
export type UpdateImplementationBriefInput = {
  title?: string
  bodyMarkdown?: string
  goal?: string | null
  stepId?: string | null
  status?: z.infer<typeof briefStatusSchema>
  scopePaths?: string[]
  forbiddenPaths?: string[]
  recommendedCapability?: string | null
  position?: number
  agentExecutionId?: string | null
}

export const implementationDependencySchema = z.object({
  object: z.literal('projects.implementation-dependency'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  fromType: dependencyNodeTypeSchema,
  fromId: z.string(),
  toType: dependencyNodeTypeSchema,
  toId: z.string(),
  createdAt: z.number(),
})
export type ImplementationDependency = z.infer<
  typeof implementationDependencySchema
>
export const implementationDependencyListSchema = createListSchema(
  implementationDependencySchema
)
export type ImplementationDependencyList = z.infer<
  typeof implementationDependencyListSchema
>
export type CreateImplementationDependencyInput = {
  fromType: z.infer<typeof dependencyNodeTypeSchema>
  fromId: string
  toType: z.infer<typeof dependencyNodeTypeSchema>
  toId: string
  agentExecutionId?: string | null
}

export const implementationDecisionSchema = z.object({
  object: z.literal('projects.implementation-decision'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  stepId: z.string().nullable(),
  title: z.string(),
  kind: z.enum(['decision', 'deviation', 'constraint', 'assumption']),
  createdByUserId: z.string().nullable(),
  createdByExecutionId: z.string().nullable(),
  decisionMarkdown: z.string(),
  rationaleMarkdown: z.string(),
  status: decisionStatusSchema,
  supersededById: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ImplementationDecision = z.infer<
  typeof implementationDecisionSchema
>
export const implementationDecisionListSchema = createListSchema(
  implementationDecisionSchema
)
export type ImplementationDecisionList = z.infer<
  typeof implementationDecisionListSchema
>
export type CreateImplementationDecisionInput = {
  title: string
  kind?: 'decision' | 'deviation' | 'constraint' | 'assumption'
  decisionMarkdown: string
  rationaleMarkdown?: string
  stepId?: string | null
  status?: z.infer<typeof decisionStatusSchema>
  agentExecutionId?: string | null
}
export type UpdateImplementationDecisionInput = {
  title?: string
  kind?: 'decision' | 'deviation' | 'constraint' | 'assumption'
  decisionMarkdown?: string
  rationaleMarkdown?: string | null
  stepId?: string | null
  status?: z.infer<typeof decisionStatusSchema>
  supersededById?: string | null
  agentExecutionId?: string | null
}

export const agentExecutionSchema = z.object({
  object: z.literal('projects.agent-execution'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  stepId: z.string().nullable(),
  briefId: z.string().nullable(),
  briefContentHash: z.string().nullable().optional(),
  parentExecutionId: z.string().nullable(),
  delegationDepth: z.number().int().nonnegative().default(0),
  harnessSessionId: z.string().nullable().default(null),
  sourceRef: z.string().nullable().default(null),
  modelProviderKey: z.string().nullable().default(null),
  gatewayProviderKey: z.string().nullable().default(null),
  role: executionRoleSchema,
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  routeKey: z.string().nullable(),
  rawProfile: z.string().nullable(),
  modelKey: z.string().nullable(),
  rawModelIdentifier: z.string().nullable(),
  reasoningEffort: reasoningEffortSchema.nullable(),
  rawReasoningEffort: z.string().nullable(),
  reasoningCanonical: z.string().nullable().optional(),
  canonicalModelKey: z.string().nullable().optional(),
  modelFamily: z.string().nullable().optional(),
  modelDeveloperOrgKey: z.string().nullable().optional(),
  harnessOrgKey: z.string().nullable().optional(),
  controllerHarnessKey: z.string().nullable().optional(),
  modelName: z.string().nullable().default(null),
  harnessName: z.string().nullable().default(null),
  modelIconKey: z.string().nullable().default(null),
  harnessIconKey: z.string().nullable().default(null),
  attributionResolution:
    executionAttributionResolutionSchema.default('unknown'),
  runtimeConfiguration: executionConfigurationSchema.nullable().optional(),
  status: executionStatusSchema,
  startedAt: z.number().nullable(),
  finishedAt: z.number().nullable(),
  exitCode: z.number().nullable(),
  terminationReason: z.string().nullable(),
  reportMarkdown: z.string().nullable(),
  reportSummary: z.string().nullable(),
  reportOutcome: reportOutcomeSchema.nullable(),
  accepted: z.boolean(),
  acceptedAt: z.number().nullable().default(null),
  acceptedByUserId: z.string().nullable().default(null),
  acceptedByExecutionId: z.string().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AgentExecution = z.infer<typeof agentExecutionSchema>
export const agentExecutionListSchema = createListSchema(agentExecutionSchema)
export type AgentExecutionList = z.infer<typeof agentExecutionListSchema>
export const delegationTokenIssueSchema = z.strictObject({
  ttlSeconds: z.number().int().min(60).max(86400).optional(),
  capabilities: z.array(z.string().min(1)).max(60).optional(),
  createdByExecutionId: z.string().trim().min(1).nullable().optional(),
  sourceRef: z.string().trim().min(1).max(300).nullable().optional(),
})
export type DelegationTokenIssueInput = z.infer<
  typeof delegationTokenIssueSchema
>
export const delegationTokenSchema = z.object({
  object: z.literal('projects.delegation-token'),
  id: z.string(),
  tenantId: z.string(),
  executionId: z.string(),
  runId: z.string(),
  token: z.string(),
  expiresAt: z.number(),
  createdAt: z.number(),
})
export type DelegationToken = z.infer<typeof delegationTokenSchema>
export const delegationTokenClaimsSchema = z.object({
  object: z.literal('projects.delegation-claims'),
  executionId: z.string(),
  parentExecutionId: z.string().nullable(),
  projectId: z.string(),
  runId: z.string(),
  issueIds: z.array(z.string()),
  capabilities: z.array(z.string()).nullable(),
  expiresAt: z.number(),
})
export type DelegationTokenClaims = z.infer<typeof delegationTokenClaimsSchema>
export type CreateAgentExecutionInput = {
  sourceRef?: string | null
  modelProviderKey?: string | null
  gatewayProviderKey?: string | null
  role: z.infer<typeof executionRoleSchema>
  stepId?: string | null
  briefId?: string | null
  parentExecutionId?: string | null
  harnessSessionId?: string | null
  harnessKey?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  rawProfile?: string | null
  modelKey?: string | null
  rawModelIdentifier?: string | null
  reasoningEffort?: z.infer<typeof canonicalReasoningEffortSchema> | null
  rawReasoningEffort?: string | null
  runtime?: RuntimeSelectionInput | null
  usage?: AgentExecutionUsageInput | null
  startedAt?: number | null
}
export type UpdateAgentExecutionInput = {
  expectedUpdatedAt?: number | null
  status?: z.infer<typeof executionStatusSchema>
  harnessSessionId?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  rawProfile?: string | null
  rawModelIdentifier?: string | null
  rawReasoningEffort?: string | null
  runtime?: CreateAgentExecutionInput['runtime']
  usage?: AgentExecutionUsageInput | null
  startedAt?: number | null
  finishedAt?: number | null
  exitCode?: number | null
  terminationReason?: string | null
}
export type SubmitExecutionReportInput = {
  reportMarkdown?: string
  reportSummary?: string
  reportOutcome?: z.infer<typeof reportOutcomeSchema>
  status?: z.infer<typeof executionStatusSchema>
}

export const verificationCheckSchema = z.object({
  object: z.literal('projects.verification-check'),
  id: z.string(),
  tenantId: z.string(),
  runId: z.string(),
  stepId: z.string().nullable(),
  briefId: z.string().nullable(),
  executionId: z.string().nullable(),
  name: z.string(),
  kind: checkKindSchema,
  level: checkLevelSchema,
  command: z.string(),
  status: checkStatusSchema,
  summary: z.string(),
  testCount: z.number().nullable(),
  failureCount: z.number().nullable(),
  durationMs: z.number().nullable(),
  externalUrl: z.string().nullable(),
  verifiedAt: z.number().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type VerificationCheck = z.infer<typeof verificationCheckSchema>
export const verificationCheckListSchema = createListSchema(
  verificationCheckSchema
)
export type VerificationCheckList = z.infer<typeof verificationCheckListSchema>
export type CreateVerificationCheckInput = {
  name: string
  kind: z.infer<typeof checkKindSchema>
  level?: z.infer<typeof checkLevelSchema>
  command?: string
  stepId?: string | null
  briefId?: string | null
  executionId?: string | null
  status?: z.infer<typeof checkStatusSchema>
  summary?: string
  testCount?: number | null
  failureCount?: number | null
  durationMs?: number | null
  externalUrl?: string | null
  verifiedAt?: number | null
  agentExecutionId?: string | null
}
export type UpdateVerificationCheckInput = {
  name?: string
  status?: z.infer<typeof checkStatusSchema>
  summary?: string | null
  command?: string | null
  testCount?: number | null
  failureCount?: number | null
  durationMs?: number | null
  externalUrl?: string | null
  verifiedAt?: number | null
  agentExecutionId?: string | null
}

export const acceptanceCriterionSchema = z.object({
  object: z.literal('projects.acceptance-criterion'),
  id: z.string(),
  tenantId: z.string(),
  issueId: z.string(),
  description: z.string(),
  position: z.number(),
  status: criterionStatusSchema,
  verifiedAt: z.number().nullable(),
  verifiedByUserId: z.string().nullable(),
  verifiedByExecutionId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AcceptanceCriterion = z.infer<typeof acceptanceCriterionSchema>
export const acceptanceCriterionListSchema = createListSchema(
  acceptanceCriterionSchema
)
export type AcceptanceCriterionList = z.infer<
  typeof acceptanceCriterionListSchema
>
export type CreateAcceptanceCriterionInput = {
  description: string
  position?: number
  status?: z.infer<typeof criterionStatusSchema>
  agentExecutionId?: string | null
}
export type UpdateAcceptanceCriterionInput = {
  description?: string
  position?: number
  status?: z.infer<typeof criterionStatusSchema>
  verifiedByUserId?: string | null
  verifiedByExecutionId?: string | null
  agentExecutionId?: string | null
}

export const deliveryModuleStateSchema = z.object({
  object: z.literal('projects.delivery-module-state'),
  module: z.string(),
  isEnabled: z.boolean(),
  updatedAt: z.number().nullable(),
})
export type DeliveryModuleState = z.infer<typeof deliveryModuleStateSchema>

export const workItemRolesSchema = z.strictObject({
  bug: z.string().trim().min(1).optional(),
  task: z.string().trim().min(1).optional(),
  feature: z.string().trim().min(1).optional(),
  epic: z.string().trim().min(1).optional(),
  subtask: z.string().trim().min(1).optional(),
})
export type WorkItemRoles = z.infer<typeof workItemRolesSchema>

export const developmentTrackingPolicySchema = z.object({
  object: z.literal('projects.development-tracking-policy'),
  id: z.string(),
  tenantId: z.string(),
  projectId: z.string(),
  policyVersion: z.number().int().min(1).max(2).default(1),
  trackingMode: z.enum(['light', 'standard', 'strict']),
  planPolicy: z.enum(['off', 'on-demand', 'required']),
  nativeTaskSync: z.boolean(),
  briefPolicy: z.enum(['off', 'delegated-only', 'required']),
  reportPolicy: z.enum(['none', 'delegated-only', 'all-executions']),
  verificationPolicy: z.enum(['off', 'recommended', 'required']),
  docsImpactPolicy: z.enum(['off', 'ask-on-change', 'required']),
  reconciliationPolicy: z
    .enum(['off', 'recommended', 'required'])
    .default('recommended'),
  developmentLinkPolicy: z
    .enum(['off', 'when-known', 'required-for-health'])
    .default('when-known'),
  childResultVisibility: z.enum(['status-only', 'summary', 'full-report']),
  repositoryBootstrapPolicy: z.enum([
    'manual',
    'link-if-known',
    'auto-create-on-first-use',
  ]),
  transcriptCapture: z.enum([
    'off',
    'metadata-only',
    'redacted',
    'raw-restricted',
  ]),
  traceCapture: z.enum(['off', 'lifecycle', 'tool-metadata', 'full-redacted']),
  captureMainAgent: z.boolean(),
  captureSubagents: z.boolean(),
  transcriptRetentionDays: z.number().int().nonnegative().nullable(),
  traceRetentionDays: z.number().int().nonnegative().nullable(),
  captureToolPayloads: z.boolean(),
  workItemRoles: workItemRolesSchema.default({}),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type DevelopmentTrackingPolicy = z.infer<
  typeof developmentTrackingPolicySchema
>
type MutableDevelopmentTrackingPolicyFields = Pick<
  DevelopmentTrackingPolicy,
  | 'trackingMode'
  | 'planPolicy'
  | 'nativeTaskSync'
  | 'briefPolicy'
  | 'reportPolicy'
  | 'verificationPolicy'
  | 'docsImpactPolicy'
  | 'reconciliationPolicy'
  | 'developmentLinkPolicy'
  | 'childResultVisibility'
  | 'repositoryBootstrapPolicy'
  | 'captureMainAgent'
  | 'captureSubagents'
  | 'transcriptRetentionDays'
  | 'traceRetentionDays'
  | 'workItemRoles'
>

export type UpdateDevelopmentTrackingPolicyInput = Partial<
  MutableDevelopmentTrackingPolicyFields & {
    transcriptCapture: 'off' | 'metadata-only' | 'redacted'
    traceCapture: 'off' | 'lifecycle' | 'tool-metadata'
    captureToolPayloads: false
  }
>

export const agentArtifactCaptureStatusSchema = z.enum([
  'pending',
  'uploading',
  'captured',
  'failed',
  'incomplete',
  'expired',
])

export const agentArtifactRedactionStatusSchema = z.enum([
  'pending',
  'redacted',
  'skipped',
])

export const agentTranscriptScopeSchema = z.enum([
  'session',
  'execution',
  'subagent',
])

/** Metadata for human archive views. It deliberately has no Storage file ID. */
export const agentTranscriptMetadataSchema = z.object({
  object: z.literal('projects.agent-transcript'),
  id: z.string(),
  harnessSessionId: z.string().nullable(),
  executionId: z.string().nullable(),
  runId: z.string().nullable(),
  chunkIndex: z.number().int().nonnegative(),
  scope: agentTranscriptScopeSchema,
  sourceAgentId: z.string().nullable(),
  sourceSessionRef: z.string().nullable(),
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  modelKey: z.string().nullable(),
  format: z.string(),
  mimeType: z.string().nullable(),
  sourceFormatVersion: z.string().nullable(),
  encoding: z.string(),
  messageCount: z.number().int().nonnegative(),
  byteSize: z.number().int().nonnegative(),
  capturePolicy: z.enum(['metadata-only', 'redacted', 'raw-restricted']),
  captureStatus: agentArtifactCaptureStatusSchema,
  redactionStatus: agentArtifactRedactionStatusSchema,
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  capturedAt: z.number().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AgentTranscriptMetadata = z.infer<
  typeof agentTranscriptMetadataSchema
>

export const agentTraceArtifactMetadataSchema = z.object({
  object: z.literal('projects.agent-trace-artifact'),
  id: z.string(),
  harnessSessionId: z.string().nullable(),
  executionId: z.string().nullable(),
  runId: z.string().nullable(),
  chunkIndex: z.number().int().nonnegative(),
  harnessKey: z.string().nullable(),
  harnessVersion: z.string().nullable(),
  modelKey: z.string().nullable(),
  format: z.literal('ndjson'),
  encoding: z.string(),
  eventCount: z.number().int().nonnegative(),
  byteSize: z.number().int().nonnegative(),
  capturePolicy: z.enum(['lifecycle', 'tool-metadata', 'full-redacted']),
  captureStatus: agentArtifactCaptureStatusSchema,
  redactionStatus: agentArtifactRedactionStatusSchema,
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  capturedAt: z.number().nullable(),
  failureCode: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type AgentTraceArtifactMetadata = z.infer<
  typeof agentTraceArtifactMetadataSchema
>
export const agentTranscriptMetadataListSchema = z.array(
  agentTranscriptMetadataSchema
)
export const agentTraceArtifactMetadataListSchema = z.array(
  agentTraceArtifactMetadataSchema
)

export const agentTranscriptSearchResultSchema = z.object({
  messageIndex: z.number().int().positive(),
  timestamp: z.number().nullable(),
  speaker: z.string().nullable(),
  excerpt: z.string().min(1).max(300),
})
export const agentTranscriptSearchResponseSchema = z.object({
  object: z.literal('projects.agent-transcript-search'),
  transcriptId: z.string(),
  query: z.string(),
  results: z.array(agentTranscriptSearchResultSchema).max(20),
})
export type AgentTranscriptSearchResponse = z.infer<
  typeof agentTranscriptSearchResponseSchema
>

export const agentTraceEventSummarySchema = z.object({
  at: z.number().int().nonnegative(),
  harness: z.string(),
  nativeAgentId: z.string().nullable(),
  event: z.enum([
    'session.start',
    'session.end',
    'turn.stop',
    'tool.start',
    'tool.finish',
    'tool.failure',
    'subagent.start',
    'subagent.stop',
    'compact.start',
    'compact.finish',
  ]),
  tool: z
    .object({
      name: z.string(),
      durationMs: z.number().nonnegative().optional(),
      success: z.boolean().optional(),
    })
    .optional(),
})
export const agentTraceEventsResponseSchema = z.object({
  object: z.literal('projects.agent-trace-events'),
  traceId: z.string(),
  events: z.array(agentTraceEventSummarySchema).max(100),
})
export type AgentTraceEventsResponse = z.infer<
  typeof agentTraceEventsResponseSchema
>

export const agentTranscriptSegmentSchema = z.object({
  object: z.literal('projects.agent-transcript-segment'),
  id: z.string(),
  transcriptId: z.string(),
  runId: z.string(),
  executionId: z.string().nullable(),
  startOffset: z.number().int().nonnegative().nullable(),
  endOffset: z.number().int().nonnegative().nullable(),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
})
export type AgentTranscriptSegment = z.infer<
  typeof agentTranscriptSegmentSchema
>

export const agentArtifactCaptureInitInputSchema = z.discriminatedUnion(
  'kind',
  [
    z.strictObject({
      kind: z.literal('transcript'),
      harnessSessionId: z.string().min(1),
      runId: z.string().min(1).nullable().optional(),
      executionId: z.string().min(1).nullable().optional(),
      sourceAgentId: z.string().min(1).nullable().optional(),
      sourceSessionRef: z.string().min(1).nullable().optional(),
      scope: agentTranscriptScopeSchema,
      idempotencyKey: z.string().min(1).max(300),
      chunkIndex: z.number().int().nonnegative().optional(),
      format: z.string().min(1).max(100),
      mimeType: z.string().min(1).max(150),
      sourceFormatVersion: z.string().max(100).nullable().optional(),
      byteSize: z.number().int().nonnegative().max(2_147_483_647),
      incomplete: z.boolean().optional(),
      contentSha256: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable()
        .optional(),
      messageCount: z.number().int().nonnegative().optional(),
      startedAt: z.number().int().nonnegative().nullable().optional(),
      endedAt: z.number().int().nonnegative().nullable().optional(),
    }),
    z.strictObject({
      kind: z.literal('trace'),
      harnessSessionId: z.string().min(1),
      runId: z.string().min(1).nullable().optional(),
      executionId: z.string().min(1).nullable().optional(),
      sourceAgentId: z.string().min(1).nullable().optional(),
      sourceSessionRef: z.string().min(1).nullable().optional(),
      scope: agentTranscriptScopeSchema,
      idempotencyKey: z.string().min(1).max(300),
      chunkIndex: z.number().int().nonnegative().optional(),
      format: z.literal('ndjson'),
      mimeType: z.string().min(1).max(150),
      byteSize: z
        .number()
        .int()
        .nonnegative()
        .max(25 * 1024 * 1024),
      incomplete: z.boolean().optional(),
      contentSha256: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable()
        .optional(),
      eventCount: z.number().int().nonnegative().optional(),
      startedAt: z.number().int().nonnegative().nullable().optional(),
      endedAt: z.number().int().nonnegative().nullable().optional(),
    }),
  ]
)
export type AgentArtifactCaptureInitInput = z.infer<
  typeof agentArtifactCaptureInitInputSchema
>

export const agentArtifactUploadTargetSchema = z.strictObject({
  sessionId: z.string().min(1),
  fileId: z.string().min(1),
  uploadUrl: z.url(),
  method: z.literal('PUT'),
  headers: z.record(z.string(), z.string()),
})

export const agentArtifactCaptureInitResultSchema = z.strictObject({
  object: z.literal('projects.agent-artifact-capture'),
  captureId: z.string().nullable(),
  status: z.enum([
    'disabled',
    'metadata-only',
    'uploading',
    'captured',
    'incomplete',
    'failed',
  ]),
  upload: agentArtifactUploadTargetSchema.nullable(),
})
export type AgentArtifactCaptureInitResult = z.infer<
  typeof agentArtifactCaptureInitResultSchema
>

export const agentArtifactCaptureFinalizeInputSchema = z.strictObject({
  contentSha256: z.string().regex(/^[a-f0-9]{64}$/),
  byteSize: z
    .number()
    .int()
    .positive()
    .max(50 * 1024 * 1024),
  messageCount: z.number().int().nonnegative().optional(),
  eventCount: z.number().int().nonnegative().optional(),
  redactionStatus: agentArtifactRedactionStatusSchema,
  redactionRulesVersion: z.string().min(1).max(100).optional(),
  incomplete: z.boolean().optional(),
})
export type AgentArtifactCaptureFinalizeInput = z.infer<
  typeof agentArtifactCaptureFinalizeInputSchema
>
export const agentArtifactCaptureFailInputSchema = z.strictObject({
  failureCode: z.string().regex(/^[a-z0-9-]{1,80}$/),
})
export type AgentArtifactCaptureFailInput = z.infer<
  typeof agentArtifactCaptureFailInputSchema
>
export const agentArtifactCaptureFinalizeResultSchema = z.strictObject({
  captureId: z.string().min(1),
  status: z.enum(['captured', 'failed', 'incomplete']),
})
export type AgentArtifactCaptureFinalizeResult = z.infer<
  typeof agentArtifactCaptureFinalizeResultSchema
>

/** Short-lived read capability; the Storage file ID remains server-only. */
export const agentArtifactReadUrlSchema = z.strictObject({
  object: z.literal('projects.agent-artifact-read-url'),
  url: z.url(),
  expiresAt: z.number().int().positive().nullable(),
})
export type AgentArtifactReadUrl = z.infer<typeof agentArtifactReadUrlSchema>

export const implementationContextSchema = z.object({
  object: z.literal('projects.implementation-context'),
  issue: issueSchema,
  run: implementationRunSchema,
  steps: z.array(implementationStepSchema),
  briefs: z.array(implementationBriefSchema),
  decisions: z.array(implementationDecisionSchema),
  dependencies: z.array(implementationDependencySchema),
  criteria: z.array(acceptanceCriterionSchema),
  checks: z.array(verificationCheckSchema),
  executions: z.array(agentExecutionSchema),
  developmentLinks: z.array(developmentLinkSchema),
  verification: z.object({
    openChecks: z.array(z.string()),
    openCriteria: z.array(z.string()),
    failedChecks: z.array(z.string()).default([]),
    pendingChecks: z.array(z.string()).default([]),
    /** @deprecated Use `lifecycle.canTerminate`; retained for compatibility. */
    canComplete: z.boolean().optional(),
    /** @deprecated Use `trackingHealth.requirements`; retained for compatibility. */
    blockers: z.array(completionBlockerSchema).optional(),
  }),
  lifecycle: z.object({
    canTerminate: z.boolean(),
    hardBlockers: z.array(completionBlockerSchema),
  }),
  trackingHealth: trackingHealthResultSchema,
  externalWorkItems: z.array(externalTrackingReferenceSchema).optional(),
  markdown: z.string(),
})
export type ImplementationContext = z.infer<typeof implementationContextSchema>

export const implementationBriefContextSchema = z.object({
  object: z.literal('projects.implementation-brief-context'),
  issue: issueSchema,
  run: implementationRunSchema,
  brief: implementationBriefSchema,
  step: implementationStepSchema.nullable(),
  decisions: z.array(implementationDecisionSchema),
  dependencies: z.array(implementationDependencySchema),
  criteria: z.array(acceptanceCriterionSchema),
  checks: z.array(verificationCheckSchema),
  markdown: z.string(),
})
export type ImplementationBriefContext = z.infer<
  typeof implementationBriefContextSchema
>

export const implementationHandoffSchema = z.object({
  object: z.literal('projects.implementation-handoff'),
  issue: issueSchema,
  run: implementationRunSchema,
  steps: z.array(implementationStepSchema),
  briefs: z.array(implementationBriefSchema),
  decisions: z.array(implementationDecisionSchema),
  criteria: z.array(acceptanceCriterionSchema),
  checks: z.array(verificationCheckSchema),
  externalWorkItems: z.array(externalTrackingReferenceSchema).optional(),
  markdown: z.string(),
})
export type ImplementationHandoff = z.infer<typeof implementationHandoffSchema>

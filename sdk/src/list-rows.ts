import { z, type ZodType } from 'zod'

import { aiLifecycleSchema } from './ai-runtime.js'
import { runStatusSchema } from './delivery-enums.js'
import {
  agreementListRowSchema,
  approvalListRowSchema,
  clientRequestListRowSchema,
  customerDocumentListRowSchema,
  customerListRowSchema,
  engagementListRowSchema,
  renewalListRowSchema,
  type AgreementListRow,
  type ApprovalListRow,
  type ClientRequestListRow,
  type CustomerDocumentListRow,
  type CustomerListRow,
  type EngagementListRow,
  type RenewalListRow,
} from './customer-list-rows.js'
import { executionReportSummarySchema } from './delivery-provenance-types.js'
import { goalDetailSchema } from './goal-details.js'
import { initiativeRollupSchema, initiativeSchema } from './initiatives.js'
import { webhookDeliverySchema } from './integration-schemas.js'
import { planSummarySchema } from './plans.js'
import { projectProgressSchema } from './project-progress.js'
import { serializedTeamSchema } from './teams/contracts.js'
import {
  aiCatalogSearchResultSchema,
  automationRunSchema,
  captureSchema,
  customRecordSchema,
  cycleSchema,
  decisionInboxItemSchema,
  issuePrioritySchema,
  labelSchema,
  notificationSchema,
  projectSchema,
  releaseSchema,
  taskListSchema,
  timeEntrySchema,
  timesheetSchema,
  timeTotalsSchema,
} from './types.js'
import { statusUpdateFeedSubjectSchema } from './types/status-update-feed.js'
import {
  moduleKeyOf,
  type ModuleResourceKey,
} from './views/resources/custom-modules.js'

/*
 * The rows of the lists that run on views. Each is the record with the names
 * and totals its columns show, so a page never has to ask for them row by row.
 */

const name = z.string().nullable()
const count = z.number().int().nonnegative()
/** Work done out of all work; canceled work is in neither. */
export const workProgressSchema = z.object({ total: count, completed: count })
export type WorkProgress = z.infer<typeof workProgressSchema>

export const projectListRowSchema = projectSchema.extend({
  teams: z.array(
    z.object({ id: z.string(), key: z.string(), name: z.string() })
  ),
  progress: projectProgressSchema,
  blockedIssueCount: count,
  lastUpdateAt: z.number().nullable(),
})
export type ProjectListRow = z.infer<typeof projectListRowSchema>

export const goalListRowSchema = goalDetailSchema.extend({
  projectName: name,
  teamName: name,
  progress: workProgressSchema,
})
export type GoalListRow = z.infer<typeof goalListRowSchema>

export const initiativeListRowSchema = initiativeSchema.extend({
  leadTeamName: name,
  rollup: initiativeRollupSchema.nullable(),
})
export type InitiativeListRow = z.infer<typeof initiativeListRowSchema>

export const cycleListRowSchema = cycleSchema.extend({
  projectName: name,
  teamName: name,
})
export type CycleListRow = z.infer<typeof cycleListRowSchema>

export const labelListRowSchema = labelSchema.extend({
  groupName: name,
  /** Labels in this group; 0 for a label. */
  childCount: count,
})
export type LabelListRow = z.infer<typeof labelListRowSchema>

export const teamListRowSchema = serializedTeamSchema.extend({
  parentTeamName: name,
  memberCount: count,
})
export type TeamListRow = z.infer<typeof teamListRowSchema>

export const taskListRowSchema = taskListSchema.extend({ goalName: name })
export type TaskListRow = z.infer<typeof taskListRowSchema>

export const updateListRowSchema = z.object({
  id: z.string(),
  subjectType: statusUpdateFeedSubjectSchema,
  subjectId: z.string(),
  subjectName: z.string(),
  health: z.string(),
  excerpt: z.string(),
  authorUserId: name,
  /** Null while it is a draft. */
  publishedAt: z.number().nullable(),
  createdAt: z.number(),
  followed: z.boolean(),
  directlyFollowed: z.boolean(),
})
export type UpdateListRow = z.infer<typeof updateListRowSchema>

/** Another record a row links to. */
const linkedSchema = z.object({ id: z.string(), name: z.string() })
const linkedIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
})

export const runListRowSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  summary: name,
  status: runStatusSchema,
  issue: linkedIssueSchema,
  projectId: z.string(),
  projectName: z.string(),
  ownerUserId: name,
  /** The agent that leads the run; null before one starts. */
  agent: z
    .object({ role: name, harness: name, model: name, effort: name })
    .nullable(),
  workerCount: count,
  startedAt: z.number().nullable(),
  completedAt: z.number().nullable(),
  /** Until now for a run that has not finished. */
  durationSeconds: z.number().nullable(),
  /** API-price value; null when nothing was priced. */
  apiValue: z.object({ amount: z.string(), currency: z.string() }).nullable(),
  tokens: z.number().nullable(),
  tasks: workProgressSchema,
  checks: z.object({ total: count, failed: count }),
  pullRequests: z.array(
    z.object({
      id: z.string(),
      number: z.number().int(),
      url: z.string(),
      state: z.string(),
    })
  ),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type RunListRow = z.infer<typeof runListRowSchema>

export const planListRowSchema = planSummarySchema.extend({
  /** The plan that leads its Project. */
  primary: z.boolean(),
  goals: z.array(linkedSchema),
  /** The Issue an implementation plan is for. */
  issue: linkedIssueSchema.nullable(),
  createdAt: z.number(),
})
export type PlanListRow = z.infer<typeof planListRowSchema>

export type ExecutionReportListRow = z.infer<
  typeof executionReportSummarySchema
>

export const decisionListRowSchema = decisionInboxItemSchema.omit({
  bodyMarkdown: true,
})
export type DecisionListRow = z.infer<typeof decisionListRowSchema>

export const releaseListRowSchema = releaseSchema.extend({
  unitName: z.string(),
  changeCount: count,
  /** Editions of this release that run in production now. */
  production: z.array(z.string()),
})
export type ReleaseListRow = z.infer<typeof releaseListRowSchema>

export const reviewListRowSchema = z.object({
  id: z.string(),
  summary: z.string(),
  category: z.string(),
  risk: z.enum(['low', 'medium', 'high', 'critical']),
  surprised: z.boolean(),
  projectId: z.string(),
  projectName: z.string(),
  module: linkedSchema.nullable(),
  issue: linkedIssueSchema.nullable(),
  reviewedByUserId: name,
  /** Null while it is open. */
  reviewedAt: z.number().nullable(),
  createdAt: z.number(),
})
export type ReviewListRow = z.infer<typeof reviewListRowSchema>

export const verificationListRowSchema = z.object({
  id: z.string(),
  kind: z.enum(['criterion', 'check']),
  title: z.string(),
  status: z.enum(['pending', 'passed', 'failed', 'waived', 'skipped']),
  issue: linkedIssueSchema.nullable(),
  /**
   * A check belongs to its run. A criterion names the newest run of its Issue,
   * which may not be the one that proved it.
   */
  run: z
    .object({ id: z.string(), number: z.number().int(), title: z.string() })
    .nullable(),
  externalUrl: name,
  updatedAt: z.number(),
})
export type VerificationListRow = z.infer<typeof verificationListRowSchema>

export const aiModelListRowSchema = aiCatalogSearchResultSchema
  .omit({ matchedOn: true })
  .extend({
    id: z.string(),
    lifecycle: aiLifecycleSchema,
    /** The developer's own price for a million tokens. */
    price: z
      .object({
        inputPerMillion: name,
        outputPerMillion: name,
        currency: z.string(),
      })
      .nullable(),
  })
export type AiModelListRow = z.infer<typeof aiModelListRowSchema>

const linkedIssue = z
  .object({ id: z.string(), identifier: z.string(), title: z.string() })
  .nullable()

export const timeEntryListRowSchema = timeEntrySchema.extend({
  projectName: name,
  issue: linkedIssue,
  goalName: name,
  taskListName: name,
})
export type TimeEntryListRow = z.infer<typeof timeEntryListRowSchema>

export const timesheetListRowSchema = timesheetSchema.extend({
  totals: timeTotalsSchema,
})
export type TimesheetListRow = z.infer<typeof timesheetListRowSchema>

export const triageListRowSchema = z.object({
  /** The Issue; a triage entry has no ID of its own. */
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  priority: issuePrioritySchema,
  source: z.string(),
  team: z.object({ id: z.string(), key: z.string(), name: z.string() }),
  projectName: name,
  createdBy: name,
  enteredAt: z.number(),
})
export type TriageListRow = z.infer<typeof triageListRowSchema>

export const captureListRowSchema = captureSchema.extend({
  projectName: name,
  promotedIssue: linkedIssue,
})
export type CaptureListRow = z.infer<typeof captureListRowSchema>

export const notificationListRowSchema = notificationSchema
export type NotificationListRow = z.infer<typeof notificationListRowSchema>

export const customRecordListRowSchema = customRecordSchema.extend({
  projectName: name,
})
export type CustomRecordListRow = z.infer<typeof customRecordListRowSchema>

/** A member, or an invitation that is still open. */
export const userListRowSchema = z.object({
  object: z.literal('projects.user'),
  /** The membership, or the invitation. */
  id: z.string(),
  kind: z.enum(['member', 'invite']),
  userId: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string().nullable(),
  avatar: z.string().nullable(),
  position: z.string().nullable(),
  role: z.string(),
  status: z.enum(['active', 'invited', 'deactivated']),
  /** What Projects knows of the person; null when it knows nothing. */
  access: z
    .object({
      projectsAccess: z.boolean(),
      memberType: z.enum(['member', 'guest', 'unknown']),
      teams: z.array(
        z.object({ id: z.string(), name: z.string(), role: z.string() })
      ),
      projects: z.array(
        z.object({ id: z.string(), name: z.string(), role: z.string() })
      ),
    })
    .nullable(),
  expiresAt: z.number().nullable(),
  inviteUrl: z.string().nullable(),
  createdAt: z.number(),
})
export type UserListRow = z.infer<typeof userListRowSchema>

export const webhookDeliveryListRowSchema = webhookDeliverySchema.extend({
  eventType: z.string(),
})
export type WebhookDeliveryListRow = z.infer<
  typeof webhookDeliveryListRowSchema
>

export const automationRunListRowSchema = automationRunSchema
export type AutomationRunListRow = z.infer<typeof automationRunListRowSchema>

/** The row each list returns, by resource key. */
export type ListRows = {
  'projects.projects': ProjectListRow
  'projects.goals': GoalListRow
  'projects.initiatives': InitiativeListRow
  'projects.cycles': CycleListRow
  'projects.labels': LabelListRow
  'projects.teams': TeamListRow
  'projects.task-lists': TaskListRow
  'projects.updates': UpdateListRow
  'projects.runs': RunListRow
  'projects.plans': PlanListRow
  'projects.execution-reports': ExecutionReportListRow
  'projects.decisions': DecisionListRow
  'projects.releases': ReleaseListRow
  'projects.reviews': ReviewListRow
  'projects.verification': VerificationListRow
  'projects.ai-models': AiModelListRow
  'projects.customers': CustomerListRow
  'projects.engagements': EngagementListRow
  'projects.client-requests': ClientRequestListRow
  'projects.approvals': ApprovalListRow
  'projects.agreements': AgreementListRow
  'projects.customer-documents': CustomerDocumentListRow
  'projects.renewals': RenewalListRow
  'projects.time-entries': TimeEntryListRow
  'projects.timesheets': TimesheetListRow
  'projects.triage': TriageListRow
  'projects.captures': CaptureListRow
  'projects.notifications': NotificationListRow
  'projects.users': UserListRow
  'projects.webhook-deliveries': WebhookDeliveryListRow
  'projects.automation-runs': AutomationRunListRow
  [resource: ModuleResourceKey]: CustomRecordListRow
}

export const LIST_ROW_SCHEMAS: {
  [Key in Exclude<keyof ListRows, ModuleResourceKey>]: ZodType<ListRows[Key]>
} = {
  'projects.projects': projectListRowSchema,
  'projects.goals': goalListRowSchema,
  'projects.initiatives': initiativeListRowSchema,
  'projects.cycles': cycleListRowSchema,
  'projects.labels': labelListRowSchema,
  'projects.teams': teamListRowSchema,
  'projects.task-lists': taskListRowSchema,
  'projects.updates': updateListRowSchema,
  'projects.runs': runListRowSchema,
  'projects.plans': planListRowSchema,
  'projects.execution-reports': executionReportSummarySchema,
  'projects.decisions': decisionListRowSchema,
  'projects.releases': releaseListRowSchema,
  'projects.reviews': reviewListRowSchema,
  'projects.verification': verificationListRowSchema,
  'projects.ai-models': aiModelListRowSchema,
  'projects.customers': customerListRowSchema,
  'projects.engagements': engagementListRowSchema,
  'projects.client-requests': clientRequestListRowSchema,
  'projects.approvals': approvalListRowSchema,
  'projects.agreements': agreementListRowSchema,
  'projects.customer-documents': customerDocumentListRowSchema,
  'projects.renewals': renewalListRowSchema,
  'projects.time-entries': timeEntryListRowSchema,
  'projects.timesheets': timesheetListRowSchema,
  'projects.triage': triageListRowSchema,
  'projects.captures': captureListRowSchema,
  'projects.notifications': notificationListRowSchema,
  'projects.users': userListRowSchema,
  'projects.webhook-deliveries': webhookDeliveryListRowSchema,
  'projects.automation-runs': automationRunListRowSchema,
}

/** What one row of a list looks like; every custom module's rows look alike. */
export const listRowSchema = <Key extends keyof ListRows>(
  resource: Key
): ZodType<ListRows[Key]> =>
  (moduleKeyOf(resource) === null
    ? LIST_ROW_SCHEMAS[resource as keyof typeof LIST_ROW_SCHEMAS]
    : customRecordListRowSchema) as ZodType<ListRows[Key]>

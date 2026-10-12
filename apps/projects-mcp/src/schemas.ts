import {
  budgetVarianceReportSchema,
  commentSchema,
  customModuleSchema,
  customRecordSchema,
  cycleSchema,
  healthReportSchema,
  issueEventSchema,
  issueDependencySchema,
  issueDependencyTypeSchema,
  issueDependencyViewSchema,
  issueOrderSchema,
  issuePrioritySchema,
  stepKindSchema,
  issueSchema,
  labelSchema,
  captureSchema,
  milestoneDetailSchema,
  milestoneSchema,
  projectHealthSchema,
  projectSchema,
  projectStatusSchema,
  projectTemplateSchema,
  taskListSchema,
  tenantSchema,
  timeApprovalStatusSchema,
  timeEntrySchema,
  timeReportGroupSchema,
  timeReportSchema,
  timeSummaryGroupBySchema,
  timeSummarySchema,
  workloadReportSchema,
  workReportSchema,
  workKindSchema,
  workflowStateKeySchema,
  workflowStateSchema,
  workItemTypeSchema,
  workItemRolesSchema,
  wikiPageSummaryListSchema,
  trackingWarningSchema,
  workIntentSchema,
  runtimeSelectionInputSchema,
  canonicalReasoningEffortSchema,
  AI_MODEL_KEY_MAX,
  AI_HARNESS_KEY_MAX,
  AI_ROUTE_KEY_MAX,
  AI_RAW_MODEL_IDENTIFIER_MAX,
  agentExecutionUsageInputSchema,
  aiRuntimeOptionsResolutionSchema,
  aiModelSchema,
  aiHarnessSchema,
  resolvedAiAttributionSchema,
} from '@876/projects/contracts'
import {
  activityItemSchema,
  wikiPageSchema,
  wikiPageKindSchema,
} from '@876/projects'
import {
  acceptanceCriterionSchema as acceptanceCriterionPayloadSchema,
  agentExecutionReportSchema as agentExecutionReportPayloadSchema,
  compactImplementationContextOutputSchema as compactImplementationContextPayloadSchema,
  developmentTrackingPolicySchema as developmentTrackingPolicyPayloadSchema,
  agentExecutionReportSummarySchema as agentExecutionReportSummaryPayloadSchema,
  agentExecutionSchema as agentExecutionPayloadSchema,
  delegationTokenSchema as delegationTokenPayloadSchema,
  deletedSchema as deletedPayloadSchema,
  implementationBriefContextSchema as implementationBriefContextPayloadSchema,
  implementationBriefSchema as implementationBriefPayloadSchema,
  implementationContextSchema as implementationContextPayloadSchema,
  implementationDecisionSchema as implementationDecisionPayloadSchema,
  implementationHandoffSchema as implementationHandoffPayloadSchema,
  implementationRunSchema as implementationRunPayloadSchema,
  implementationPlanSchema as implementationPlanPayloadSchema,
  implementationPlanRevisionSchema as implementationPlanRevisionPayloadSchema,
  harnessSessionSchema as harnessSessionPayloadSchema,
  implementationStepSchema as implementationStepPayloadSchema,
  implementationTaskSchema as implementationTaskPayloadSchema,
  repositorySchema as repositoryPayloadSchema,
  verificationCheckSchema as verificationCheckPayloadSchema,
} from '@876/projects/contracts'
import { z } from 'zod'

/**
 * Timestamp schema for optional inputs that can be provided as a Unix second integer
 * or an ISO-8601 string, transformed into Unix seconds.
 */
export const timestampSchema = z
  .union([z.number().int().nonnegative(), z.string().trim().min(1)])
  .optional()
  .describe('Unix timestamp in seconds or an ISO-8601 date string.')
  .transform((val, ctx) => {
    if (val === undefined) return undefined
    if (typeof val === 'number') return val
    if (/^\d+$/.test(val)) return parseInt(val, 10)
    const parsed = Date.parse(val)
    if (isNaN(parsed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid ISO-8601 date string: ${val}`,
      })
      return z.NEVER
    }
    return Math.floor(parsed / 1000)
  })

/**
 * Nullable timestamp schema for update inputs that can be cleared by passing null.
 */
export const nullableTimestampSchema = z
  .union([z.number().int().nonnegative(), z.string().trim().min(1), z.null()])
  .optional()
  .describe(
    'Unix timestamp in seconds, ISO-8601 date string, or null to clear.'
  )
  .transform((val, ctx) => {
    if (val === undefined) return undefined
    if (val === null) return null
    if (typeof val === 'number') return val
    if (/^\d+$/.test(val)) return parseInt(val, 10)
    const parsed = Date.parse(val)
    if (isNaN(parsed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid ISO-8601 date string: ${val}`,
      })
      return z.NEVER
    }
    return Math.floor(parsed / 1000)
  })

export const requiredTimestampSchema = z
  .union([z.number().int().nonnegative(), z.string().trim().min(1)])
  .describe('Unix timestamp in seconds or an ISO-8601 date string.')
  .transform((val, ctx) => {
    if (typeof val === 'number') return val
    if (/^\d+$/.test(val)) return parseInt(val, 10)
    const parsed = Date.parse(val)
    if (isNaN(parsed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Invalid ISO-8601 date string: ${val}`,
      })
      return z.NEVER
    }
    return Math.floor(parsed / 1000)
  })

/**
 * Custom-field value payload input schema.
 */
export const customFieldValueArgsSchema = z
  .object({
    fieldId: z
      .string()
      .trim()
      .min(1)
      .describe('The configured custom-field ID (cf_...).'),
    value: z
      .union([
        z.string(),
        z.number().int(),
        z.boolean(),
        z.array(z.string().trim().min(1)),
        z.null(),
      ])
      .describe(
        'Typed field value. Use string, integer number, boolean, string array, or null according to the custom-field type.'
      ),
  })
  .strict()

// ============================================================================
// Tool Input Schemas
// ============================================================================

export const workspaceGetSchema = z.object({}).strict()

export const projectsListSchema = z
  .object({
    status: projectStatusSchema
      .optional()
      .describe(
        'Filter projects by status (planned, active, paused, completed, canceled).'
      ),
    lead: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter projects by lead user ID.'),
    q: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Search query to filter projects by name.'),
    includeArchived: z
      .boolean()
      .optional()
      .describe(
        'Whether to include archived projects in the results (default: false).'
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe(
        'Maximum number of projects to return (1 to 100, default: 25).'
      ),
  })
  .strict()

export const projectGetSchema = z
  .object({
    project: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique ID (prj_...) or key (such as CONSOLE) of the project to retrieve.'
      ),
  })
  .strict()

export const projectCreateSchema = z
  .object({
    name: z.string().trim().min(1).describe('Display name of the project.'),
    key: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional uppercase key identifier for the project (e.g. CONSOLE). Auto-generated if omitted.'
      ),
    description: z
      .string()
      .trim()
      .optional()
      .describe('Optional markdown description of the project.'),
    leadUserId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional user ID of the project lead.'),
    status: projectStatusSchema
      .optional()
      .describe(
        'Project status (planned, active, paused, completed, canceled; default: planned).'
      ),
    health: projectHealthSchema
      .optional()
      .describe(
        'Project health signal (on-track, at-risk, off-track; default: on-track).'
      ),
    targetDate: timestampSchema.describe(
      'Target completion date as Unix timestamp seconds or ISO-8601 string.'
    ),
    defaultWorkItemTypeId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Optional configured work item type ID to use when an issue in this project omits typeKey. Use work_item_types_list to discover valid IDs.'
      ),
  })
  .strict()

export const projectUpdateSchema = z
  .object({
    project: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique ID (prj_...) or key (such as CONSOLE) of the project to update.'
      ),
    name: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('New display name of the project.'),
    key: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('New uppercase key identifier for the project.'),
    description: z
      .string()
      .trim()
      .nullable()
      .optional()
      .describe('New description of the project. Pass null to clear.'),
    leadUserId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('New user ID of the project lead. Pass null to clear.'),
    status: projectStatusSchema
      .optional()
      .describe(
        'New project status (planned, active, paused, completed, canceled).'
      ),
    health: projectHealthSchema
      .optional()
      .describe('New project health signal (on-track, at-risk, off-track).'),
    targetDate: nullableTimestampSchema.describe(
      'New target completion date as Unix timestamp seconds or ISO-8601 string. Pass null to clear.'
    ),
    defaultWorkItemTypeId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Configured work item type ID to make the project default. Pass null to clear it; use work_item_types_list to discover valid IDs.'
      ),
  })
  .strict()

export const issuesListSchema = z
  .object({
    project: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter issues by project ID or key (e.g. CONSOLE).'),
    status: z
      .union([workflowStateKeySchema, z.array(workflowStateKeySchema)])
      .optional()
      .describe(
        'Filter by a configured workflow-state key. Also accepts an array of configured state keys. Use workflow_states_list first instead of assuming fixed names.'
      ),
    priority: z
      .union([issuePrioritySchema, z.array(issuePrioritySchema)])
      .optional()
      .describe(
        'Filter by issue priority (none, low, medium, high, urgent). Also accepts an array of priorities.'
      ),
    workKind: z
      .union([workKindSchema, z.array(workKindSchema)])
      .optional()
      .describe(
        'Filter by semantic work kind (cleanup, refactor, documentation, testing, performance, security, infrastructure, migration, design, investigation). Also accepts an array of kinds.'
      ),
    assignee: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter issues assigned to a specific user ID.'),
    label: z
      .union([z.string().trim().min(1), z.array(z.string().trim().min(1))])
      .optional()
      .describe(
        'Filter issues by label name or ID. Also accepts an array of label names or IDs.'
      ),
    parent: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter sub-issues by parent issue ID or identifier.'),
    q: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Free-text search query matching title, identifier, or description.'
      ),
    updatedSince: timestampSchema.describe(
      'Filter issues updated since a given time (Unix seconds or ISO-8601 date string).'
    ),
    order: issueOrderSchema
      .optional()
      .describe(
        'Sort order for issues (manual, updated, created, priority; default: updated).'
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum number of issues to return (1 to 100, default: 25).'),
  })
  .strict()

export const issueGetSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique issue ID (iss_...) or human-readable identifier (such as CONSOLE-12).'
      ),
    includeComments: z
      .boolean()
      .optional()
      .describe('Include the full comment thread (default: true).'),
  })
  .strict()

export const issueBriefSchema = z
  .object({
    ref: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique issue ID or human-readable identifier (such as CONSOLE-12).'
      ),
  })
  .strict()

export const issueDependenciesListSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Issue ID or identifier whose normalized dependencies to list.'
      ),
  })
  .strict()

export const issueDependencyCreateSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe('An endpoint issue ID or identifier for this dependency.'),
    predecessorIssueId: z
      .string()
      .trim()
      .min(1)
      .describe('Issue ID or identifier that must happen first.'),
    successorIssueId: z
      .string()
      .trim()
      .min(1)
      .describe('Issue ID or identifier that depends on the predecessor.'),
    type: issueDependencyTypeSchema
      .optional()
      .describe('Dependency type; defaults to finish-to-start.'),
    lagMinutes: z
      .number()
      .int()
      .optional()
      .describe('Optional signed lag in minutes; defaults to zero.'),
  })
  .strict()

export const issueCreateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .describe('Title of the issue describing the task or bug.'),
    summary: z
      .string()
      .trim()
      .min(1)
      .max(280)
      .nullable()
      .optional()
      .describe('Short plain-language summary, up to 280 characters.'),
    project: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Project ID or key (e.g. CONSOLE) to create the issue in. If omitted, files in Triage.'
      ),
    description: z
      .string()
      .trim()
      .optional()
      .describe('Markdown description detailing the issue.'),
    status: workflowStateKeySchema
      .optional()
      .describe(
        'Configured workflow-state key. Omit to use the tenant default. Use workflow_states_list to discover valid keys.'
      ),
    typeKey: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Configured work item type key. Omit to use the project default, then tenant default. Use work_item_types_list to discover valid keys.'
      ),
    workKind: workKindSchema
      .optional()
      .describe(
        'Optional semantic work kind for Task/Subtask engineering intent (cleanup, refactor, documentation, testing, performance, security, infrastructure, migration, design, investigation). Type describes the structural item, work kind describes the engineering intent, labels describe context. Omit when uncertain; never invent new kinds.'
      ),
    milestoneId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional Project Phase ID (durable Milestone) belonging to the target project. Use milestones_list to discover valid IDs.'
      ),
    customFields: z
      .array(customFieldValueArgsSchema)
      .optional()
      .describe(
        'Configured custom-field values. Required/type-scoped fields are enforced by the Projects API.'
      ),
    priority: issuePrioritySchema
      .optional()
      .describe(
        'Priority level (none, low, medium, high, urgent; default: none).'
      ),
    assigneeUserId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('User ID assigned to this issue.'),
    parentIssue: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Parent issue ID or identifier if this is a sub-issue.'),
    estimate: z
      .number()
      .int()
      .min(0)
      .max(100)
      .optional()
      .describe('Effort estimate points (integer between 0 and 100).'),
    dueDate: timestampSchema.describe(
      'Due date as Unix timestamp seconds or ISO-8601 string.'
    ),
    labels: z
      .array(z.string().trim().min(1))
      .optional()
      .describe('Array of label names or IDs to attach to the issue.'),
  })
  .strict()

export const issueUpdateSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique issue ID (iss_...) or identifier (such as CONSOLE-12) to update.'
      ),
    title: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Updated title of the issue.'),
    summary: z
      .string()
      .trim()
      .min(1)
      .max(280)
      .nullable()
      .optional()
      .describe('Short plain-language summary, up to 280 characters.'),
    project: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Move issue to another project by project ID or key.'),
    description: z
      .string()
      .trim()
      .nullable()
      .optional()
      .describe(
        'Updated markdown description of the issue. Pass null to clear.'
      ),
    status: workflowStateKeySchema
      .optional()
      .describe(
        'Configured workflow-state key. Use workflow_states_list to discover valid keys.'
      ),
    typeKey: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Configured work item type key. Use work_item_types_list to discover valid keys.'
      ),
    workKind: workKindSchema
      .nullable()
      .optional()
      .describe(
        'Updated semantic work kind for Task/Subtask engineering intent. Pass null to clear. Omit when uncertain; never invent new kinds.'
      ),
    milestoneId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Project Phase ID (durable Milestone) belonging to the target project. Pass null to clear it.'
      ),
    customFields: z
      .array(customFieldValueArgsSchema)
      .optional()
      .describe(
        'Custom-field changes. Required fields and field applicability are validated against the resulting issue type.'
      ),
    priority: issuePrioritySchema
      .optional()
      .describe('Updated priority level (none, low, medium, high, urgent).'),
    assigneeUserId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Updated assignee user ID. Pass null to clear.'),
    parentIssue: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Updated parent issue ID or identifier. Pass null to clear.'),
    estimate: z
      .number()
      .int()
      .min(0)
      .max(100)
      .nullable()
      .optional()
      .describe(
        'Updated effort estimate points (0 to 100). Pass null to clear.'
      ),
    dueDate: nullableTimestampSchema.describe(
      'Updated due date as Unix timestamp seconds or ISO-8601 string. Pass null to clear.'
    ),
    labels: z
      .array(z.string().trim().min(1))
      .optional()
      .describe(
        'Updated list of label names or IDs to replace existing labels.'
      ),
  })
  .strict()

export const issueCommentSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique issue ID or identifier (such as CONSOLE-12) to comment on.'
      ),
    body: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Markdown text content of the comment.'),
    contentFormat: z
      .enum(['markdown', 'richdoc'])
      .optional()
      .describe(
        'Content format. Use "richdoc" with structured content for rich comments.'
      ),
    content: z
      .unknown()
      .optional()
      .describe(
        'RichDoc JSON in the constrained comment profile. Requires contentFormat "richdoc"; never combine with body.'
      ),
  })
  .strict()
  .refine(
    (value) => {
      if (value.content !== undefined)
        return value.contentFormat === 'richdoc' && value.body === undefined
      if (value.contentFormat === 'richdoc') return false
      return value.body !== undefined
    },
    { message: 'Provide a Markdown body or rich content, not both.' }
  )

export const issueCommentsSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe('The issue ID or identifier (such as CONSOLE-12).'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum comments to return (1 to 100).'),
  })
  .strict()

export const issueEventsSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique issue ID or identifier (such as CONSOLE-12) whose activity history to retrieve.'
      ),
  })
  .strict()

export const labelsListSchema = z.object({}).strict()

export const labelCreateSchema = z
  .object({
    name: z.string().trim().min(1).describe('Display name of the new label.'),
    color: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional hex color code for the label (e.g. #3b82f6).'),
    description: z
      .string()
      .trim()
      .optional()
      .describe('Optional description explaining what this label is used for.'),
  })
  .strict()

export const captureCreateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .describe('Short statement of the raw idea.'),
    body: z
      .string()
      .trim()
      .optional()
      .describe('Optional notes or context for the idea.'),
    projectKey: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional project key hint; this does not create an issue.'),
  })
  .strict()
export const capturesListSchema = z
  .object({
    status: z
      .enum(['inbox', 'promoted', 'discarded'])
      .optional()
      .describe('Optional capture lifecycle status; inbox is the default.'),
  })
  .strict()
export const capturePromoteSchema = z
  .object({
    id: z.string().trim().min(1).describe('Capture ID to promote.'),
    projectKey: z.string().trim().min(1).describe('Target project key or ID.'),
    typeKey: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional work item type key.'),
    status: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional target workflow status key.'),
  })
  .strict()

export const workItemTypesListSchema = z.object({}).strict()

export const workflowStatesListSchema = z.object({}).strict()

export const milestonesListSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('The unique project ID (prj_...) whose milestones to list.'),
    status: z
      .enum(['open', 'completed', 'canceled'])
      .optional()
      .describe(
        'Optional milestone status filter (open, completed, canceled).'
      ),
  })
  .strict()

export const phasesListSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Project ID scoping the phase list. Omit to list phases across the organization.'
      ),
    status: z
      .enum(['open', 'completed', 'canceled'])
      .optional()
      .describe('Optional phase status filter (open, completed, canceled).'),
  })
  .strict()

export const phaseGetSchema = z
  .object({
    phase: z
      .string()
      .trim()
      .min(1)
      .describe('Phase (milestone) ID whose details to retrieve.'),
  })
  .strict()

export const cyclesListSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Project ID scoping the cycle list. Omit to list cycles across the organization.'
      ),
    status: z
      .enum(['upcoming', 'active', 'completed'])
      .optional()
      .describe('Optional cycle status filter (upcoming, active, completed).'),
  })
  .strict()

export const cycleGetSchema = z
  .object({
    cycle: z
      .string()
      .trim()
      .min(1)
      .describe('Cycle ID whose details to retrieve.'),
  })
  .strict()

export const taskListsListSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID whose task lists to retrieve.'),
    includeArchived: z
      .boolean()
      .optional()
      .describe('Whether to include archived task lists (default: false).'),
  })
  .strict()

export const timeEntriesListSchema = z
  .object({
    userId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter time entries by user ID.'),
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter time entries by project ID.'),
    issueId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter time entries by issue ID.'),
    from: timestampSchema.describe(
      'Filter entries started at or after this Unix timestamp in seconds or ISO-8601 date string.'
    ),
    to: timestampSchema.describe(
      'Filter entries started at or before this Unix timestamp in seconds or ISO-8601 date string.'
    ),
    billable: z
      .boolean()
      .optional()
      .describe('Filter time entries by billable flag.'),
    approvalStatus: timeApprovalStatusSchema
      .optional()
      .describe(
        'Filter time entries by approval status (draft, submitted, approved, rejected).'
      ),
  })
  .strict()

export const timeSummaryQuerySchema = z
  .object({
    groupBy: timeSummaryGroupBySchema.describe(
      'Group time totals by project, user, issue, or day.'
    ),
    from: requiredTimestampSchema.describe(
      'Summarize entries started at or after this Unix timestamp in seconds or ISO-8601 date string.'
    ),
    to: requiredTimestampSchema.describe(
      'Summarize entries started at or before this Unix timestamp in seconds or ISO-8601 date string.'
    ),
    userId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Restrict the summary to one user ID.'),
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Restrict the summary to one project ID.'),
    issueId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Restrict the summary to one issue ID.'),
  })
  .strict()

export const reportWorkSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Restrict the work report to one project ID.'),
    from: requiredTimestampSchema.describe(
      'Report window start as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    to: requiredTimestampSchema.describe(
      'Report window end as Unix timestamp in seconds or ISO-8601 date string.'
    ),
  })
  .strict()

export const reportHealthSchema = z.object({}).strict()

export const reportTimeSchema = z
  .object({
    groupBy: timeReportGroupSchema.describe(
      'Group time rows by project, user, or issue.'
    ),
    from: requiredTimestampSchema.describe(
      'Report window start as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    to: requiredTimestampSchema.describe(
      'Report window end as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Restrict the time report to one project ID.'),
  })
  .strict()

export const reportBudgetVarianceSchema = z
  .object({
    from: requiredTimestampSchema.describe(
      'Report window start as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    to: requiredTimestampSchema.describe(
      'Report window end as Unix timestamp in seconds or ISO-8601 date string.'
    ),
  })
  .strict()

export const reportWorkloadSchema = z
  .object({
    from: requiredTimestampSchema.describe(
      'Report window start as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    to: requiredTimestampSchema.describe(
      'Report window end as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Restrict the workload report to one project ID.'),
  })
  .strict()

export const templatesListSchema = z.object({}).strict()

export const templateGetSchema = z
  .object({
    template: z
      .string()
      .trim()
      .min(1)
      .describe('Project template ID whose details to retrieve.'),
  })
  .strict()

export const customModulesListSchema = z.object({}).strict()

export const customRecordsListSchema = z
  .object({
    module: z
      .string()
      .trim()
      .min(1)
      .describe('Custom module ID whose records to list.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum number of records to return (1 to 100).'),
    startingAfter: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Return records after this record ID for pagination.'),
    endingBefore: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Return records before this record ID for pagination.'),
    status: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter records by status key.'),
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter records by project ID.'),
    q: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Free-text search query matching record title.'),
    fieldKey: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter records by a custom field key.'),
    fieldValue: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter records by a custom field value.'),
  })
  .strict()

export const customRecordGetSchema = z
  .object({
    module: z
      .string()
      .trim()
      .min(1)
      .describe('Custom module ID holding the record.'),
    record: z
      .string()
      .trim()
      .min(1)
      .describe('Custom record ID whose details to retrieve.'),
  })
  .strict()

export const activityListSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID whose activity feed to retrieve.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum number of activity items to return (1 to 100).'),
    cursor: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Pagination cursor for older activity.'),
  })
  .strict()

export const wikiPageGetSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID holding the wiki page.'),
    page: z
      .string()
      .trim()
      .min(1)
      .describe('Wiki page slug or ID whose details to retrieve.'),
  })
  .strict()

export const wikiPageCreateSchema = z
  .strictObject({
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID owning this Wiki page.'),
    title: z.string().trim().min(1).max(300).describe('Document title.'),
    body: z
      .string()
      .trim()
      .min(1)
      .max(100000)
      .optional()
      .describe('Document Markdown body. Provide body or content, not both.'),
    contentFormat: z
      .enum(['markdown', 'richdoc'])
      .optional()
      .describe('Set "richdoc" when content carries a RichDoc document.'),
    content: z
      .unknown()
      .optional()
      .describe(
        'RichDoc document JSON; the Markdown body is generated from it.'
      ),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(200)
      .optional()
      .describe('Unique document slug; generated from title when omitted.'),
    parentPageId: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .describe('Parent Wiki page ID.'),
    issueId: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .describe('Issue ID associated with this document.'),
    implementationRunId: z
      .string()
      .min(1)
      .nullable()
      .optional()
      .describe('Canonical Delivery run ID associated with this document.'),
    kind: wikiPageKindSchema
      .nullable()
      .optional()
      .describe('Canonical Wiki document kind.'),
    authorExecutionId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Execution that authored this revision; validated against tenant and run.'
      ),
  })
  .refine((value) => !!value.body !== (value.content !== undefined), {
    message: 'Provide a Markdown body or rich content, not both.',
  })
export const wikiPagesListSchema = z.strictObject({
  projectId: z
    .string()
    .trim()
    .min(1)
    .describe('Project ID or key owning the documentation.'),
  issueId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Filter by linked Issue ID.'),
  implementationRunId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Filter by linked Issue-scoped Run ID.'),
  startingAfter: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Last Wiki page ID from the previous result.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('Maximum metadata summaries; defaults to 25.'),
})
export const wikiPagesListOutputSchema = z.object({
  pages: wikiPageSummaryListSchema,
})
export const wikiPageUpdateSchema = z
  .strictObject({
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID owning this Wiki page.'),
    page: z.string().trim().min(1).describe('Wiki page ID or slug to update.'),
    title: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .optional()
      .describe('Replacement document title.'),
    body: z
      .string()
      .trim()
      .min(1)
      .max(100000)
      .optional()
      .describe(
        'Replacement Markdown body. Provide body or content, not both.'
      ),
    contentFormat: z
      .enum(['markdown', 'richdoc'])
      .optional()
      .describe('Set "richdoc" when content carries a RichDoc document.'),
    content: z
      .unknown()
      .optional()
      .describe(
        'RichDoc document JSON; the Markdown body is generated from it.'
      ),
    expectedRevisionId: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Current revision ID from wiki_page_get; the write is rejected when stale.'
      ),
    authorExecutionId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Execution that authored this revision; validated against tenant and run.'
      ),
  })
  .refine((body) => !!body.title || !!body.body || body.content !== undefined, {
    message: 'Provide document content.',
  })
  .refine((body) => !(body.body && body.content !== undefined), {
    message: 'Provide a Markdown body or rich content, not both.',
  })

export const timeEntryCreateSchema = z
  .object({
    userId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'User ID logging the time. Defaults to the configured default user.'
      ),
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID the time was spent on.'),
    issueId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Issue ID the time was spent on.'),
    milestoneId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Project Phase (durable Milestone) ID the time was spent on.'),
    taskListId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Task list ID the time was spent on.'),
    startedAt: requiredTimestampSchema.describe(
      'Entry start as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    endedAt: requiredTimestampSchema.describe(
      'Entry end as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    durationMinutes: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        'Explicit duration in minutes. Omit to derive it from the start and end.'
      ),
    billable: z.boolean().optional().describe('Whether the time is billable.'),
    note: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Markdown note describing the work.'),
  })
  .strict()

// ============================================================================
// Tool Output Schemas
// ============================================================================

export const workspaceGetOutputSchema = z.object({
  tenant: tenantSchema,
  projects: z.array(
    z.object({
      project: projectSchema,
      openIssueCount: z.number().int().nonnegative(),
    })
  ),
})

export const projectsListOutputSchema = z.object({
  projects: z.array(projectSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})

export const projectGetOutputSchema = z.object({
  project: projectSchema,
})

export const projectCreateOutputSchema = z.object({
  project: projectSchema,
})

export const projectUpdateOutputSchema = z.object({
  project: projectSchema,
})

export const issuesListOutputSchema = z.object({
  issues: z.array(issueSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})

export const issueGetOutputSchema = z.object({
  issue: issueSchema,
  comments: z.array(commentSchema).optional(),
})

export const issueBriefOutputSchema = z.object({
  brief: z.string(),
})

export const issueDependenciesListOutputSchema = z.object({
  dependencies: issueDependencyViewSchema,
})

export const issueDependencyCreateOutputSchema = z.object({
  dependency: issueDependencySchema,
})

export const issueDevelopmentLinkSchema = z
  .object({
    ref: z
      .string()
      .trim()
      .min(1)
      .describe('The issue ID or identifier that owns the development record.'),
    kind: z
      .enum(['branch', 'pull-request', 'commit', 'deploy'])
      .describe('The kind of development artifact.'),
    url: z
      .url()
      .describe(
        'The canonical URL of the branch, pull request, commit, or deployment.'
      ),
    label: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional human-readable display label.'),
    externalId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Stable provider identifier used for idempotent re-recording.'),
    state: z
      .enum(['open', 'merged', 'closed', 'succeeded', 'failed'])
      .optional()
      .describe('Current provider state of the artifact.'),
    implementationRunId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Implementation run that owns this artifact.'),
    repositoryId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Tenant-scoped repository containing the artifact.'),
    agentExecutionId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Agent execution that produced the artifact. Must belong to the same run and issue.'
      ),
  })
  .strict()
export const issueDevelopmentLinksSchema = z
  .object({
    ref: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The issue ID or identifier whose development records to list.'
      ),
  })
  .strict()
export const issueDevelopmentLinkOutputSchema = z.object({
  developmentLink: z.object({
    object: z.literal('development-link'),
    id: z.string(),
    tenantId: z.string(),
    workItemId: z.string(),
    kind: z.string(),
    url: z.string(),
    label: z.string().nullable(),
    externalId: z.string().nullable(),
    state: z.string().nullable(),
    agentExecutionId: z.string().nullable().optional(),
    createdAt: z.number(),
    updatedAt: z.number(),
  }),
})
export const issueDevelopmentLinksOutputSchema = z.object({
  developmentLinks: z.array(
    issueDevelopmentLinkOutputSchema.shape.developmentLink
  ),
})

export const issueCreateOutputSchema = z.object({
  issue: issueSchema,
})

export const issueUpdateOutputSchema = z.object({
  issue: issueSchema,
})

export const issueCommentOutputSchema = z.object({
  comment: commentSchema,
})

export const issueCommentsOutputSchema = z.object({
  comments: z.array(commentSchema),
})

export const issueEventsOutputSchema = z.object({
  events: z.array(issueEventSchema),
})

export const labelsListOutputSchema = z.object({
  labels: z.array(labelSchema),
})

export const labelCreateOutputSchema = z.object({
  label: labelSchema,
})
export const captureCreateOutputSchema = z.object({ capture: captureSchema })
export const capturesListOutputSchema = z.object({
  captures: z.array(captureSchema),
})
export const capturePromoteOutputSchema = z.object({ issue: issueSchema })

export const workItemTypesListOutputSchema = z.object({
  workItemTypes: z.array(workItemTypeSchema),
})

export const workflowStatesListOutputSchema = z.object({
  workflowStates: z.array(workflowStateSchema),
})

export const milestonesListOutputSchema = z.object({
  milestones: z.array(milestoneSchema),
})

export const phasesListOutputSchema = z.object({
  phases: z.array(milestoneDetailSchema),
})

export const phaseGetOutputSchema = z.object({
  phase: milestoneDetailSchema,
})

export const cyclesListOutputSchema = z.object({
  cycles: z.array(cycleSchema),
})

export const cycleGetOutputSchema = z.object({
  cycle: cycleSchema,
})

export const taskListsListOutputSchema = z.object({
  taskLists: z.array(taskListSchema),
})

export const timeEntriesListOutputSchema = z.object({
  timeEntries: z.array(timeEntrySchema),
})

export const timeSummaryOutputSchema = z.object({
  summary: timeSummarySchema,
})

export const reportWorkOutputSchema = z.object({
  report: workReportSchema,
})

export const reportHealthOutputSchema = z.object({
  report: healthReportSchema,
})

export const reportTimeOutputSchema = z.object({
  report: timeReportSchema,
})

export const reportBudgetVarianceOutputSchema = z.object({
  report: budgetVarianceReportSchema,
})

export const reportWorkloadOutputSchema = z.object({
  report: workloadReportSchema,
})

export const templatesListOutputSchema = z.object({
  templates: z.array(projectTemplateSchema),
})

export const templateGetOutputSchema = z.object({
  template: projectTemplateSchema,
})

export const customModulesListOutputSchema = z.object({
  modules: z.array(customModuleSchema),
})

export const customRecordsListOutputSchema = z.object({
  records: z.array(customRecordSchema),
})

export const customRecordGetOutputSchema = z.object({
  record: customRecordSchema,
})

export const activityListOutputSchema = z.object({
  items: z.array(activityItemSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})

export const wikiPageGetOutputSchema = z.object({
  page: wikiPageSchema,
})

export const timeEntryCreateOutputSchema = z.object({
  timeEntry: timeEntrySchema,
})

// ============================================================================
// Inferred TypeScript Types
// ============================================================================

export type WorkspaceGetArgs = z.infer<typeof workspaceGetSchema>
export type ProjectsListArgs = z.infer<typeof projectsListSchema>
export type ProjectGetArgs = z.infer<typeof projectGetSchema>
export type ProjectCreateArgs = z.infer<typeof projectCreateSchema>
export type ProjectUpdateArgs = z.infer<typeof projectUpdateSchema>
export type IssuesListArgs = z.infer<typeof issuesListSchema>
export type IssueGetArgs = z.infer<typeof issueGetSchema>
export type IssueDependenciesListArgs = z.infer<
  typeof issueDependenciesListSchema
>
export type IssueDependencyCreateArgs = z.infer<
  typeof issueDependencyCreateSchema
>
export type IssueCreateArgs = z.infer<typeof issueCreateSchema>
export type IssueUpdateArgs = z.infer<typeof issueUpdateSchema>
export type IssueDevelopmentLinkArgs = z.infer<
  typeof issueDevelopmentLinkSchema
>
export type IssueDevelopmentLinksArgs = z.infer<
  typeof issueDevelopmentLinksSchema
>
export type IssueCommentArgs = z.infer<typeof issueCommentSchema>
export type IssueCommentsArgs = z.infer<typeof issueCommentsSchema>
export type IssueEventsArgs = z.infer<typeof issueEventsSchema>
export type LabelsListArgs = z.infer<typeof labelsListSchema>
export type LabelCreateArgs = z.infer<typeof labelCreateSchema>
export type WorkItemTypesListArgs = z.infer<typeof workItemTypesListSchema>
export type WorkflowStatesListArgs = z.infer<typeof workflowStatesListSchema>
export type MilestonesListArgs = z.infer<typeof milestonesListSchema>
export type PhasesListArgs = z.infer<typeof phasesListSchema>
export type PhaseGetArgs = z.infer<typeof phaseGetSchema>
export type CyclesListArgs = z.infer<typeof cyclesListSchema>
export type CycleGetArgs = z.infer<typeof cycleGetSchema>
export type TaskListsListArgs = z.infer<typeof taskListsListSchema>
export type TimeEntriesListArgs = z.infer<typeof timeEntriesListSchema>
export type TimeSummaryQueryArgs = z.infer<typeof timeSummaryQuerySchema>
export type ReportWorkArgs = z.infer<typeof reportWorkSchema>
export type ReportHealthArgs = z.infer<typeof reportHealthSchema>
export type ReportTimeArgs = z.infer<typeof reportTimeSchema>
export type ReportBudgetVarianceArgs = z.infer<
  typeof reportBudgetVarianceSchema
>
export type ReportWorkloadArgs = z.infer<typeof reportWorkloadSchema>
export type TemplatesListArgs = z.infer<typeof templatesListSchema>
export type TemplateGetArgs = z.infer<typeof templateGetSchema>
export type CustomModulesListArgs = z.infer<typeof customModulesListSchema>
export type CustomRecordsListArgs = z.infer<typeof customRecordsListSchema>
export type CustomRecordGetArgs = z.infer<typeof customRecordGetSchema>
export type ActivityListArgs = z.infer<typeof activityListSchema>
export type WikiPageGetArgs = z.infer<typeof wikiPageGetSchema>
export type TimeEntryCreateArgs = z.infer<typeof timeEntryCreateSchema>

const deliveryRunRef = (description: string) =>
  z.string().trim().min(1).describe(description)

const deliveryRunStatuses = z.enum([
  'proposed',
  'planning',
  'ready',
  'implementing',
  'verifying',
  'blocked',
  'completed',
  'canceled',
  'failed',
])
const deliveryRunStrategies = z.enum(['direct', 'delegated', 'mixed'])
const deliveryExecutionPatterns = z.enum([
  'direct',
  'orchestrated',
  'parallel',
  'continued',
  'mixed',
])
const deliveryRunOutcomes = z.enum([
  'completed',
  'partial',
  'blocked',
  'failed',
  'canceled',
])
const deliveryStepStatuses = z.enum([
  'planned',
  'ready',
  'running',
  'blocked',
  'completed',
  'canceled',
])
const deliveryBriefStatuses = z.enum([
  'draft',
  'ready',
  'dispatched',
  'running',
  'completed',
  'failed',
  'superseded',
])
const deliveryDecisionStatuses = z.enum([
  'proposed',
  'accepted',
  'rejected',
  'superseded',
])
const deliveryExecutionRoles = z.enum([
  'orchestrator',
  'planner',
  'implementer',
  'reviewer',
  'researcher',
  'verifier',
])
const deliveryExecutionStatuses = z.enum([
  'queued',
  'running',
  'completed',
  'failed',
  'canceled',
  'quota-exhausted',
  'killed',
])
const deliveryReportOutcomes = z.enum(['completed', 'partial', 'failed'])
const deliveryCheckKinds = z.enum([
  'typecheck',
  'lint',
  'unit-test',
  'integration-test',
  'build',
  'migration',
  'runtime',
  'ui',
  'security',
  'manual-review',
])
const deliveryCheckLevels = z.enum(['worker', 'orchestrator', 'product'])
const deliveryCheckStatuses = z.enum(['pending', 'passed', 'failed', 'skipped'])
const deliveryCriterionStatuses = z.enum([
  'pending',
  'passed',
  'failed',
  'waived',
])

const deliveryAgentExecutionField = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe('Agent execution attributed with this mutation.')

const deliveryTargetsField = z
  .array(z.string().trim().min(1).max(500))
  .max(50)
  .optional()
  .describe('Repository paths or packages this run touches.')

const deliveryPathsField = (description: string) =>
  z
    .array(z.string().trim().min(1).max(500))
    .max(100)
    .optional()
    .describe(description)

const deliveryStepIdField = (description: string) =>
  z.string().trim().min(1).nullable().optional().describe(description)

const deliveryTitleField = (description: string) =>
  z.string().trim().min(1).max(300).optional().describe(description)

const deliveryPositionField = (description: string) =>
  z.number().int().min(0).optional().describe(description)

const deliveryStatusField = <T extends z.ZodTypeAny>(
  schema: T,
  description: string
) => schema.optional().describe(description)

export const repositoriesListSchema = z.object({}).strict()
export const repositoriesCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe('Repository display name.'),
    url: z.url().max(2000).optional().describe('Canonical repository URL.'),
    providerKey: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .describe('Version-control provider key.'),
    defaultBranch: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Default branch name.'),
  })
  .strict()
export const repositoriesGetSchema = z
  .object({
    repository: deliveryRunRef('The repository ID.'),
  })
  .strict()
export const repositoriesUpdateSchema = z
  .object({
    repository: deliveryRunRef('The repository ID.'),
    name: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('New repository display name.'),
    url: z
      .url()
      .max(2000)
      .nullable()
      .optional()
      .describe('New canonical repository URL, or null to clear it.'),
    providerKey: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('New provider key, or null to clear it.'),
    defaultBranch: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New default branch, or null to clear it.'),
  })
  .strict()

export const implementationRunsListSchema = z
  .object({
    ref: deliveryRunRef('The issue ID or identifier that owns the runs.'),
  })
  .strict()
export const implementationRunsCreateSchema = z
  .object({
    ref: deliveryRunRef('The issue ID or identifier that owns the run.'),
    title: z.string().trim().min(1).max(300).describe('Run title.'),
    strategy: deliveryStatusField(
      deliveryRunStrategies,
      'Execution strategy for the run.'
    ),
    baseBranch: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Branch the work starts from.'),
    workingBranch: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Branch the work lands on.'),
    targets: deliveryTargetsField,
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe(
        'Idempotent import key. Repeating a create with the same key returns the existing run.'
      ),
    createdByUserId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('User requesting the run.'),
    harnessSessionId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Harness session attached to this run.'),
    executionPattern: deliveryExecutionPatterns.describe(
      'Required execution topology: direct, orchestrated, parallel, continued, or mixed.'
    ),
    baseRevision: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('Source revision from which the run starts.'),
    outcome: deliveryRunOutcomes
      .nullable()
      .optional()
      .describe('Run outcome when already known.'),
    completionSummary: z
      .string()
      .max(5000)
      .nullable()
      .optional()
      .describe('Short completion summary, or null to clear it.'),
  })
  .strict()
export const implementationRunsGetSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
  })
  .strict()
export const implementationRunsUpdateSchema = z
  .object({
    declaredWait: z
      .object({
        reason: z.string().trim().min(1).max(300),
        expectedUntil: z.number().int().positive(),
      })
      .nullable()
      .optional()
      .describe(
        'Bounded silent wait such as CI or human review; ends within four hours. Null clears it.'
      ),
    run: deliveryRunRef('The implementation run ID.'),
    title: deliveryTitleField('New run title.'),
    status: deliveryStatusField(
      deliveryRunStatuses,
      'New run status. Completed runs are immutable; use implementation_runs_complete to finish a run.'
    ),
    strategy: deliveryStatusField(
      deliveryRunStrategies,
      'New execution strategy.'
    ),
    baseBranch: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New base branch, or null to clear it.'),
    workingBranch: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New working branch, or null to clear it.'),
    targets: deliveryTargetsField,
    startedAt: timestampSchema.describe('Run start time.'),
    completedAt: timestampSchema.describe('Run completion time.'),
    planPageId: deliveryRunRef('Pinned Issue implementation plan page ID.')
      .nullable()
      .optional()
      .describe('Pinned Issue implementation plan page ID.'),
    planRevisionId: deliveryRunRef('Plan revision to adopt for this Run.')
      .nullable()
      .optional()
      .describe('Plan revision to adopt for this Run.'),
    expectedCurrentRevisionId: deliveryRunRef(
      'Current revision required for optimistic adoption.'
    )
      .nullable()
      .optional()
      .describe('Current revision required for optimistic adoption.'),
    planAdoptionReason: z
      .string()
      .trim()
      .max(1000)
      .nullable()
      .optional()
      .describe('Why this Run is adopting the new plan revision.'),
    stepId: deliveryStepIdField(
      'Step that will follow the newly adopted revision.'
    ),
    harnessSessionId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New harness session, or null to detach.'),
    executionPattern: deliveryExecutionPatterns
      .nullable()
      .optional()
      .describe('New observed execution shape.'),
    baseRevision: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('New source revision, or null to clear it.'),
    outcome: deliveryRunOutcomes
      .nullable()
      .optional()
      .describe('Run outcome, or null to clear it.'),
    completionSummary: z
      .string()
      .max(5000)
      .nullable()
      .optional()
      .describe('Completion summary, or null to clear it.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
  .refine(
    (body) =>
      body.planRevisionId === undefined ||
      body.expectedCurrentRevisionId !== undefined,
    {
      message:
        'expectedCurrentRevisionId is required when adopting a plan revision.',
    }
  )
export const implementationRunsCompleteSchema = z
  .object({
    run: deliveryRunRef(
      'The implementation run ID. The run terminates on implementation lifecycle truth: only active executions and invalid transitions reject completion.'
    ),
    outcome: deliveryRunOutcomes.describe(
      'Required for tracking-v2 Runs: what actually happened (completed, partial, failed, blocked, canceled), distinct from tracking completeness.'
    ),
    completionSummary: z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .describe(
        'Required for tracking-v2 Runs: short truthful summary of the implementation outcome.'
      ),
  })
  .strict()
export const implementationContextSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
  })
  .strict()
export const developmentContextCompactSchema = implementationContextSchema
export const implementationTasksSyncSchema = z
  .object({
    run: deliveryRunRef('The implementation run receiving this task snapshot.'),
    source: z
      .object({
        harnessKey: z.string().trim().min(1).max(100),
        sessionId: z.string().trim().min(1).max(200),
        listId: z.string().trim().max(300).nullable().optional(),
      })
      .strict()
      .describe('Harness-native task list identity and session.'),
    tasks: z
      .array(
        z
          .object({
            externalTaskId: z.string().trim().min(1).max(300),
            title: z.string().trim().min(1).max(300),
            status: z.enum([
              'pending',
              'in-progress',
              'blocked',
              'completed',
              'canceled',
              'skipped',
            ]),
            parentExternalTaskId: z
              .string()
              .trim()
              .min(1)
              .max(300)
              .nullable()
              .optional(),
            position: z.number().int().min(0).optional(),
            metadata: z.record(z.string(), z.unknown()).nullable().optional(),
          })
          .strict()
      )
      .max(200)
      .describe('Complete or partial native task snapshot, up to 200 rows.'),
    revision: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .describe('Monotonic source revision when the harness exposes one.'),
    authoritative: z
      .boolean()
      .optional()
      .describe(
        'Whether this snapshot completely replaces the linked native list.'
      ),
  })
  .strict()
export const implementationTasksListSchema = z
  .object({
    issue: deliveryRunRef(
      'The issue ID or identifier that owns durable tasks.'
    ).optional(),
    run: deliveryRunRef(
      'The run whose task attempts should be included.'
    ).optional(),
  })
  .strict()
  .refine(
    (input) =>
      Number(input.issue !== undefined) + Number(input.run !== undefined) === 1,
    {
      message: 'Provide exactly one of issue or run.',
    }
  )
export const implementationTasksCreateSchema = z
  .object({
    issue: deliveryRunRef(
      'The issue ID or identifier that owns this durable task.'
    ),
    key: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Stable issue-local task key.'),
    title: z.string().trim().min(1).max(300).describe('Task title.'),
    description: z.string().max(10000).optional().describe('Task details.'),
    planPageId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Owning implementation plan page.'),
    phaseKey: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Implementation phase key.'),
    parentTaskId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Parent task for nested work.'),
    status: z
      .enum([
        'pending',
        'in-progress',
        'blocked',
        'completed',
        'canceled',
        'skipped',
      ])
      .optional()
      .describe('Current durable task status.'),
    position: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('Position among tasks on the issue.'),
    priority: z
      .string()
      .trim()
      .min(1)
      .max(50)
      .optional()
      .describe('Task priority label.'),
    origin: z
      .enum(['projects', 'harness', 'agent', 'imported'])
      .optional()
      .describe('System that originated this task.'),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('Stable source identity for idempotent import.'),
    runId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Run whose attempt should be started.'),
  })
  .strict()
export const developmentPolicyGetSchema = z
  .object({ project: z.string().trim().min(1).describe('Project ID or key.') })
  .strict()
export const developmentPolicyAdoptV2Schema = developmentPolicyGetSchema
export const developmentPolicyUpdateSchema = z
  .object({
    project: z.string().trim().min(1).describe('Project ID or key.'),
    trackingMode: z
      .enum(['light', 'standard', 'strict'])
      .optional()
      .describe('Overall tracking level.'),
    planPolicy: z
      .enum(['off', 'on-demand', 'required'])
      .optional()
      .describe('Whether implementation plans are off, optional, or required.'),
    nativeTaskSync: z
      .boolean()
      .optional()
      .describe('Whether harness-native task synchronization is enabled.'),
    briefPolicy: z
      .enum(['off', 'delegated-only', 'required'])
      .optional()
      .describe('When implementation briefs are required.'),
    reportPolicy: z
      .enum(['none', 'delegated-only', 'all-executions'])
      .optional()
      .describe('Which executions must submit reports.'),
    verificationPolicy: z
      .enum(['off', 'recommended', 'required'])
      .optional()
      .describe('Verification evidence requirement.'),
    docsImpactPolicy: z
      .enum(['off', 'ask-on-change', 'required'])
      .optional()
      .describe('How documentation impact is handled.'),
    childResultVisibility: z
      .enum(['status-only', 'summary', 'full-report'])
      .optional()
      .describe('How parent executions can see child results.'),
    repositoryBootstrapPolicy: z
      .enum(['manual', 'link-if-known', 'auto-create-on-first-use'])
      .optional()
      .describe('How repositories are linked or created for development.'),
    transcriptCapture: z
      .enum(['off', 'metadata-only', 'redacted'])
      .optional()
      .describe(
        'Human archive policy. Keep off unless the user explicitly enables capture.'
      ),
    traceCapture: z
      .enum(['off', 'lifecycle', 'tool-metadata'])
      .optional()
      .describe(
        'Human observability archive policy. Tool payload bodies are not captured.'
      ),
    captureMainAgent: z
      .boolean()
      .optional()
      .describe('Whether transcript/trace capture includes the main session.'),
    captureSubagents: z
      .boolean()
      .optional()
      .describe(
        'Whether transcript/trace capture includes sub-agent sessions.'
      ),
    transcriptRetentionDays: z
      .number()
      .int()
      .min(1)
      .max(3650)
      .nullable()
      .optional()
      .describe(
        'Days to retain transcript bytes; null means no automatic expiry.'
      ),
    traceRetentionDays: z
      .number()
      .int()
      .min(1)
      .max(3650)
      .nullable()
      .optional()
      .describe('Days to retain trace bytes; null means no automatic expiry.'),
    workItemRoles: workItemRolesSchema
      .optional()
      .describe(
        'Map semantic roles (bug, task, feature, epic, subtask) to configured WorkItemType keys.'
      ),
  })
  .strict()
export const harnessSessionsCreateSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe(
        'Project ID or key. Prefer development_work_prepare.intent.projectId (prj_...) or project_get.id; required for live presence.'
      ),
    repositoryId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Repository this session works in, when known.'),
    userId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe(
        'Authenticated user. Taken from trusted MCP identity/config only; never inferred.'
      ),
    harnessKey: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Harness key, such as opencode.'),
    harnessVersion: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Harness version.'),
    clientName: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Self-reported MCP client name.'),
    clientVersion: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Self-reported MCP client version.'),
    externalSessionId: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe(
        'Harness-native session ID for resume. Null when the harness exposes none.'
      ),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe(
        'Stable adapter identity for idempotent resume. Repeating a create with the same key returns the existing session.'
      ),
    parentSessionId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Parent harness session for child/sub-agent sessions.'),
    metadata: z
      .record(z.string(), z.unknown())
      .nullable()
      .optional()
      .describe('Opaque session metadata.'),
    startedAt: timestampSchema.describe('Session start time.'),
  })
  .strict()
export const developmentSessionStartSchema = harnessSessionsCreateSchema.extend(
  {
    workIntent: workIntentSchema
      .optional()
      .describe(
        'Compact work classification returned by development_work_prepare.'
      ),
    trackingWarnings: z
      .array(trackingWarningSchema)
      .max(50)
      .optional()
      .describe(
        'Non-blocking Projects tracking warnings from work preparation.'
      ),
  }
)
export const harnessSessionsGetSchema = z
  .object({
    session: deliveryRunRef('The harness session ID.'),
  })
  .strict()
export const harnessSessionsCompleteSchema = z
  .object({
    session: deliveryRunRef('The harness session ID to complete.'),
  })
  .strict()
export const implementationHandoffSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
  })
  .strict()
export const implementationPlansGetSchema = z
  .object({
    issue: deliveryRunRef('The issue ID or identifier that owns the plan.'),
    includeBody: z
      .boolean()
      .optional()
      .describe('Whether to return the full plan body.'),
  })
  .strict()
export const implementationPlansUpsertSchema = z
  .object({
    issue: deliveryRunRef('The issue ID or identifier that owns the plan.'),
    title: z.string().trim().min(1).max(300).optional().describe('Plan title.'),
    summary: z
      .string()
      .max(5000)
      .nullable()
      .optional()
      .describe('Compact plan summary.'),
    bodyMarkdown: z
      .string()
      .max(100000)
      .optional()
      .describe(
        'Full implementation plan body in Markdown. Provide bodyMarkdown or content, not both.'
      ),
    contentFormat: z
      .enum(['markdown', 'richdoc'])
      .optional()
      .describe('Set "richdoc" when content carries a RichDoc document.'),
    content: z
      .unknown()
      .optional()
      .describe(
        'RichDoc document JSON; the Markdown body is generated from it.'
      ),
    expectedRevisionId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Current revision ID from implementation_plan_get; guards revisions against stale writes. Omit when creating the first revision.'
      ),
    status: z
      .enum(['draft', 'active', 'superseded', 'completed'])
      .optional()
      .describe('Lifecycle state for this plan revision.'),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('Stable source identity for an imported plan.'),
    createdByUserId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('User to attribute as the plan author.'),
    createdByExecutionId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Execution to attribute as the plan author.'),
    runId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Run to pin to this plan revision.'),
  })
  .strict()
  .refine((value) => !!value.bodyMarkdown !== (value.content !== undefined), {
    message: 'Provide bodyMarkdown or rich content, not both.',
  })
export const implementationPlansHistorySchema = z
  .object({
    issue: deliveryRunRef('The issue ID or identifier that owns the plan.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum number of revisions to return.'),
  })
  .strict()

export const implementationStepsListSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
  })
  .strict()
export const implementationStepsCreateSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
    key: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe('Kebab-case step key, unique within the run.'),
    title: z.string().trim().min(1).max(300).describe('Step title.'),
    descriptionMarkdown: z
      .string()
      .max(50000)
      .optional()
      .describe('Step details in Markdown.'),
    status: deliveryStatusField(deliveryStepStatuses, 'Initial step status.'),
    kind: stepKindSchema
      .nullable()
      .optional()
      .describe(
        'Implementation Step grouping kind: `phase` groups run-local stages and `milestone` marks a run-local gate. Neither value represents a Project Phase. Omit for a regular step.'
      ),
    goalMarkdown: z
      .string()
      .max(50000)
      .nullable()
      .optional()
      .describe('Implementation Step goal in Markdown.'),
    completionCriteria: z
      .array(z.string().trim().min(1).max(500))
      .max(100)
      .nullable()
      .optional()
      .describe('Checklist the phase must satisfy.'),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('Stable adapter identity for idempotent step creation.'),
    position: deliveryPositionField('Zero-based plan position.'),
    startedAt: timestampSchema.describe('Step start time.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const implementationStepsGetSchema = z
  .object({
    step: deliveryRunRef('The implementation step ID.'),
  })
  .strict()
export const implementationStepsUpdateSchema = z
  .object({
    step: deliveryRunRef('The implementation step ID.'),
    title: deliveryTitleField('New step title.'),
    descriptionMarkdown: z
      .string()
      .max(50000)
      .nullable()
      .optional()
      .describe('New step details, or null to clear them.'),
    status: deliveryStatusField(deliveryStepStatuses, 'New step status.'),
    kind: stepKindSchema
      .nullable()
      .optional()
      .describe('New phase semantics, or null for a regular step.'),
    goalMarkdown: z
      .string()
      .max(50000)
      .nullable()
      .optional()
      .describe('New phase goal, or null to clear it.'),
    completionCriteria: z
      .array(z.string().trim().min(1).max(500))
      .max(100)
      .nullable()
      .optional()
      .describe('New completion checklist, or null to clear it.'),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('New adapter identity for the step.'),
    position: deliveryPositionField('New zero-based plan position.'),
    startedAt: timestampSchema.describe('Step start time.'),
    finishedAt: timestampSchema.describe('Step finish time.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const implementationStepsDeleteSchema = z
  .object({
    step: deliveryRunRef('The implementation step ID.'),
  })
  .strict()

export const implementationBriefsListSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
  })
  .strict()
export const implementationBriefsCreateSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
    key: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe('Kebab-case brief key, unique within the run.'),
    title: z.string().trim().min(1).max(300).describe('Brief title.'),
    goal: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .nullable()
      .optional()
      .describe('Outcome and verifiable stop condition.'),
    predecessorBriefId: deliveryRunRef(
      'Predecessor Brief ID for continuation, follow-up or replacement work.'
    )
      .optional()
      .describe(
        'Predecessor Brief ID for continuation, follow-up or replacement work; omit for initial delegation.'
      ),
    lineageKind: z
      .enum(['continuation', 'follow-up', 'replacement'])
      .optional()
      .describe('Why this new bounded Brief follows an earlier Brief.'),
    continuationReason: z
      .string()
      .trim()
      .max(1000)
      .nullable()
      .optional()
      .describe('Why the prior Brief was continued, followed up or replaced.'),
    bodyMarkdown: z
      .string()
      .trim()
      .min(1)
      .max(100000)
      .describe('Dispatchable brief body in Markdown.'),
    stepId: deliveryStepIdField('Step this brief implements.'),
    status: deliveryStatusField(deliveryBriefStatuses, 'Initial brief status.'),
    scopePaths: deliveryPathsField('Paths the implementer may read and edit.'),
    forbiddenPaths: deliveryPathsField('Paths the implementer must not touch.'),
    recommendedCapability: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Suggested harness capability for dispatch.'),
    position: deliveryPositionField('Zero-based dispatch position.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const implementationBriefsGetSchema = z
  .object({
    brief: deliveryRunRef('The implementation brief ID.'),
  })
  .strict()
export const implementationBriefsUpdateSchema = z
  .object({
    brief: deliveryRunRef('The implementation brief ID.'),
    title: deliveryTitleField('New brief title.'),
    goal: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .nullable()
      .optional()
      .describe('New outcome and verifiable stop condition, or null to clear.'),
    bodyMarkdown: z
      .string()
      .trim()
      .min(1)
      .max(100000)
      .optional()
      .describe('New dispatchable brief body.'),
    stepId: deliveryStepIdField('New implementing step, or null to detach.'),
    status: deliveryStatusField(deliveryBriefStatuses, 'New brief status.'),
    scopePaths: deliveryPathsField('Paths the implementer may read and edit.'),
    forbiddenPaths: deliveryPathsField('Paths the implementer must not touch.'),
    recommendedCapability: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New recommended capability, or null to clear it.'),
    position: deliveryPositionField('New zero-based dispatch position.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const implementationBriefsDeleteSchema = z
  .object({
    brief: deliveryRunRef('The implementation brief ID.'),
  })
  .strict()
export const implementationBriefContextSchema = z
  .object({
    brief: deliveryRunRef(
      'The implementation brief ID. Returns the bounded dispatch markdown plus scope, dependencies, criteria, and checks.'
    ),
  })
  .strict()

export const implementationDecisionsListSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
  })
  .strict()
export const implementationDecisionsCreateSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
    title: z.string().trim().min(1).max(300).describe('Decision title.'),
    kind: z
      .enum(['decision', 'deviation', 'constraint', 'assumption'])
      .optional()
      .describe(
        'Whether this records a decision, plan deviation, constraint, or assumption.'
      ),
    decisionMarkdown: z
      .string()
      .trim()
      .min(1)
      .max(50000)
      .describe('The decision in Markdown.'),
    rationaleMarkdown: z
      .string()
      .max(50000)
      .optional()
      .describe('Why this decision was made.'),
    stepId: deliveryStepIdField('Step this decision belongs to.'),
    status: deliveryStatusField(
      deliveryDecisionStatuses,
      'Initial decision status.'
    ),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const implementationDecisionsGetSchema = z
  .object({
    decision: deliveryRunRef('The implementation decision ID.'),
  })
  .strict()
export const implementationDecisionsUpdateSchema = z
  .object({
    decision: deliveryRunRef('The implementation decision ID.'),
    title: deliveryTitleField('New decision title.'),
    decisionMarkdown: z
      .string()
      .trim()
      .min(1)
      .max(50000)
      .optional()
      .describe('New decision text.'),
    rationaleMarkdown: z
      .string()
      .max(50000)
      .nullable()
      .optional()
      .describe('New rationale, or null to clear it.'),
    stepId: deliveryStepIdField('New owning step, or null to detach.'),
    status: deliveryStatusField(
      deliveryDecisionStatuses,
      'Superseding a decision requires supersededById pointing at a decision in the same run.'
    ),
    supersededById: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Decision that supersedes this one.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()

const deliveryReasoningEffort = canonicalReasoningEffortSchema
  .nullable()
  .optional()
  .describe(
    'Normalized reasoning effort selected for this exact model execution. Keep it separate from the model and harness.'
  )

const deliveryHarnessField = (description: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(AI_HARNESS_KEY_MAX)
    .nullable()
    .optional()
    .describe(description)

const executionRuntimeSchema = runtimeSelectionInputSchema
  .nullable()
  .optional()
  .describe(
    'Canonical runtime selection. Supplied runtime fields take precedence over legacy top-level fields; the effective snapshot can be refined while queued or running.'
  )

const deliveryReportKinds = z.enum([
  'orchestration',
  'implementation',
  'review',
  'research',
  'verification',
  'investigation',
  'handoff',
  'general',
  'migration',
  'performance',
  'security-review',
])
const deliveryReportStatuses = z.enum(['partial', 'final', 'superseded'])
const deliveryReportLifecycleStatuses = z.enum(['partial', 'final'])

const deliveryOptionalText = (description: string, max: number) =>
  z.string().trim().min(1).max(max).optional().describe(description)

export const agentExecutionCreateSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
    role: deliveryExecutionRoles.describe('Agent role for this execution.'),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .optional()
      .describe(
        'Idempotency reference for this execution. Repeating a create with the same sourceRef returns the existing execution.'
      ),
    stepId: deliveryStepIdField('Step this execution works on.'),
    briefId: deliveryStepIdField('Brief this execution implements.'),
    parentExecutionId: deliveryStepIdField('Parent execution, if delegated.'),
    harnessSessionId: deliveryStepIdField(
      'Harness session this execution runs in. Resume one with harness_sessions_create_or_resume.'
    ),
    harnessKey: deliveryHarnessField(
      'Harness key, such as codex-cli. Report the harness that actually ran; never infer it from the model.'
    ),
    harnessVersion: deliveryHarnessField('Harness version.'),
    controllerHarnessKey: deliveryHarnessField(
      'Control surface driving the execution harness, such as t3-code.'
    ),
    routeKey: deliveryHarnessField('Catalog route key, such as openrouter.'),
    rawProfile: deliveryHarnessField('Harness profile string, such as muse.'),
    modelKey: z
      .string()
      .trim()
      .min(1)
      .max(AI_MODEL_KEY_MAX)
      .nullable()
      .optional()
      .describe(
        'Exact Projects catalog model key, including its variant (for example gpt-6-luna). Do not substitute a broader family key when the selected variant is known.'
      ),
    rawModelIdentifier: z
      .string()
      .min(1)
      .max(AI_RAW_MODEL_IDENTIFIER_MAX)
      .nullable()
      .optional()
      .describe(
        'Exact model identifier reported by the harness, including family, subclass/variant, and version where available (for example GPT-6.1 Sol). Preserve this even when modelKey is set if it carries additional detail; do not reduce it to a family such as GPT-6.'
      ),
    reasoningEffort: deliveryReasoningEffort,
    rawReasoningEffort: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe(
        'Exact reasoning setting reported by the harness, preserved independently from the normalized value.'
      ),
    runtime: executionRuntimeSchema,
    usage: agentExecutionUsageInputSchema
      .nullable()
      .optional()
      .describe(
        'Reported cumulative execution usage. Omitted metrics preserve prior values; calculated costs are owned by Projects.'
      ),
    startedAt: timestampSchema.describe('Execution start time.'),
  })
  .strict()
export const agentExecutionDelegateSchema = z
  .object({
    parentExecutionId: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The calling execution, which becomes the parent. Must equal the authenticated caller; the child inherits the parent run.'
      ),
    role: deliveryExecutionRoles.describe(
      'Agent role for the child execution.'
    ),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .optional()
      .describe(
        'Idempotency reference for this delegation. Repeating a delegate with the same sourceRef returns the existing execution.'
      ),
    stepId: deliveryStepIdField('Step the child execution works on.'),
    briefId: deliveryStepIdField('Brief the child execution implements.'),
    harnessSessionId: deliveryStepIdField(
      'Harness session the child execution runs in.'
    ),
    harnessKey: deliveryHarnessField('Harness key, such as codex-cli.'),
    harnessVersion: deliveryHarnessField('Harness version.'),
  })
  .strict()
export const agentExecutionUpdateSchema = z
  .object({
    execution: deliveryRunRef('The agent execution ID.'),
    status: deliveryStatusField(
      deliveryExecutionStatuses,
      'New execution status.'
    ),
    harnessSessionId: deliveryStepIdField(
      'New harness session, or null to detach.'
    ),
    harnessVersion: deliveryHarnessField('New harness version.'),
    controllerHarnessKey: deliveryHarnessField(
      'New control surface, or null to clear it.'
    ),
    routeKey: deliveryHarnessField(
      'New catalog route key, or null to clear it.'
    ),
    rawProfile: deliveryHarnessField(
      'New harness profile string, or null to clear it.'
    ),
    rawModelIdentifier: z
      .string()
      .min(1)
      .max(AI_RAW_MODEL_IDENTIFIER_MAX)
      .nullable()
      .optional()
      .describe('New raw model identifier, or null to clear it.'),
    rawReasoningEffort: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('New raw reasoning setting, or null to clear it.'),
    runtime: executionRuntimeSchema,
    usage: agentExecutionUsageInputSchema
      .nullable()
      .optional()
      .describe(
        'Partial patch of reported cumulative usage. Omitted metrics preserve prior values.'
      ),
    startedAt: timestampSchema.describe('Execution start time.'),
    finishedAt: timestampSchema.describe('Execution finish time.'),
    exitCode: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe('Process exit code, or null to clear it.'),
    terminationReason: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .nullable()
      .optional()
      .describe('Why the execution stopped, or null to clear it.'),
    expectedUpdatedAt: z
      .number()
      .int()
      .nonnegative()
      .nullable()
      .optional()
      .describe(
        'Optimistic-concurrency guard: the update fails with 409 when the execution changed since this timestamp.'
      ),
  })
  .strict()

const catalogQueryField = (description: string) =>
  z.string().trim().min(1).max(200).optional().describe(description)

const catalogEntrySchema = z.union([aiModelSchema, aiHarnessSchema])

export const aiCatalogModelsListSchema = z
  .object({
    startingAfter: catalogQueryField('Continue after this catalogue entry ID.'),
    provider: catalogQueryField('Filter by model provider key.'),
    family: catalogQueryField('Filter by model family.'),
    lifecycle: catalogQueryField('Filter by lifecycle state.'),
    reasoning: z
      .enum(['true', 'false'])
      .optional()
      .describe('Only models with (or without) reasoning controls.'),
    q: catalogQueryField('Free-text search over key, name, and family.'),
    limit: z.number().int().min(1).max(200).optional().describe('Max entries.'),
  })
  .strict()

export const aiCatalogModelGetSchema = z
  .object({
    model: z
      .string()
      .trim()
      .min(1)
      .max(AI_MODEL_KEY_MAX)
      .describe('Catalog model key.'),
  })
  .strict()

export const aiCatalogHarnessesListSchema = z
  .object({
    startingAfter: catalogQueryField('Continue after this catalogue entry ID.'),
    organization: catalogQueryField('Filter by steward organization key.'),
    kind: catalogQueryField('Filter by harness kind.'),
    capability: catalogQueryField('Only harnesses with this capability.'),
    q: catalogQueryField('Free-text search over key and name.'),
    limit: z.number().int().min(1).max(200).optional().describe('Max entries.'),
  })
  .strict()

export const aiCatalogHarnessGetSchema = z
  .object({
    harness: z
      .string()
      .trim()
      .min(1)
      .max(AI_HARNESS_KEY_MAX)
      .describe('Catalog harness key.'),
  })
  .strict()

export const aiCatalogRuntimeOptionsGetSchema = z
  .object({
    harness: z
      .string()
      .trim()
      .min(1)
      .max(AI_HARNESS_KEY_MAX)
      .describe('Harness key.'),
    model: z
      .string()
      .trim()
      .min(1)
      .max(AI_MODEL_KEY_MAX)
      .describe('Canonical model key.'),
    route: z
      .string()
      .trim()
      .min(1)
      .max(AI_ROUTE_KEY_MAX)
      .optional()
      .describe('Route key.'),
  })
  .strict()

export const aiCatalogAttributionResolveSchema = z
  .object({
    harnessKey: deliveryHarnessField('Harness key to resolve.'),
    modelKey: z
      .string()
      .trim()
      .min(1)
      .max(AI_MODEL_KEY_MAX)
      .nullable()
      .optional()
      .describe('Model key to resolve.'),
    routeKey: deliveryHarnessField('Route key to resolve.'),
  })
  .strict()

export const aiCatalogEntriesOutputSchema = z.object({
  entries: z.array(catalogEntrySchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})

export const aiCatalogEntryOutputSchema = z.object({
  entry: catalogEntrySchema.nullable(),
})

export const aiCatalogRuntimeOptionsOutputSchema =
  aiRuntimeOptionsResolutionSchema

export const aiCatalogAttributionOutputSchema = z.object({
  attribution: resolvedAiAttributionSchema,
})
export const agentExecutionReportSchema = z
  .object({
    execution: deliveryRunRef('The agent execution ID.'),
    reportMarkdown: z
      .string()
      .trim()
      .min(1)
      .max(100000)
      .optional()
      .describe('Full execution report in Markdown.'),
    reportSummary: z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .optional()
      .describe('Short report summary.'),
    reportOutcome: deliveryStatusField(
      deliveryReportOutcomes,
      'Outcome: completed, partial (keeps running), or failed (marks failed).'
    ),
    status: deliveryStatusField(
      deliveryExecutionStatuses,
      'Explicit status override for the report.'
    ),
  })
  .strict()
export const agentExecutionReportsListSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter by project ID.'),
    issueId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Filter by issue ID.'),
    runId: deliveryRunRef('Filter by implementation run.').optional(),
    executionId: deliveryRunRef('Filter by agent execution.').optional(),
    kind: z
      .union([deliveryReportKinds, z.array(deliveryReportKinds).min(1).max(8)])
      .optional()
      .describe('Filter by report kind.'),
    role: z
      .union([
        deliveryExecutionRoles,
        z.array(deliveryExecutionRoles).min(1).max(5),
      ])
      .optional()
      .describe('Filter by execution role.'),
    modelKey: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Filter by model key.'),
    harnessKey: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Filter by harness key.'),
    routeKey: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe('Filter by route key.'),
    status: z
      .union([
        deliveryReportStatuses,
        z.array(deliveryReportStatuses).min(1).max(3),
      ])
      .optional()
      .describe('Filter by report status.'),
    outcome: deliveryStatusField(
      deliveryReportOutcomes,
      'Filter by report outcome.'
    ),
    q: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .optional()
      .describe('Search report titles and summaries.'),
    limit: z.number().int().min(1).max(100).optional().describe('Page size.'),
    startingAfter: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Report ID cursor for pagination.'),
  })
  .strict()
export const agentExecutionReportGetSchema = z
  .object({
    report: deliveryRunRef('The execution report ID.'),
  })
  .strict()
export const agentExecutionReportSubmitSchema = z
  .object({
    execution: deliveryRunRef('The agent execution ID.'),
    bodyMarkdown: z
      .string()
      .min(1)
      .max(100000)
      .describe('Full execution report in Markdown.'),
    title: deliveryOptionalText('Report title.', 300),
    summary: z.string().max(5000).optional().describe('Short report summary.'),
    kind: deliveryReportKinds
      .optional()
      .describe('Report kind. Defaults from the execution role server-side.'),
    status: deliveryReportLifecycleStatuses
      .optional()
      .describe('Partial (default) or final. Final requires an outcome.'),
    outcome: deliveryStatusField(
      deliveryReportOutcomes,
      'Report outcome. Required when status is final.'
    ),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .optional()
      .describe(
        'Idempotency reference. Retrying with the same sourceRef returns the existing report.'
      ),
    artifactType: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Artifact format or category for this report.'),
    artifactMetadata: z
      .record(z.string(), z.unknown())
      .nullable()
      .optional()
      .describe('Structured metadata for the report artifact.'),
    supersedesReportId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Report this submission supersedes.'),
  })
  .strict()

const deliveryCountField = (description: string) =>
  z.number().int().min(0).nullable().optional().describe(description)

const deliveryExecutionIdField = (description: string) =>
  z.string().trim().min(1).nullable().optional().describe(description)

export const verificationCheckCreateSchema = z
  .object({
    run: deliveryRunRef('The implementation run ID.'),
    name: z.string().trim().min(1).max(300).describe('Check name.'),
    kind: deliveryCheckKinds.describe('What the check exercises.'),
    level: deliveryStatusField(deliveryCheckLevels, 'Who runs the check.'),
    command: z
      .string()
      .max(2000)
      .optional()
      .describe('Command that reproduces the check.'),
    stepId: deliveryExecutionIdField('Step this check verifies.'),
    briefId: deliveryExecutionIdField('Brief this check verifies.'),
    executionId: deliveryExecutionIdField('Execution that produced the check.'),
    status: deliveryStatusField(deliveryCheckStatuses, 'Initial check status.'),
    summary: z
      .string()
      .max(10000)
      .optional()
      .describe('Human-readable check summary.'),
    testCount: deliveryCountField('Number of tests executed.'),
    failureCount: deliveryCountField('Number of failing tests.'),
    durationMs: deliveryCountField('Check duration in milliseconds.'),
    externalUrl: z
      .url()
      .max(2000)
      .nullable()
      .optional()
      .describe('External CI URL for the check.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const verificationCheckUpdateSchema = z
  .object({
    check: deliveryRunRef('The verification check ID.'),
    name: deliveryTitleField('New check name.'),
    status: deliveryStatusField(
      deliveryCheckStatuses,
      'Passing or failing stamps verifiedAt automatically.'
    ),
    summary: z
      .string()
      .max(10000)
      .nullable()
      .optional()
      .describe('New check summary, or null to clear it.'),
    command: z
      .string()
      .max(2000)
      .nullable()
      .optional()
      .describe('New reproduce command, or null to clear it.'),
    testCount: deliveryCountField('New test count, or null to clear it.'),
    failureCount: deliveryCountField('New failure count, or null to clear it.'),
    durationMs: deliveryCountField('New duration, or null to clear it.'),
    externalUrl: z
      .url()
      .max(2000)
      .nullable()
      .optional()
      .describe('New external CI URL, or null to clear it.'),
    verifiedAt: timestampSchema.describe('Manual verification time.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()

export const acceptanceCriteriaListSchema = z
  .object({
    ref: deliveryRunRef('The issue ID or identifier that owns the criteria.'),
  })
  .strict()
export const acceptanceCriteriaCreateSchema = z
  .object({
    ref: deliveryRunRef('The issue ID or identifier that owns the criteria.'),
    description: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .describe('Acceptance criterion description.'),
    position: deliveryPositionField('Zero-based criterion position.'),
    status: deliveryStatusField(
      deliveryCriterionStatuses,
      'Initial criterion status.'
    ),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const acceptanceCriteriaGetSchema = z
  .object({
    criterion: deliveryRunRef('The acceptance criterion ID.'),
  })
  .strict()
export const acceptanceCriteriaUpdateSchema = z
  .object({
    criterion: deliveryRunRef('The acceptance criterion ID.'),
    description: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .optional()
      .describe('New criterion description.'),
    status: deliveryStatusField(
      deliveryCriterionStatuses,
      'New criterion status.'
    ),
    verifiedAt: timestampSchema.describe('Verification time.'),
    verifiedByUserId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('User that verified the criterion.'),
    verifiedByExecutionId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Execution that verified the criterion.'),
    agentExecutionId: deliveryAgentExecutionField,
  })
  .strict()
export const acceptanceCriteriaDeleteSchema = z
  .object({
    criterion: deliveryRunRef('The acceptance criterion ID.'),
  })
  .strict()

export const repositoriesListOutputSchema = z.object({
  repositories: z.array(repositoryPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const repositoryOutputSchema = z.object({
  repository: repositoryPayloadSchema,
})
export const implementationRunsListOutputSchema = z.object({
  runs: z.array(implementationRunPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const implementationRunOutputSchema = z.object({
  run: implementationRunPayloadSchema,
})
export const harnessSessionOutputSchema = z.object({
  session: harnessSessionPayloadSchema,
})
export const developmentSessionStartOutputSchema = z.object({
  sessionId: z.string(),
  harnessKey: z.string().nullable(),
  status: z.string(),
  projectId: z.string().nullable(),
  trackingWarnings: z.array(trackingWarningSchema),
})
export const implementationContextOutputSchema = z.object({
  context: implementationContextPayloadSchema,
})
export const developmentContextCompactOutputSchema = z.object({
  context: compactImplementationContextPayloadSchema,
})
export const implementationTasksSyncOutputSchema = z.object({
  result: z.object({
    object: z.literal('projects.implementation-task-sync-result'),
    created: z.array(z.string()),
    updated: z.array(z.string()),
    unchanged: z.array(z.string()),
    removed: z.array(z.string()),
    revision: z.number().int(),
  }),
})
export const implementationTasksListOutputSchema = z.object({
  tasks: z.array(implementationTaskPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const implementationTaskOutputSchema = z.object({
  task: implementationTaskPayloadSchema,
})
export const developmentPolicyOutputSchema = z.object({
  policy: developmentTrackingPolicyPayloadSchema,
})
export const implementationHandoffOutputSchema = z.object({
  handoff: implementationHandoffPayloadSchema,
})
export const implementationPlanOutputSchema = z.object({
  plan: implementationPlanPayloadSchema,
})
export const implementationPlansHistoryOutputSchema = z.object({
  revisions: z.array(implementationPlanRevisionPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const implementationStepsListOutputSchema = z.object({
  steps: z.array(implementationStepPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const implementationStepOutputSchema = z.object({
  step: implementationStepPayloadSchema,
})
export const implementationStepDeletedOutputSchema = z.object({
  step: deletedPayloadSchema,
})
export const implementationBriefsListOutputSchema = z.object({
  briefs: z.array(implementationBriefPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const implementationBriefOutputSchema = z.object({
  brief: implementationBriefPayloadSchema,
})
export const implementationBriefDeletedOutputSchema = z.object({
  brief: deletedPayloadSchema,
})
export const implementationBriefContextOutputSchema = z.object({
  briefContext: implementationBriefContextPayloadSchema,
})
export const implementationDecisionsListOutputSchema = z.object({
  decisions: z.array(implementationDecisionPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const implementationDecisionOutputSchema = z.object({
  decision: implementationDecisionPayloadSchema,
})
export const agentExecutionOutputSchema = z.object({
  execution: agentExecutionPayloadSchema,
})
export const agentExecutionContextSchema = z
  .object({
    execution: deliveryRunRef(
      'The execution ID to load context for. Defaults to the calling execution; non-orchestrators may only load their own.'
    ).optional(),
  })
  .strict()
export const delegationTokenCreateSchema = z
  .object({
    execution: deliveryRunRef('The worker execution to credential.'),
    ttlSeconds: z
      .number()
      .int()
      .min(60)
      .max(86400)
      .optional()
      .describe('Token lifetime in seconds (default 4h, max 24h).'),
    capabilities: z
      .array(z.string().trim().min(1).max(120))
      .max(60)
      .optional()
      .describe(
        'Capability subset to grant. Must stay inside the worker set; omit for the full worker set.'
      ),
    createdByExecutionId: deliveryStepIdField(
      'Issuing execution for audit, when known.'
    ),
    sourceRef: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe(
        'Idempotency reference. A repeated reference rotates the previous token instead of minting a duplicate.'
      ),
  })
  .strict()
export const delegationTokenCreateOutputSchema = z.object({
  token: delegationTokenPayloadSchema,
})
export const delegationTokenRevokeSchema = z
  .object({
    tokenId: z
      .string()
      .trim()
      .min(1)
      .describe('The delegation token ID (delt_...) to revoke.'),
  })
  .strict()
export const delegationTokenRevokeOutputSchema = z.object({
  revoked: z.boolean(),
})
export const agentExecutionContextOutputSchema = z.object({
  context: z.object({
    execution: agentExecutionPayloadSchema,
    run: implementationRunPayloadSchema,
    issue: issueSchema,
    brief: implementationBriefPayloadSchema.nullable(),
    step: implementationStepPayloadSchema.nullable(),
    parentExecution: agentExecutionPayloadSchema.nullable(),
    allowedCapabilities: z.array(z.string()),
    reportingExpectations: z.object({
      progress: z.string(),
      completion: z.string(),
    }),
  }),
})
export const agentExecutionReportOutputSchema = z.object({
  report: agentExecutionReportPayloadSchema,
})
export const agentExecutionReportsListOutputSchema = z.object({
  reports: z.array(agentExecutionReportSummaryPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const verificationCheckOutputSchema = z.object({
  check: verificationCheckPayloadSchema,
})
export const acceptanceCriteriaListOutputSchema = z.object({
  criteria: z.array(acceptanceCriterionPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const acceptanceCriterionOutputSchema = z.object({
  criterion: acceptanceCriterionPayloadSchema,
})
export const acceptanceCriterionDeletedOutputSchema = z.object({
  criterion: deletedPayloadSchema,
})

export type RepositoriesListArgs = z.infer<typeof repositoriesListSchema>
export type RepositoriesCreateArgs = z.infer<typeof repositoriesCreateSchema>
export type RepositoriesGetArgs = z.infer<typeof repositoriesGetSchema>
export type RepositoriesUpdateArgs = z.infer<typeof repositoriesUpdateSchema>
export type ImplementationRunsListArgs = z.infer<
  typeof implementationRunsListSchema
>
export type ImplementationRunsCreateArgs = z.infer<
  typeof implementationRunsCreateSchema
>
export type ImplementationRunsGetArgs = z.infer<
  typeof implementationRunsGetSchema
>
export type ImplementationRunsUpdateArgs = z.infer<
  typeof implementationRunsUpdateSchema
>
export type ImplementationRunsCompleteArgs = z.infer<
  typeof implementationRunsCompleteSchema
>
export type ImplementationContextArgs = z.infer<
  typeof implementationContextSchema
>
export type ImplementationHandoffArgs = z.infer<
  typeof implementationHandoffSchema
>
export type ImplementationStepsListArgs = z.infer<
  typeof implementationStepsListSchema
>
export type ImplementationStepsCreateArgs = z.infer<
  typeof implementationStepsCreateSchema
>
export type ImplementationStepsGetArgs = z.infer<
  typeof implementationStepsGetSchema
>
export type ImplementationStepsUpdateArgs = z.infer<
  typeof implementationStepsUpdateSchema
>
export type ImplementationStepsDeleteArgs = z.infer<
  typeof implementationStepsDeleteSchema
>
export type ImplementationBriefsListArgs = z.infer<
  typeof implementationBriefsListSchema
>
export type ImplementationBriefsCreateArgs = z.infer<
  typeof implementationBriefsCreateSchema
>
export type ImplementationBriefsGetArgs = z.infer<
  typeof implementationBriefsGetSchema
>
export type ImplementationBriefsUpdateArgs = z.infer<
  typeof implementationBriefsUpdateSchema
>
export type ImplementationBriefsDeleteArgs = z.infer<
  typeof implementationBriefsDeleteSchema
>
export type ImplementationBriefContextArgs = z.infer<
  typeof implementationBriefContextSchema
>
export type ImplementationDecisionsListArgs = z.infer<
  typeof implementationDecisionsListSchema
>
export type ImplementationDecisionsCreateArgs = z.infer<
  typeof implementationDecisionsCreateSchema
>
export type ImplementationDecisionsGetArgs = z.infer<
  typeof implementationDecisionsGetSchema
>
export type ImplementationDecisionsUpdateArgs = z.infer<
  typeof implementationDecisionsUpdateSchema
>
export type AgentExecutionCreateArgs = z.infer<
  typeof agentExecutionCreateSchema
>
export type AgentExecutionUpdateArgs = z.infer<
  typeof agentExecutionUpdateSchema
>
export type AgentExecutionReportArgs = z.infer<
  typeof agentExecutionReportSchema
>
export type VerificationCheckCreateArgs = z.infer<
  typeof verificationCheckCreateSchema
>
export type VerificationCheckUpdateArgs = z.infer<
  typeof verificationCheckUpdateSchema
>
export type AcceptanceCriteriaListArgs = z.infer<
  typeof acceptanceCriteriaListSchema
>
export type AcceptanceCriteriaCreateArgs = z.infer<
  typeof acceptanceCriteriaCreateSchema
>
export type AcceptanceCriteriaGetArgs = z.infer<
  typeof acceptanceCriteriaGetSchema
>
export type AcceptanceCriteriaUpdateArgs = z.infer<
  typeof acceptanceCriteriaUpdateSchema
>
export type AcceptanceCriteriaDeleteArgs = z.infer<
  typeof acceptanceCriteriaDeleteSchema
>

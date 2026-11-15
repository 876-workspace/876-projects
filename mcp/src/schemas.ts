import {
  planContentPatchSchema,
  planDryRunSchema,
  briefKindSchema,
  executionReportKindSchema,
  developmentLinkSchema,
  finalTaskResolutionSchema,
  finalizationWaiverSchema,
  manualProjectIdentitySchema,
  projectIdentityObservationSchema,
  repositoryRootPathSchema,
  budgetVarianceReportSchema,
  commentSchema,
  customModuleSchema,
  customRecordSchema,
  cycleSchema,
  healthReportSchema,
  issueEventSchema,
  issueDependencySchema,
  issueRelationSchema,
  issueRelationTypeSchema,
  markDuplicateResultSchema,
  issueDependencyTypeSchema,
  issueDependencyViewSchema,
  issueOrderSchema,
  issuePrioritySchema,
  stepKindSchema,
  taskClassSchema,
  issueSchema,
  issueDeliveryProjectionSchema,
  labelSchema,
  captureSchema,
  goalDetailSchema,
  projectHealthSchema,
  projectOverviewSchema,
  projectSchema,
  projectStatusSchema,
  projectTemplateSchema,
  recordAttachmentListEnvelopeSchema,
  recordAttachmentSchema,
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
  dataLevelSchema,
  executionRulesSchema,
  runtimeSelectionInputSchema,
  canonicalReasoningEffortSchema,
  AI_MODEL_KEY_MAX,
  AI_HARNESS_KEY_MAX,
  AI_ROUTE_KEY_MAX,
  AI_RAW_MODEL_IDENTIFIER_MAX,
  executionUsageInputSchema,
  aiRuntimeOptionsResolutionSchema,
  aiModelSchema,
  aiHarnessSchema,
  resolvedAiAttributionSchema,
  verificationToolchainSchema,
} from '@876/projects/contracts'
import {
  activityItemSchema,
  discussionPostSchema,
  discussionSchema,
} from '@876/projects'
import {
  acceptanceCriterionSchema as acceptanceCriterionPayloadSchema,
  executionReportSchema as executionReportPayloadSchema,
  developmentTrackingPolicySchema as developmentTrackingPolicyPayloadSchema,
  executionReportSummarySchema as executionReportSummaryPayloadSchema,
  executionSchema as executionPayloadSchema,
  deletedSchema as deletedPayloadSchema,
  briefContextSchema as briefContextPayloadSchema,
  briefSchema as briefPayloadSchema,
  runContextSchema as runContextPayloadSchema,
  decisionSchema as decisionPayloadSchema,
  decisionReferenceSchema as decisionReferencePayloadSchema,
  decisionHistorySchema as decisionHistoryPayloadSchema,
  decisionImpactSchema as decisionImpactPayloadSchema,
  decisionReferenceInputSchema,
  decisionReferenceRemoveSchema,
  decisionTargetTypeSchema,
  decisionRelationSchema,
  runHandoffSchema as runHandoffPayloadSchema,
  runSchema as runPayloadSchema,
  issuePlanSchema as issuePlanPayloadSchema,
  issuePlanRevisionSchema as issuePlanRevisionPayloadSchema,
  runStepSchema as runStepPayloadSchema,
  runTaskSchema as runTaskPayloadSchema,
  repositorySchema as repositoryPayloadSchema,
  verificationSchema as verificationPayloadSchema,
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

export const projectOverviewGetSchema = z
  .object({
    project: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The unique ID (prj_...) or key (such as CONSOLE) of the project.'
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
        'Project health signal (no-signal, on-track, at-risk, off-track; default: no-signal).'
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
    detectFromDirectory: z
      .strictObject({
        directory: z
          .string()
          .min(1)
          .describe(
            'Local repository directory; reads bounded conventional manifest metadata only.'
          ),
        rootPath: repositoryRootPathSchema.default(''),
        observedRevision: z.string().max(200).nullable().default(null),
      })
      .optional()
      .describe(
        'Discover identity from bounded local repository manifest metadata before updating the Project.'
      ),
    identity: manualProjectIdentitySchema
      .nullable()
      .optional()
      .describe('Manual Project appearance; null resets to detected identity.'),
    identityObservation: projectIdentityObservationSchema
      .optional()
      .describe(
        'Bounded manifest and Software Entity metadata for deterministic Project classification.'
      ),
    refreshIdentity: z
      .literal(true)
      .optional()
      .describe(
        'Reclassify stored metadata while preserving manual appearance.'
      ),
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
      .describe(
        'New project health signal (no-signal, on-track, at-risk, off-track).'
      ),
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
      .describe('Filter by issue priority (single value or array).'),
    workKind: z
      .union([workKindSchema, z.array(workKindSchema)])
      .optional()
      .describe('Filter by semantic work kind (single value or array).'),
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
      .describe('Sort order for issues (default: updated).'),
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

export const issueRelationCreateSchema = z
  .object({
    issue: z.string().trim().min(1).describe('Source issue ID or identifier.'),
    targetIssueId: z
      .string()
      .trim()
      .min(1)
      .describe('Target issue ID or identifier.'),
    type: issueRelationTypeSchema.describe('Relation type to create.'),
  })
  .strict()

export const issueLinkDeleteSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe('Issue ID or identifier that owns the link.'),
    id: z
      .string()
      .trim()
      .min(1)
      .describe('ID of the relation or dependency to remove.'),
  })
  .strict()

export const issueCreateSchema = z
  .object({
    titleSource: z
      .enum(['user', 'agent', 'import'])
      .optional()
      .describe(
        'Provenance of the exact submitted title; user titles are preserved without style warnings.'
      ),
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
    templateId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Issue template ID. Applies pinned version defaults and sub-issues atomically; explicit fields override, omit for Team default.'
      ),
    project: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Project ID or key (e.g. CONSOLE) to create the issue in.'),
    teamId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Team ID for the Issue, including projectless Team triage.'),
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
        'Optional Task/Subtask engineering intent (typeKey is structural, labels are context); omit when uncertain and never invent kinds.'
      ),
    goalId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional Goal ID belonging to the target project. Use goals_list to discover valid IDs.'
      ),
    customFields: z
      .array(customFieldValueArgsSchema)
      .optional()
      .describe(
        'Configured custom-field values. Required/type-scoped fields are enforced by the Projects API.'
      ),
    priority: issuePrioritySchema
      .optional()
      .describe('Priority level (default: none).'),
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
        'Updated Task/Subtask engineering intent (null to clear); omit when uncertain and never invent kinds.'
      ),
    goalId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Goal ID belonging to the target project. Pass JSON null to clear it, never the string "null".'
      ),
    customFields: z
      .array(customFieldValueArgsSchema)
      .optional()
      .describe(
        'Custom-field changes. Required fields and field applicability are validated against the resulting issue type.'
      ),
    priority: issuePrioritySchema
      .optional()
      .describe('Updated priority level.'),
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
    expectedRevision: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        'Revision this update was based on. The update is rejected with a 409 conflict when the issue has changed.'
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
    order: z
      .enum(['oldest', 'newest'])
      .optional()
      .describe(
        'Newest first for bounded continuation context; defaults to oldest first.'
      ),
    issue: z
      .string()
      .trim()
      .min(1)
      .describe('The issue ID or identifier (such as CONSOLE-12).'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .optional()
      .describe(
        'Maximum comments to return, oldest first (1 to 1000). Defaults to the complete thread.'
      ),
    startingAfter: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Comment ID to page after when continuing a truncated thread.'),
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
    parentId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional label group ID. An item can carry only one label of a group.'
      ),
    isGroup: z
      .boolean()
      .optional()
      .describe('Create the label as a group that holds child labels.'),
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

export const workflowStatesListSchema = z
  .object({
    teamId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Team ID whose effective workflow states should be listed.'),
  })
  .strict()

export const goalsListSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Project ID scoping the goal list. Omit to list goals across the organization.'
      ),
    status: z
      .enum(['open', 'completed', 'canceled'])
      .optional()
      .describe('Optional goal status filter (open, completed, canceled).'),
  })
  .strict()

export const goalGetSchema = z
  .object({
    goal: z
      .string()
      .trim()
      .min(1)
      .describe('Goal ID whose details to retrieve.'),
    membersStartingAfter: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Resume cursor from a previous goal_get response that reported more member issues.'
      ),
  })
  .strict()

export const discussionsListSchema = z
  .object({
    ref: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Return only Posts explicitly linked to this Issue.'),
    project: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID or key (such as CONSOLE) whose Posts to list.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum Posts per page (1 to 100).'),
    startingAfter: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Post ID to page after.'),
  })
  .strict()

export const discussionGetSchema = z
  .object({
    project: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID or key (such as CONSOLE) owning the Post.'),
    discussion: z.string().trim().min(1).describe('Post ID to retrieve.'),
    includePosts: z
      .boolean()
      .optional()
      .describe(
        'Include replies oldest-first up to the intake cap (default true).'
      ),
    postLimit: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .optional()
      .describe('Maximum replies to return (defaults to the intake cap).'),
  })
  .strict()

export const discussionPostsListSchema = z
  .object({
    project: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID or key (such as CONSOLE) owning the Post.'),
    discussion: z
      .string()
      .trim()
      .min(1)
      .describe('Post ID whose replies to list.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum replies per page (1 to 100).'),
    startingAfter: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Reply ID to page after.'),
  })
  .strict()

export const recordAttachmentsListSchema = z
  .object({
    resourceType: z
      .enum(['project', 'goal', 'task-list', 'issue', 'comment'])
      .describe('Record kind the attachments hang off.'),
    resourceId: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Record database ID; issues accept the identifier (such as CONSOLE-12) and projects accept the key.'
      ),
    includeComments: z
      .boolean()
      .optional()
      .describe(
        'For issues, also list attachments hanging off comments (default false).'
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Maximum attachment entries in this page (default 100).'),
    cursor: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Resume cursor from a previous truncated response for the same resource.'
      ),
  })
  .strict()

export const recordAttachmentGetSchema = z
  .object({
    resourceType: z
      .enum(['project', 'goal', 'task-list', 'issue', 'comment'])
      .describe('Record kind the attachment hangs off.'),
    resourceId: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Record database ID; issues accept the identifier (such as CONSOLE-12) and projects accept the key.'
      ),
    fileId: z
      .string()
      .trim()
      .min(1)
      .describe('Storage file ID (file_…) from the attachment metadata.'),
    offset: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        'Byte offset for text windows; resume with the previous nextOffset. Ignored for images.'
      ),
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
    teamId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Team ID scoping the cycle list to that Team cycles.'),
    status: z
      .enum(['upcoming', 'active', 'completed'])
      .optional()
      .describe('Optional cycle status filter (upcoming, active, completed).'),
    current: z
      .boolean()
      .optional()
      .describe(
        'When true, return only the current (active) cycle; combine with teamId for the Team current cycle.  Overrides status.'
      ),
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
    goalId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Goal ID the time was spent on.'),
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

export const projectOverviewGetOutputSchema = z.object({
  overview: projectOverviewSchema,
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
  commentTotalCount: z.number().int().nullable().optional(),
  hasMore: z
    .boolean()
    .optional()
    .describe('True when comments remain beyond this response.'),
  nextStartingAfter: z
    .string()
    .nullable()
    .optional()
    .describe(
      'Resume cursor for the remaining comments; pass as startingAfter to issue_comments.'
    ),
})

export const issueBriefOutputSchema = z.object({
  brief: z.string(),
})

export const deliveryProjectionSchema = z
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

export const deliveryProjectionOutputSchema = z.object({
  projection: issueDeliveryProjectionSchema,
})

export const issueDependenciesListOutputSchema = z.object({
  dependencies: issueDependencyViewSchema,
})

export const issueDependencyCreateOutputSchema = z.object({
  dependency: issueDependencySchema,
})

export const issueRelationCreateOutputSchema = z.object({
  relation: issueRelationSchema,
})
export const issueLinkDeleteOutputSchema = z.object({
  deleted: deletedPayloadSchema,
})

export const issueMarkDuplicateSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe('Issue ID or identifier that is the duplicate.'),
    canonicalIssueRef: z
      .string()
      .trim()
      .min(1)
      .describe('Issue ID or identifier of the canonical issue.'),
    expectedRevision: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('Revision the duplicate was read at, to reject a stale mark.'),
  })
  .strict()

export const issueMarkDuplicateOutputSchema = z.object({
  result: markDuplicateResultSchema,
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
    runId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Run that owns this artifact.'),
    repositoryId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Tenant-scoped repository containing the artifact.'),
    executionId: z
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
  developmentLink: developmentLinkSchema,
})
export const issueDevelopmentLinksOutputSchema = z.object({
  developmentLinks: z.array(
    issueDevelopmentLinkOutputSchema.shape.developmentLink
  ),
})

/** Guidance card delivered once per session with the triggering result. */
export const deliveredGuidanceSchema = z.object({
  slug: z.string(),
  revisionId: z.string(),
  digest: z.string(),
  summary: z.string(),
  rules: z.array(z.string()),
})

const workLintOutputSchema = z.object({
  code: z.string(),
  severity: z.literal('warning'),
  message: z.string(),
  itemIndex: z.number().int().optional(),
})

export const issueCreateOutputSchema = z.object({
  guidance: deliveredGuidanceSchema.optional(),
  issue: issueSchema,
  lints: z.array(workLintOutputSchema),
})

export const issueUpdateOutputSchema = z.object({
  issue: issueSchema,
  lints: z.array(workLintOutputSchema),
})

export const issueCommentOutputSchema = z.object({
  guidance: deliveredGuidanceSchema.optional(),
  comment: commentSchema,
  lints: z.array(workLintOutputSchema),
})

export const issueCommentsOutputSchema = z.object({
  comments: z.array(commentSchema),
  commentTotalCount: z.number().int().nullable(),
  hasMore: z
    .boolean()
    .describe('True when comments remain beyond this response.'),
  nextStartingAfter: z
    .string()
    .nullable()
    .describe('Resume cursor for the remaining comments.'),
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

export const goalsListOutputSchema = z.object({
  goals: z.array(goalDetailSchema),
})

export const goalGetOutputSchema = z.object({
  goal: goalDetailSchema,
  memberIssues: z.array(issueSchema).optional(),
  memberIssueTotalCount: z.number().int().nullable().optional(),
  hasMore: z
    .boolean()
    .optional()
    .describe('True when member issues remain beyond this response.'),
  nextStartingAfter: z
    .string()
    .nullable()
    .optional()
    .describe(
      'Resume cursor for the remaining member issues; pass as membersStartingAfter.'
    ),
  attachments: z.array(recordAttachmentSchema).optional(),
  attachmentNotice: z.string().nullable().optional(),
})

export const discussionsListOutputSchema = z.object({
  discussions: z
    .array(discussionSchema)
    .describe('Project Posts; legacy field name.'),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
  nextStartingAfter: z
    .string()
    .nullable()
    .describe('Resume cursor for the remaining Posts.'),
})

export const discussionGetOutputSchema = z.object({
  discussion: discussionSchema.describe(
    'The root project Post; legacy field name.'
  ),
  posts: z
    .array(discussionPostSchema)
    .optional()
    .describe('Replies to this Post; legacy field name.'),
  postTotalCount: z.number().int().nullable().optional(),
  hasMore: z
    .boolean()
    .optional()
    .describe('True when replies remain beyond this response.'),
  nextStartingAfter: z
    .string()
    .nullable()
    .optional()
    .describe(
      'Resume cursor for the remaining replies; pass as startingAfter to discussion_posts_list.'
    ),
})

export const discussionPostsListOutputSchema = z.object({
  posts: z
    .array(discussionPostSchema)
    .describe('Replies to this Post; legacy field name.'),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
  nextStartingAfter: z
    .string()
    .nullable()
    .describe('Resume cursor for the remaining replies.'),
})

export const recordAttachmentsListOutputSchema =
  recordAttachmentListEnvelopeSchema

export const attachmentInspectionStatusSchema = z.enum([
  'inspected',
  'inspected-partial',
  'unsupported-type',
  'too-large',
  'not-ready',
  'unavailable',
])

export const recordAttachmentGetOutputSchema = z.object({
  fileId: z.string(),
  status: attachmentInspectionStatusSchema.describe(
    'Inspection outcome. Only inspected means the complete file was reviewed.'
  ),
  kind: z
    .enum(['text', 'image'])
    .optional()
    .describe('How the returned bytes render.'),
  contentType: z.string().optional(),
  byteSize: z
    .number()
    .int()
    .optional()
    .describe('Bytes carried by this response.'),
  totalBytes: z
    .number()
    .int()
    .optional()
    .describe('Total file bytes; present once any window is inspected.'),
  nextOffset: z
    .number()
    .int()
    .optional()
    .describe('Resume offset for the next text window.'),
  reason: z
    .string()
    .optional()
    .describe('Why the file could not be inspected.'),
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

export const timeEntryCreateOutputSchema = z.object({
  timeEntry: timeEntrySchema,
})

// ============================================================================
// Inferred TypeScript Types
// ============================================================================

export type WorkspaceGetArgs = z.infer<typeof workspaceGetSchema>
export type ProjectsListArgs = z.infer<typeof projectsListSchema>
export type ProjectOverviewGetArgs = z.infer<typeof projectOverviewGetSchema>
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
export type GoalsListArgs = z.infer<typeof goalsListSchema>
export type GoalGetArgs = z.infer<typeof goalGetSchema>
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
export type TimeEntryCreateArgs = z.infer<typeof timeEntryCreateSchema>

const deliveryRunRef = (description: string) =>
  z.string().trim().min(1).describe(description)

const deliveryNullableRef = (description: string) =>
  z.string().trim().min(1).nullable().optional().describe(description)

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
const deliveryRunResults = z.enum([
  'completed',
  'partial',
  'blocked',
  'failed',
  'canceled',
  'interrupted',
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
  'interrupted',
])
const deliveryReportResults = z.enum(['completed', 'partial', 'failed'])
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
const deliveryCheckStatuses = z.enum([
  'pending',
  'running',
  'passed',
  'failed',
  'could-not-run',
  'skipped',
])
const deliveryCriterionStatuses = z.enum([
  'pending',
  'passed',
  'failed',
  'waived',
])

const deliveryExecutionField = z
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

export const runsListSchema = z
  .object({
    ref: deliveryRunRef('The issue ID or identifier that owns the runs.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe('Page size (default 25).'),
    startingAfter: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Run ID cursor; returns the runs after it.'),
  })
  .strict()
export const runsCreateSchema = z
  .object({
    supersedesRunId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Explicitly supersede an abandoned Run on this Issue; fresh runtime presence prevents supersession.'
      ),
    ref: deliveryRunRef('The issue ID or identifier that owns the run.'),
    title: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .describe(
        'What the Run delivers, in plain words; shown wherever the Run appears.'
      ),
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
      'Required execution topology for this Run.'
    ),
    baseRevision: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('Source revision from which the run starts.'),
    result: deliveryRunResults
      .nullable()
      .optional()
      .describe('Run result when already known.'),
    completionSummary: z
      .string()
      .max(5000)
      .nullable()
      .optional()
      .describe('Short completion summary, or null to clear it.'),
  })
  .strict()
export const runsGetSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
  })
  .strict()
export const runsUpdateSchema = z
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
    run: deliveryRunRef('The Run ID.'),
    title: deliveryTitleField('New run title.'),
    status: deliveryStatusField(
      deliveryRunStatuses,
      'New run status. Start with proposed → planning → ready → implementing → verifying, then runs_complete. Use lifecycleCapabilities.allowedTransitions from runs_get for the current Run. Completed runs are immutable.'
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
    planId: deliveryNullableRef('Pinned Plan ID.'),
    planRevisionId: deliveryNullableRef('Plan revision to adopt for this Run.'),
    expectedCurrentRevisionId: deliveryNullableRef(
      'Current revision required for optimistic adoption.'
    ),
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
    result: deliveryRunResults
      .nullable()
      .optional()
      .describe('Run result, or null to clear it.'),
    completionSummary: z
      .string()
      .max(5000)
      .nullable()
      .optional()
      .describe('Completion summary, or null to clear it.'),
    executionId: deliveryExecutionField,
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
export const runsCompleteSchema = z
  .object({
    cancelChildren: z
      .boolean()
      .optional()
      .describe(
        'Explicitly cancel unresolved child Executions for a non-success result. Successful completion cannot cancel child work.'
      ),
    supersededByRunId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'The newer Run on this Issue that explicitly supersedes an interrupted attempt. Fresh runtime evidence prevents interruption.'
      ),
    run: deliveryRunRef(
      'The Run ID. Other active Executions and invalid transitions reject completion; the named finalizing root Execution may remain active until the Run is terminal.'
    ),
    result: z
      .enum(['completed', 'partial', 'failed', 'blocked', 'canceled'])
      .describe(
        'Required: what actually happened (completed, partial, failed, blocked, canceled), distinct from tracking completeness. Interrupted is operator/system-only.'
      ),
    taskResolutions: z
      .array(finalTaskResolutionSchema)
      .max(100)
      .optional()
      .describe(
        'Authoritative final semantic Task resolutions, applied atomically before successful-completion validation. Unknown Task IDs are rejected.'
      ),
    waivers: z
      .array(finalizationWaiverSchema)
      .max(100)
      .optional()
      .describe(
        'Explicit reasoned verification or acceptance-criterion waivers where policy permits them.'
      ),
    completionSummary: z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .describe(
        'Required: short truthful summary of the implementation result.'
      ),
    finalizingExecutionId: z
      .string()
      .trim()
      .min(1)
      .describe(
        'The admitted root Execution requesting atomic Run finalization. The server terminalizes it with the Run.'
      ),
  })
  .strict()
export const runContextSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
  })
  .strict()
export const runTasksListSchema = z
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
export const runTasksCreateSchema = z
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
    content: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('Imperative native content.'),
    activeForm: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .nullable()
      .optional()
      .describe('Present-continuous headline shown on Live cards.'),
    taskClass: taskClassSchema
      .nullable()
      .optional()
      .describe('Semantic class: work, verification, integration, or system.'),
    planId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Owning Plan ID.'),
    goalKey: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional()
      .describe('Implementation goal key.'),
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
      .describe('Whether Plans are off, optional, or required.'),
    nativeTaskSync: z
      .boolean()
      .optional()
      .describe('Whether harness-native task synchronization is enabled.'),
    briefPolicy: z
      .enum(['off', 'delegated-only', 'required'])
      .optional()
      .describe('When Briefs are required.'),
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
    docsEnforcementPolicy: z
      .enum(['advisory', 'required-for-health'])
      .optional()
      .describe('Whether failing Docs health blocks completion.'),
    docsTier1Gate: z
      .boolean()
      .optional()
      .describe('Opt in to hard-gating completion on Tier 1 Docs obligations.'),
    docsRigor: z
      .enum(['lightweight', 'standard', 'regulated'])
      .optional()
      .describe('Docs rigor level. Regulated behavior is future work.'),
    docsSignoffPolicy: z
      .enum(['off', 'required'])
      .optional()
      .describe('Human sign-off requirement. Enforcement is future work.'),
    decisionApproval: z
      .enum(['agent', 'human'])
      .optional()
      .describe(
        "Who may accept or reject Decisions. 'human' blocks agents from doing so."
      ),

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
        'Map semantic roles (bug, task, feature, goal, subtask) to configured WorkItemType keys.'
      ),
    verificationReuse: z
      .enum(['allowed', 'never'])
      .optional()
      .describe(
        'Whether matching passed verification evidence may be reused across executions (allowed or never).'
      ),
    executionRules: executionRulesSchema
      .optional()
      .describe(
        'Replaces the full ordered list of execution rules. Each rule has match (paths, dataLevels, labels, issueTypes), require (providers allow/deny, dataTreatment noTrainingOnInputs/zeroRetention, harnessFamilies, reviewer modelFamilies with independent true) and a reason. Every matching rule applies, so the strictest requirement wins. Send [] to clear.'
      ),
  })
  .strict()
// Archive settings are not part of the default agent-facing policy surface.
export const developmentPolicyAgentUpdateSchema =
  developmentPolicyUpdateSchema.omit({
    transcriptCapture: true,
    traceCapture: true,
    captureMainAgent: true,
    captureSubagents: true,
    transcriptRetentionDays: true,
    traceRetentionDays: true,
  })
export const runHandoffSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
  })
  .strict()
export const issuePlansGetSchema = z
  .object({
    issue: deliveryRunRef(
      'The issue ID or identifier that owns the current Plan.'
    ).optional(),
    runId: deliveryRunRef(
      'Read the exact Plan revision pinned to this Run.'
    ).optional(),
    includeBody: z
      .boolean()
      .optional()
      .describe('Whether to return the full plan body.'),
  })
  .strict()
  .refine(
    (input) =>
      Number(input.issue !== undefined) + Number(input.runId !== undefined) ===
      1,
    { message: 'Provide exactly one of ref or runId.' }
  )
export const issuePlansUpsertSchema = z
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
        'Full Plan body in Markdown. Provide bodyMarkdown or content, not both.'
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
    source: z
      .string()
      .min(1)
      .max(100000)
      .optional()
      .describe(
        'Markdown with typed exhibit fences; see projects/planning-exhibits.'
      ),
    dryRun: z
      .boolean()
      .optional()
      .describe('Validate and normalize without writing.'),
    contentPatch: planContentPatchSchema
      .optional()
      .describe('Ordered block operations; requires expectedRevisionId.'),
    expectedRevisionId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Current revision ID from issue_plan_get; guards revisions against stale writes. Omit when creating the first revision.'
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
  .superRefine((value, context) => {
    const count = [
      value.bodyMarkdown,
      value.content,
      value.source,
      value.contentPatch,
    ].filter((item) => item !== undefined).length
    if (count === 0)
      context.addIssue({
        code: 'custom',
        message: 'Plan body is required: provide bodyMarkdown or content.',
        path: ['bodyMarkdown'],
      })
    if (count > 1)
      context.addIssue({
        code: 'custom',
        message:
          'Provide only one of bodyMarkdown, content, source, or contentPatch.',
        path: ['content'],
      })
  })
export const issuePlansHistorySchema = z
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

export const runStepsListSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
  })
  .strict()
export const runStepsCreateSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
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
        'Semantic Step kind: plan, research, implement, fix, verify, review, integrate, or handoff. Legacy group/gate values are still accepted. Omit for a regular Step.'
      ),
    objectiveMarkdown: z
      .string()
      .max(50000)
      .nullable()
      .optional()
      .describe('Step objective in Markdown.'),
    completionCriteria: z
      .array(z.string().trim().min(1).max(500))
      .max(100)
      .nullable()
      .optional()
      .describe('Checklist the Step must satisfy.'),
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
    executionId: deliveryExecutionField,
  })
  .strict()
export const runStepsGetSchema = z
  .object({
    step: deliveryRunRef('The Step ID.'),
  })
  .strict()
export const runStepsUpdateSchema = z
  .object({
    step: deliveryRunRef('The Step ID.'),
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
      .describe('New Step kind, or null for a regular Step.'),
    objectiveMarkdown: z
      .string()
      .max(50000)
      .nullable()
      .optional()
      .describe('New Step objective, or null to clear it.'),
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
    executionId: deliveryExecutionField,
  })
  .strict()
export const runStepsDeleteSchema = z
  .object({
    step: deliveryRunRef('The Step ID.'),
  })
  .strict()

export const briefsListSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
  })
  .strict()
export const briefsCreateSchema = z
  .object({
    kind: briefKindSchema
      .optional()
      .describe('Work kind; defaults to implementation.'),
    run: deliveryRunRef('The Run ID.'),
    key: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe('Kebab-case brief key, unique within the run.'),
    title: z.string().trim().min(1).max(300).describe('Brief title.'),
    objective: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .nullable()
      .optional()
      .describe('Objective and verifiable stop condition.'),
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
    phaseId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Plan phase implemented (newest non-superseded brief is current across Runs; revise via predecessorBriefId + lineageKind replacement).'
      ),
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
    size: z
      .enum(['small', 'medium', 'large'])
      .nullable()
      .optional()
      .describe(
        'How much judgment and context the Brief needs; routing refuses models that cannot take this size.'
      ),
    dataLevel: dataLevelSchema
      .nullable()
      .optional()
      .describe(
        "Sensitivity of the data the Brief touches (public, internal, confidential or restricted). The project's execution rules may limit which workers can take it."
      ),
    parentBriefId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('The larger Brief this Brief implements part of.'),
    parentSections: z
      .array(z.string().trim().min(1).max(200))
      .max(20)
      .optional()
      .describe(
        'Headings of the parent Brief sections this Brief implements, exactly as written in the parent.'
      ),
    executionId: deliveryExecutionField,
  })
  .strict()
export const briefsGetSchema = z
  .object({
    brief: deliveryRunRef('The Brief ID.'),
  })
  .strict()
export const briefsUpdateSchema = z
  .object({
    kind: briefKindSchema
      .optional()
      .describe('New work kind, before the brief starts.'),
    brief: deliveryRunRef('The Brief ID.'),
    title: deliveryTitleField('New brief title.'),
    objective: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .nullable()
      .optional()
      .describe(
        'New objective and verifiable stop condition, or null to clear.'
      ),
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
    size: z
      .enum(['small', 'medium', 'large'])
      .nullable()
      .optional()
      .describe(
        'How much judgment and context the Brief needs; routing refuses models that cannot take this size.'
      ),
    dataLevel: dataLevelSchema
      .nullable()
      .optional()
      .describe(
        "Sensitivity of the data the Brief touches (public, internal, confidential or restricted). The project's execution rules may limit which workers can take it."
      ),
    parentBriefId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('The larger Brief this Brief implements part of.'),
    parentSections: z
      .array(z.string().trim().min(1).max(200))
      .max(20)
      .optional()
      .describe(
        'Headings of the parent Brief sections this Brief implements, exactly as written in the parent.'
      ),
    executionId: deliveryExecutionField,
  })
  .strict()
export const briefsDeleteSchema = z
  .object({
    brief: deliveryRunRef('The Brief ID.'),
  })
  .strict()
export const briefContextSchema = z
  .object({
    brief: deliveryRunRef('Brief id from your prompt or PROJECTS_BRIEF_ID.'),
    correction: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'The Correction you were asked to carry out, when your prompt names one next to the Brief. Without it you receive no correction context.'
      ),
  })
  .strict()

const decisionScopeMessage = 'Provide at least one of run, plan or phase.'
const hasDecisionScope = (value: {
  run?: string
  plan?: string | null
  phase?: string | null
}) => Boolean(value.run || value.plan || value.phase)

const listDecisionScopeMessage =
  'Provide at least one of run, plan, phase or project.'
const hasListDecisionScope = (value: {
  run?: string
  plan?: string | null
  phase?: string | null
  project?: string | null
}) => Boolean(value.run || value.plan || value.phase || value.project)

const decisionAlternativeItemSchema = z.object({
  option: z.string().trim().min(1).max(500),
  reason: z.string().trim().min(1).max(5000),
})

export const decisionsListSchema = z
  .object({
    run: deliveryRunRef('The Run ID.').optional(),
    plan: deliveryRunRef(
      'The Plan ID; lists Decisions scoped to the Plan.'
    ).optional(),
    phase: deliveryRunRef(
      'The Plan phase ID; lists Decisions scoped to the phase.'
    ).optional(),
    project: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Project id or key; lists every Decision in the project.'),
    status: z
      .array(deliveryDecisionStatuses)
      .optional()
      .describe(
        'Only Decisions with these statuses; project lists default to all.'
      ),
  })
  .strict()
  .refine(hasListDecisionScope, { message: listDecisionScopeMessage })

export const decisionsCreateSchema = z
  .object({
    run: deliveryRunRef(
      'The Run ID. Omit for a Plan- or phase-scoped Decision.'
    ).optional(),
    title: z.string().trim().min(1).max(300).describe('Decision title.'),
    kind: z
      .enum(['decision', 'deviation', 'constraint', 'assumption'])
      .optional()
      .describe(
        'Whether this records a decision, plan deviation, constraint, or assumption.'
      ),
    contextMarkdown: z
      .string()
      .trim()
      .max(50000)
      .optional()
      .describe(
        'The problem, evidence and constraints that made this choice necessary.'
      ),
    decisionMarkdown: z
      .string()
      .trim()
      .min(1)
      .max(50000)
      .describe('What was chosen, stated so it can be checked.'),
    rationaleMarkdown: z
      .string()
      .max(50000)
      .optional()
      .describe('Why this option over the alternatives.'),
    alternatives: z
      .array(decisionAlternativeItemSchema)
      .max(20)
      .optional()
      .describe('Options you rejected, each with the reason.'),
    consequencesMarkdown: z
      .string()
      .trim()
      .max(50000)
      .optional()
      .describe('What follows from this choice, including costs and limits.'),
    references: z
      .array(decisionReferenceInputSchema)
      .max(50)
      .optional()
      .describe(
        'Records and code this Decision governs or relates to; see decision_references_update.'
      ),
    stepId: deliveryStepIdField('Step this decision belongs to.'),
    plan: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Plan this decision belongs to. With no run, the Decision is Plan-scoped.'
      ),
    phase: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Plan phase this decision belongs to. With no run, the Decision is phase-scoped.'
      ),
    status: deliveryStatusField(
      deliveryDecisionStatuses,
      'Initial decision status.'
    ),
    executionId: deliveryExecutionField,
  })
  .strict()
  .refine(hasDecisionScope, { message: decisionScopeMessage })

export const decisionsGetSchema = z
  .object({
    decision: deliveryRunRef('The implementation decision ID.'),
  })
  .strict()

export const decisionsUpdateSchema = z
  .object({
    decision: deliveryRunRef('The implementation decision ID.'),
    title: deliveryTitleField('New decision title.'),
    contextMarkdown: z
      .string()
      .trim()
      .max(50000)
      .optional()
      .describe(
        'The problem, evidence and constraints that made this choice necessary.'
      ),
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
    alternatives: z
      .array(decisionAlternativeItemSchema)
      .max(20)
      .optional()
      .describe('Options you rejected, each with the reason.'),
    consequencesMarkdown: z
      .string()
      .trim()
      .max(50000)
      .optional()
      .describe('What follows from this choice, including costs and limits.'),
    revisionNote: z
      .string()
      .trim()
      .max(500)
      .optional()
      .describe('What this edit changed, shown in the Decision history.'),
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
    executionId: deliveryExecutionField,
  })
  .strict()

export const decisionReferencesUpdateSchema = z
  .object({
    decision: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Decision id, or a plan-scoped number such as D04 together with plan.'
      ),
    plan: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Plan id or key, required when decision is a number such as D04.'
      ),
    add: z
      .array(decisionReferenceInputSchema)
      .max(50)
      .optional()
      .describe(
        'Links to add. targetType is plan, plan-document, phase, brief, issue, goal, doc, software-entity, code-path, pull-request or decision. For code-path, targetId is "<repository id>:<path glob>".'
      ),
    remove: z
      .array(decisionReferenceRemoveSchema)
      .max(50)
      .optional()
      .describe('Links to remove.'),
  })
  .strict()

export const decisionReferencesListSchema = z
  .object({
    decision: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Decision id, or a plan-scoped number such as D04 together with plan.'
      ),
    plan: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Plan id or key, required when decision is a number such as D04.'
      ),
    targetType: decisionTargetTypeSchema
      .optional()
      .describe('Target type, for example doc, issue, or code-path.'),
    targetId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Target id, or "<repository id>:<path glob>".'),
    relation: decisionRelationSchema
      .optional()
      .describe('Only links with this relation.'),
  })
  .strict()
  .refine((val) => Boolean(val.decision || (val.targetType && val.targetId)), {
    message: 'Provide either decision, or both targetType and targetId.',
  })

export const decisionHistorySchema = z
  .object({
    decision: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Decision id, or a plan-scoped number such as D04 together with plan.'
      ),
    plan: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Plan id or key, required when decision is a number such as D04.'
      ),
  })
  .strict()

export const decisionImpactGetSchema = z
  .object({
    decision: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Decision id, or a plan-scoped number such as D04 together with plan.'
      ),
    plan: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Plan id or key, required when decision is a number such as D04.'
      ),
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

const deliveryReportKinds = executionReportKindSchema
const deliveryReportStatuses = z.enum(['partial', 'final', 'superseded'])
const deliveryReportLifecycleStatuses = z.enum(['partial', 'final'])

const deliveryOptionalText = (description: string, max: number) =>
  z.string().trim().min(1).max(max).optional().describe(description)

export const executionCreateSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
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
    usage: executionUsageInputSchema
      .nullable()
      .optional()
      .describe(
        'Reported cumulative execution usage. Omitted metrics preserve prior values; calculated costs are owned by Projects.'
      ),
    startedAt: timestampSchema.describe('Execution start time.'),
  })
  .strict()
export const executionUpdateSchema = z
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
    usage: executionUsageInputSchema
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
export const executionReportSchema = z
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
    reportResult: deliveryStatusField(
      deliveryReportResults,
      'Result: completed, partial (keeps running), or failed (marks failed).'
    ),
    status: deliveryStatusField(
      deliveryExecutionStatuses,
      'Explicit status override for the report.'
    ),
  })
  .strict()
export const executionReportsListSchema = z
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
    runId: deliveryRunRef('Filter by Run.').optional(),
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
    result: deliveryStatusField(
      deliveryReportResults,
      'Filter by Report result.'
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
export const executionReportGetSchema = z
  .object({
    report: deliveryRunRef('The execution report ID.'),
  })
  .strict()
export const executionReportSubmitSchema = z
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
      .describe('Partial (default) or final. Final requires a result.'),
    result: deliveryStatusField(
      deliveryReportResults,
      'Report result. Required when status is final.'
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

export const verificationCreateSchema = z
  .object({
    run: deliveryRunRef('The Run ID.'),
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
    fingerprint: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Verification workspace and command fingerprint.'),
    machineId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Machine identifier where the verification ran.'),
    exitCode: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe('Process exit code produced by the check.'),
    startedAt: nullableTimestampSchema.describe(
      'Verification check start time.'
    ),
    finishedAt: nullableTimestampSchema.describe(
      'Verification check finish time.'
    ),
    toolchain: verificationToolchainSchema
      .nullable()
      .optional()
      .describe('Toolchain versions and platform recorded for the check.'),
    outputDigest: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('Content digest of verification command output.'),
  })
  .strict()
export const verificationUpdateSchema = z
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
    executionId: deliveryExecutionField,
    fingerprint: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New verification fingerprint, or null to clear it.'),
    machineId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New machine identifier, or null to clear it.'),
    exitCode: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe('New process exit code, or null to clear it.'),
    startedAt: nullableTimestampSchema.describe(
      'New verification start time, or null to clear it.'
    ),
    finishedAt: nullableTimestampSchema.describe(
      'New verification finish time, or null to clear it.'
    ),
    toolchain: verificationToolchainSchema
      .nullable()
      .optional()
      .describe('New toolchain metadata, or null to clear it.'),
    outputDigest: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional()
      .describe('New verification output digest, or null to clear it.'),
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
    executionId: deliveryExecutionField,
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
    executionId: deliveryExecutionField,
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
export const runsListOutputSchema = z.object({
  runs: z.array(runPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
  nextStartingAfter: z.string().nullable(),
})
export const runOutputSchema = z.object({
  run: runPayloadSchema,
  finalization: runPayloadSchema.shape.finalization,
  execution: runPayloadSchema.shape.finalization.unwrap().shape.execution,
  issue: z
    .object({
      id: z.string(),
      status: z.string().nullable(),
      category: z.string().nullable().optional(),
    })
    .optional(),
})
export const runContextOutputSchema = z.object({
  context: runContextPayloadSchema,
})
export const runTasksListOutputSchema = z.object({
  tasks: z.array(runTaskPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const runTaskOutputSchema = z.object({
  task: runTaskPayloadSchema,
})
export const developmentPolicyOutputSchema = z.object({
  policy: developmentTrackingPolicyPayloadSchema.omit({
    transcriptCapture: true,
    traceCapture: true,
    captureMainAgent: true,
    captureSubagents: true,
    transcriptRetentionDays: true,
    traceRetentionDays: true,
    captureToolPayloads: true,
  }),
})
export const runHandoffOutputSchema = z.object({
  handoff: runHandoffPayloadSchema,
})
export const issuePlanOutputSchema = z.object({
  plan: issuePlanPayloadSchema.optional(),
  dryRun: planDryRunSchema.optional(),
})
export const issuePlansHistoryOutputSchema = z.object({
  revisions: z.array(issuePlanRevisionPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const runStepsListOutputSchema = z.object({
  steps: z.array(runStepPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const runStepOutputSchema = z.object({
  step: runStepPayloadSchema,
})
export const runStepDeletedOutputSchema = z.object({
  step: deletedPayloadSchema,
})
export const briefsListOutputSchema = z.object({
  briefs: z.array(briefPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const briefOutputSchema = z.object({
  brief: briefPayloadSchema,
})
export const briefDeletedOutputSchema = z.object({
  brief: deletedPayloadSchema,
})
export const briefContextOutputSchema = z.object({
  briefContext: briefContextPayloadSchema,
  attempt: z.number().int().positive().optional(),
  attempts: briefContextPayloadSchema.shape.attempts,
})
export const decisionsListOutputSchema = z.object({
  decisions: z.array(decisionPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const decisionOutputSchema = z.object({
  decision: decisionPayloadSchema,
})
export const decisionReferencesOutputSchema = z.object({
  references: z.array(decisionReferencePayloadSchema),
  referencedBy: z.array(decisionReferencePayloadSchema),
})
export const decisionReferencesListOutputSchema = z.object({
  references: z.array(decisionReferencePayloadSchema).optional(),
  referencedBy: z.array(decisionReferencePayloadSchema).optional(),
  decisions: z.array(decisionPayloadSchema).optional(),
})
export const decisionHistoryOutputSchema = z.object({
  history: decisionHistoryPayloadSchema,
})
export const decisionImpactOutputSchema = z.object({
  impact: decisionImpactPayloadSchema,
})
export const executionOutputSchema = z.object({
  execution: executionPayloadSchema,
})
export const executionContextSchema = z
  .object({
    execution: deliveryRunRef(
      'The execution ID to load context for. Defaults to the calling execution; non-orchestrators may only load their own.'
    ).optional(),
  })
  .strict()
export const executionContextOutputSchema = z.object({
  context: z.object({
    execution: executionPayloadSchema,
    run: runPayloadSchema,
    issue: issueSchema,
    brief: briefPayloadSchema.nullable(),
    step: runStepPayloadSchema.nullable(),
    parentExecution: executionPayloadSchema.nullable(),
    allowedCapabilities: z.array(z.string()),
    reportingExpectations: z.object({
      progress: z.string(),
      completion: z.string(),
    }),
  }),
})
export const executionReportOutputSchema = z.object({
  report: executionReportPayloadSchema,
})
export const executionReportsListOutputSchema = z.object({
  reports: z.array(executionReportSummaryPayloadSchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})
export const verificationOutputSchema = z.object({
  check: verificationPayloadSchema,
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

export const codeAttributionGetSchema = z
  .strictObject({
    repository: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Repository id; required with path.'),
    path: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .optional()
      .describe('File path relative to the repository root.'),
    execution: z.string().trim().min(1).optional().describe('Execution id.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe('Maximum entries; default 50.'),
  })
  .refine(
    (args) => {
      const isPath = Boolean(args.repository && args.path && !args.execution)
      const isExec = Boolean(args.execution && !args.repository && !args.path)
      return isPath || isExec
    },
    {
      message:
        'Query must specify either execution, or both repository and path.',
    }
  )

export const codeAttributionGetOutputSchema = z.object({
  items: z.array(z.record(z.string(), z.unknown())).optional(),
  execution: z.record(z.string(), z.unknown()).optional(),
  brief: z.record(z.string(), z.unknown()).nullable().optional(),
  run: z.record(z.string(), z.unknown()).nullable().optional(),
  change: z.record(z.string(), z.unknown()).nullable().optional(),
  truncated: z.boolean().optional(),
  paths: z.array(z.record(z.string(), z.unknown())).optional(),
  commits: z.array(z.record(z.string(), z.unknown())).optional(),
})

export type RepositoriesListArgs = z.infer<typeof repositoriesListSchema>
export type RepositoriesCreateArgs = z.infer<typeof repositoriesCreateSchema>
export type RepositoriesGetArgs = z.infer<typeof repositoriesGetSchema>
export type RepositoriesUpdateArgs = z.infer<typeof repositoriesUpdateSchema>
export type RunsListArgs = z.infer<typeof runsListSchema>
export type RunsCreateArgs = z.infer<typeof runsCreateSchema>
export type RunsGetArgs = z.infer<typeof runsGetSchema>
export type RunsUpdateArgs = z.infer<typeof runsUpdateSchema>
export type RunsCompleteArgs = z.infer<typeof runsCompleteSchema>
export type RunContextArgs = z.infer<typeof runContextSchema>
export type RunHandoffArgs = z.infer<typeof runHandoffSchema>
export type RunStepsListArgs = z.infer<typeof runStepsListSchema>
export type RunStepsCreateArgs = z.infer<typeof runStepsCreateSchema>
export type RunStepsGetArgs = z.infer<typeof runStepsGetSchema>
export type RunStepsUpdateArgs = z.infer<typeof runStepsUpdateSchema>
export type RunStepsDeleteArgs = z.infer<typeof runStepsDeleteSchema>
export type BriefsListArgs = z.infer<typeof briefsListSchema>
export type BriefsCreateArgs = z.infer<typeof briefsCreateSchema>
export type BriefsGetArgs = z.infer<typeof briefsGetSchema>
export type BriefsUpdateArgs = z.infer<typeof briefsUpdateSchema>
export type BriefsDeleteArgs = z.infer<typeof briefsDeleteSchema>
export type BriefContextArgs = z.infer<typeof briefContextSchema>
export type DecisionsListArgs = z.infer<typeof decisionsListSchema>
export type DecisionsCreateArgs = z.infer<typeof decisionsCreateSchema>
export type DecisionsGetArgs = z.infer<typeof decisionsGetSchema>
export type DecisionsUpdateArgs = z.infer<typeof decisionsUpdateSchema>
export type DecisionReferencesUpdateArgs = z.infer<
  typeof decisionReferencesUpdateSchema
>
export type DecisionReferencesListArgs = z.infer<
  typeof decisionReferencesListSchema
>
export type DecisionHistoryArgs = z.infer<typeof decisionHistorySchema>
export type DecisionImpactGetArgs = z.infer<typeof decisionImpactGetSchema>
export type ExecutionCreateArgs = z.infer<typeof executionCreateSchema>
export type ExecutionUpdateArgs = z.infer<typeof executionUpdateSchema>
export type ExecutionReportArgs = z.infer<typeof executionReportSchema>
export type VerificationCreateArgs = z.infer<typeof verificationCreateSchema>
export type VerificationUpdateArgs = z.infer<typeof verificationUpdateSchema>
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
export type CodeAttributionGetArgs = z.infer<typeof codeAttributionGetSchema>

import {
  comparisonModeSchema,
  granularitySchema,
  metricScopeSchema,
  metricWindowSchema,
} from '@876/projects/metrics'
import {
  planContentPatchSchema,
  planDryRunSchema,
  briefKindSchema,
  decisionCategorySchema,
  executionReportKindSchema,
  developmentLinkSchema,
  finalTaskResolutionSchema,
  finalizationWaiverSchema,
  manualProjectIdentitySchema,
  projectIdentityObservationSchema,
  projectLogoUploadSchema,
  repositoryRootPathSchema,
  budgetVarianceReportSchema,
  commentSchema,
  customModuleFieldSchema,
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
  issueDependencySatisfiedWhenSchema,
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
  deliveryReportSchema,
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
  aiCatalogDeveloperDetailSchema,
  aiCatalogDeveloperSummarySchema,
  aiCatalogFamilyDetailSchema,
  aiCatalogFamilySummarySchema,
  aiCatalogSearchCapabilitySchema,
  aiCatalogSearchListSchema,
  aiModelSchema,
  aiHarnessSchema,
  resolvedAiAttributionSchema,
  verificationToolchainSchema,
  releaseChannelSchema,
  releaseStatusSchema,
  releaseSchema,
  releaseUnitListSchema,
  releaseUnitStatusSchema,
  changeEntrySchema,
  deploymentSchema,
  releaseImpactSchema,
  coordinatedGoalSchema,
  releaseCompareSchema,
  shippedReportSchema,
  releaseDetailSchema,
  rollbackResultSchema,
  releaseNoteViewSchema,
  releaseNotesContextSchema,
  releaseWithNotesWarningsSchema,
  runListItemSchema,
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

const trimmedString = z.string().trim().min(1)

const stringOrArrayFilter = (description: string) =>
  z
    .union([trimmedString, z.array(trimmedString)])
    .optional()
    .describe(description)

const enumOrArrayFilter = <T extends z.ZodTypeAny>(
  schema: T,
  description: string
) =>
  z
    .union([schema, z.array(schema)])
    .optional()
    .describe(description)

const boundedLimit = (max: number, defaultValue: number, item = 'items') =>
  z
    .number()
    .int()
    .min(1)
    .max(max)
    .optional()
    .describe(`Max ${item} (1-${max}, default: ${defaultValue}).`)

/**
 * Custom-field value payload input schema.
 */
export const customFieldValueArgsSchema = z
  .object({
    fieldId: trimmedString.describe('Custom-field ID (cf_...).'),
    value: z
      .union([
        z.string(),
        z.number().int(),
        z.boolean(),
        z.array(trimmedString),
        z.null(),
      ])
      .describe('Typed value matching the custom-field type.'),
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
    defaultDependencySatisfiedWhen: z
      .enum(['completed', 'merged', 'deployed', 'accepted'])
      .optional()
      .describe(
        'What releases a new dependency in this project when none is given: completed (default), merged, deployed or accepted. Existing dependencies keep their own rule.'
      ),
    defaultWorkItemTypeId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'Optional configured work item type ID to use when an issue in this project omits typeKey. Use projects_read resource work_item_type action list to discover valid IDs.'
      ),
  })
  .strict()

export const projectUpdateSchema = z
  .object({
    archived: z
      .boolean()
      .optional()
      .describe(
        'Archive (true) or restore (false); this never deletes records.'
      ),
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe('Expected Project revision; required for archive and restore.'),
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
    logo: projectLogoUploadSchema
      .nullable()
      .optional()
      .describe(
        'Project logo as base64 PNG, WebP or SVG up to 256 KB. Pass null to remove it.'
      ),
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
    defaultDependencySatisfiedWhen: z
      .enum(['completed', 'merged', 'deployed', 'accepted'])
      .optional()
      .describe(
        'What releases a new dependency in this project when none is given: completed (default), merged, deployed or accepted. Existing dependencies keep their own rule.'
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
        'Configured work item type ID to make the project default. Pass null to clear it; use projects_read resource work_item_type action list to discover valid IDs.'
      ),
  })
  .strict()
  .refine(
    (input) =>
      input.archived === undefined || input.expectedRevision !== undefined,
    {
      path: ['expectedRevision'],
      message:
        'Read the Project first and include its current revision when archiving or restoring.',
    }
  )

export const issuesListSchema = z
  .object({
    project: trimmedString
      .optional()
      .describe('Filter by project ID or key (e.g. CONSOLE).'),
    goal: trimmedString.optional().describe('Filter by Goal database ID.'),
    status: enumOrArrayFilter(
      workflowStateKeySchema,
      'Filter by configured workflow-state key or array. Call projects_read resource workflow_state action list first.'
    ),
    priority: enumOrArrayFilter(
      issuePrioritySchema,
      'Priority filter (single or array).'
    ),
    workKind: enumOrArrayFilter(
      workKindSchema,
      'Work kind filter (single or array).'
    ),
    assignee: trimmedString.optional().describe('Assignee user ID filter.'),
    label: stringOrArrayFilter('Label name or ID filter (single or array).'),
    parent: trimmedString
      .optional()
      .describe('Parent issue ID or identifier filter.'),
    q: trimmedString
      .optional()
      .describe('Search title, identifier, or description.'),
    updatedSince: timestampSchema.describe(
      'Updated since (Unix seconds or ISO-8601).'
    ),
    order: issueOrderSchema
      .optional()
      .describe('Sort order (default: updated).'),
    limit: boundedLimit(100, 25, 'issues'),
    startingAfter: trimmedString
      .optional()
      .describe(
        'Issue ID cursor from a previous page; returns issues after it.'
      ),
  })
  .strict()

export const issueGetSchema = z
  .object({
    issue: trimmedString.describe(
      'Issue ID (iss_...) or identifier (e.g. CONSOLE-12).'
    ),
    includeComments: z
      .boolean()
      .optional()
      .describe('Include comment thread (default: true).'),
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
    ref: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional endpoint issue ID or identifier; defaults to successorIssueId.'
      ),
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
    satisfiedWhen: issueDependencySatisfiedWhenSchema
      .optional()
      .describe(
        'What releases the successor: completed (the predecessor is done, the default), merged (a linked pull request is merged), deployed (a deployment is recorded) or accepted (an Execution on the predecessor is accepted).'
      ),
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

const issueSummaryField = trimmedString
  .max(280)
  .nullable()
  .optional()
  .describe('Plain-language summary (<=280 chars).')

export const issueCreateSchema = z
  .object({
    titleSource: z
      .enum(['user', 'agent', 'import'])
      .optional()
      .describe('Title provenance; user titles skip style warnings.'),
    title: trimmedString.describe('Issue title.'),
    summary: issueSummaryField,
    templateId: trimmedString
      .optional()
      .describe(
        'Template ID for defaults and sub-issues; explicit fields override.'
      ),
    project: trimmedString
      .optional()
      .describe('Project ID or key (e.g. CONSOLE).'),
    teamId: trimmedString
      .optional()
      .describe('Team ID (including projectless triage).'),
    description: z.string().trim().optional().describe('Markdown description.'),
    status: workflowStateKeySchema
      .optional()
      .describe(
        'Workflow-state key (see projects_read resource workflow_state action list); omit for default.'
      ),
    typeKey: trimmedString
      .optional()
      .describe(
        'Work item type key (see projects_read resource work_item_type action list); omit for default.'
      ),
    workKind: workKindSchema
      .optional()
      .describe(
        'Task/Subtask engineering intent; omit if uncertain, do not invent.'
      ),
    goalId: trimmedString
      .optional()
      .describe(
        'Goal ID in target project (see projects_read resource goal action list).'
      ),
    customFields: z
      .array(customFieldValueArgsSchema)
      .optional()
      .describe('Custom-field values (type-validated by API).'),
    priority: issuePrioritySchema
      .optional()
      .describe('Priority (default: none).'),
    assigneeUserId: trimmedString.optional().describe('Assignee user ID.'),
    parentIssue: trimmedString
      .optional()
      .describe('Parent issue ID or key for sub-issues.'),
    estimate: z
      .number()
      .int()
      .min(0)
      .max(100)
      .optional()
      .describe('Effort estimate points (0-100).'),
    plannedDurationMinutes: z
      .number()
      .int()
      .min(0)
      .nullable()
      .optional()
      .describe('Planned duration in minutes; null clears it.'),
    percentComplete: z
      .number()
      .int()
      .min(0)
      .max(100)
      .nullable()
      .optional()
      .describe(
        'Manually reported Issue progress from 0 to 100; null clears it.'
      ),
    dueDate: timestampSchema.describe('Due date (Unix seconds or ISO-8601).'),
    labels: z.array(trimmedString).optional().describe('Label names or IDs.'),
  })
  .strict()

export const issueUpdateSchema = z
  .object({
    issue: trimmedString.describe(
      'Issue ID (iss_...) or identifier (e.g. CONSOLE-12).'
    ),
    title: trimmedString.optional().describe('Updated title.'),
    summary: issueSummaryField,
    project: trimmedString.optional().describe('Target project ID or key.'),
    description: z
      .string()
      .trim()
      .nullable()
      .optional()
      .describe('Updated Markdown description (null to clear).'),
    status: workflowStateKeySchema
      .optional()
      .describe(
        'Workflow-state key (see projects_read resource workflow_state action list).'
      ),
    typeKey: trimmedString
      .optional()
      .describe(
        'Work item type key (see projects_read resource work_item_type action list).'
      ),
    workKind: workKindSchema
      .nullable()
      .optional()
      .describe('Updated Task/Subtask intent (null to clear; do not invent).'),
    goalId: trimmedString
      .nullable()
      .optional()
      .describe('Goal ID in target project (JSON null to clear, not "null").'),
    customFields: z
      .array(customFieldValueArgsSchema)
      .optional()
      .describe(
        'Set or clear Issue custom field values; find IDs with custom_field.list, and pass null to clear an existing value. The resulting work item type controls which fields apply.'
      ),
    priority: issuePrioritySchema.optional().describe('Updated priority.'),
    assigneeUserId: trimmedString
      .nullable()
      .optional()
      .describe('Updated assignee user ID (null to clear).'),
    parentIssue: trimmedString
      .nullable()
      .optional()
      .describe('Updated parent issue ID/key (null to clear).'),
    estimate: z
      .number()
      .int()
      .min(0)
      .max(100)
      .nullable()
      .optional()
      .describe('Updated estimate points (0-100, null to clear).'),
    plannedDurationMinutes: z
      .number()
      .int()
      .min(0)
      .nullable()
      .optional()
      .describe('Planned duration in minutes; null clears it.'),
    percentComplete: z
      .number()
      .int()
      .min(0)
      .max(100)
      .nullable()
      .optional()
      .describe(
        'Manually reported Issue progress from 0 to 100; null clears it.'
      ),
    dueDate: nullableTimestampSchema.describe(
      'Updated due date (Unix seconds, ISO-8601, or null).'
    ),
    labels: z
      .array(trimmedString)
      .optional()
      .describe('Replacement label names or IDs.'),
    introducedInReleaseId: trimmedString
      .nullable()
      .optional()
      // TODO(guidance): Parameter description for introducedInReleaseId has no copy in guidance/mcp-tools.md.
      .describe(
        'Optional Release ID that introduced this regression bug (null to clear).'
      ),
    expectedRevision: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        'Expected revision for optimistic concurrency (409 on mismatch).'
      ),
  })
  .strict()

export const issueCommentSchema = z
  .object({
    issue: trimmedString.describe('Issue ID or identifier (e.g. CONSOLE-12).'),
    body: trimmedString.optional().describe('Markdown comment body.'),
    contentFormat: z
      .enum(['markdown', 'richdoc'])
      .optional()
      .describe('Format; use "richdoc" with content.'),
    content: z
      .unknown()
      .optional()
      .describe('RichDoc JSON (requires contentFormat "richdoc"; omit body).'),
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

const labelIdSchema = z.string().trim().min(1).describe('The label ID.')

export const labelUpdateSchema = z
  .strictObject({
    labelId: labelIdSchema,
    name: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .optional()
      .describe('New display name of the label.'),
    color: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('New hex color, such as #3b82f6.'),
    description: z
      .string()
      .trim()
      .nullable()
      .optional()
      .describe('New description; null clears it.'),
    parentId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('Label group ID; null takes the label out of its group.'),
    isGroup: z
      .boolean()
      .optional()
      .describe('Whether the label is a group that holds child labels.'),
  })
  .refine(
    ({ name, color, description, parentId, isGroup }) =>
      [name, color, description, parentId, isGroup].some(
        (value) => value !== undefined
      ),
    { message: 'Provide at least one label field to update.' }
  )

export const labelDeleteSchema = z.strictObject({ labelId: labelIdSchema })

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

export const workItemTypeCreateSchema = z.strictObject({
  key: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .describe('A lowercase key with hyphens, unique in the workspace.'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('The name people see on the type.'),
  iconKey: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('Key of the icon shown with the type.'),
  color: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .describe('Color shown with the type, such as #3b82f6.'),
  hierarchyLevel: z
    .number()
    .int()
    .min(0)
    .max(2)
    .optional()
    .describe('Level in the work hierarchy, from 0 to 2.'),
  description: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('What the type is for; null clears it.'),
  isDefault: z
    .boolean()
    .optional()
    .describe('Whether new Issues get this type.'),
  position: z
    .number()
    .int()
    .optional()
    .describe('Where the type sorts among the other types.'),
})

export const workItemTypeUpdateSchema = z
  .strictObject({
    ...workItemTypeCreateSchema.omit({ key: true }).partial().shape,
    typeId: z.string().trim().min(1).describe('Work item type ID to change.'),
  })
  .refine(
    ({ typeId: _id, ...fields }) =>
      Object.values(fields).some((value) => value !== undefined),
    'Provide at least one work item type field.'
  )

export const workItemTypeArchiveSchema = z.strictObject({
  typeId: z.string().trim().min(1).describe('Work item type ID to archive.'),
})

export const workItemTypeOutputSchema = z.object({
  workItemType: workItemTypeSchema,
})
export const workItemTypeArchiveOutputSchema = z.object({
  archived: deletedPayloadSchema,
})

export const metricListSchema = z.object({}).strict()

export const metricGetSchema = z
  .object({
    keys: z
      .array(z.string().trim().min(1))
      .min(1)
      .max(12)
      .describe(
        'Metric keys from metric.list, passed as refs. Between 1 and 12 keys.'
      ),
    scope: metricScopeSchema.describe(
      'What to measure: the whole organization ({ type: "organization" }), or a project, goal, team or user with its id ({ type: "project", id }).'
    ),
    window: metricWindowSchema
      .describe(
        'The time window, applied to every key in the call. Omit it to use each metric default.'
      )
      .optional(),
    compare: comparisonModeSchema
      .optional()
      .describe('What to compare the window with.'),
    granularity: z
      .union([granularitySchema, z.literal('auto')])
      .optional()
      .describe(
        'Size of each step in the series; auto picks one for the window.'
      ),
    breakdown: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Dimension to split the result by, from metric.list.'),
  })
  .strict()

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

export const workflowStateCreateSchema = z.strictObject({
  key: z
    .string()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .describe('A lowercase key with hyphens, unique in the workspace.'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('The name people see on the state.'),
  category: z
    .enum([
      'triage',
      'backlog',
      'unstarted',
      'started',
      'completed',
      'canceled',
    ])
    .describe('The stage of work the state belongs to.'),
  color: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .describe('Color shown with the state, such as #3b82f6.'),
  description: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('What the state means; null clears it.'),
  isDefault: z
    .boolean()
    .optional()
    .describe('Whether it is the default state of its category.'),
  position: z
    .number()
    .int()
    .optional()
    .describe('Where the state sorts among the other states.'),
})

export const workflowStateUpdateSchema = z
  .strictObject({
    ...workflowStateCreateSchema.omit({ key: true }).partial().shape,
    stateId: z.string().trim().min(1).describe('Workflow state ID to change.'),
  })
  .refine(
    ({ stateId: _id, ...fields }) =>
      Object.values(fields).some((value) => value !== undefined),
    'Provide at least one workflow state field.'
  )

export const workflowStateReorderSchema = z.strictObject({
  stateIds: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(100)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'State IDs must be unique.'
    )
    .describe('Every workflow state ID in the new order.'),
})

export const workflowStateArchiveSchema = z.strictObject({
  stateId: z.string().trim().min(1).describe('Workflow state ID to archive.'),
})

export const workflowStateOutputSchema = z.object({
  workflowState: workflowStateSchema,
})
export const workflowStateArchiveOutputSchema = z.object({
  archived: deletedPayloadSchema,
})

export const goalsListSchema = z
  .object({
    q: trimmedString.max(200).optional().describe('Text to search Goals for.'),
    projectId: trimmedString
      .optional()
      .describe('Scope to project ID; omit for org-wide.'),
    status: z
      .enum(['open', 'completed', 'canceled'])
      .optional()
      .describe('Goal status filter.'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe('Maximum Goals to return (1-50).'),
    after: trimmedString
      .optional()
      .describe('Goal ID cursor from a previous page.'),
  })
  .strict()

export const goalGetSchema = z
  .object({
    goal: trimmedString.describe('Goal ID or key.'),
    membersStartingAfter: trimmedString
      .optional()
      .describe('Cursor for next page of member issues.'),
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

const cycleEditableFields = {
  projectId: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe('Project ID the cycle belongs to; null makes it workspace-wide.'),
  name: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('Display name of the cycle.'),
  description: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('What the cycle covers; null clears it.'),
  focus: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('The main aim of the cycle; null clears it.'),
  startsAt: z.number().int().describe('Cycle start as Unix seconds.'),
  endsAt: z.number().int().describe('Cycle end as Unix seconds.'),
}

const cycleRangeError = {
  message: 'The cycle end must be after its start.',
  path: ['endsAt'],
}

export const cycleCreateSchema = z
  .strictObject(cycleEditableFields)
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, cycleRangeError)

export const cycleUpdateSchema = z
  .strictObject({
    ...z.strictObject(cycleEditableFields).partial().shape,
    completedAt: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe(
        'When the cycle was completed, as Unix seconds; null clears it.'
      ),
    cycle: cycleGetSchema.shape.cycle,
  })
  .refine(
    ({ cycle: _cycle, ...fields }) =>
      Object.values(fields).some((value) => value !== undefined),
    { message: 'Provide at least one cycle field to update.' }
  )
  .refine(
    ({ startsAt, endsAt }) =>
      startsAt === undefined || endsAt === undefined || endsAt > startsAt,
    cycleRangeError
  )

export const cycleDeleteOutputSchema = z.object({
  deleted: deletedPayloadSchema,
})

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

const customEntityId = z.string().trim().min(1)
const customEntityKey = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

export const customModuleCreateSchema = z
  .strictObject({
    scope: z
      .enum(['org', 'project'])
      .describe('org for a workspace module, project for one project.'),
    projectId: customEntityId
      .nullable()
      .optional()
      .describe('Project ID; required when scope is project.'),
    key: customEntityKey.describe(
      'A lowercase key with hyphens for the module.'
    ),
    singularName: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .describe('Name of one record, such as Asset.'),
    pluralName: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .describe('Name of the list of records, such as Assets.'),
    icon: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .nullable()
      .optional()
      .describe('Key of the icon shown with the module.'),
    restrictedToRoleKeys: z
      .array(z.string().trim().min(1).max(80))
      .max(50)
      .optional()
      .describe('Role keys that may use the module; omit for every role.'),
  })
  .refine(
    ({ scope, projectId }) => (scope === 'project') === Boolean(projectId),
    {
      path: ['projectId'],
      message:
        'Project scope requires a project ID; organization scope does not accept one.',
    }
  )

export const customModuleFieldsListSchema = z.strictObject({
  module: customEntityId.describe('Custom module ID.'),
})

export const customModuleFieldCreateSchema =
  customModuleFieldsListSchema.extend({
    key: customEntityKey.describe(
      'A lowercase key with hyphens, unique in the module.'
    ),
    label: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe('The name people see on the field.'),
    fieldType: z
      .enum([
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
      .describe('The kind of value the field holds.'),
    options: z
      .array(
        z.strictObject({
          key: customEntityKey,
          label: z.string().trim().min(1).max(100),
        })
      )
      .optional()
      .describe('The choices of a select or multi-select field.'),
    required: z
      .boolean()
      .optional()
      .describe('Whether a record must have a value for the field.'),
    position: z
      .number()
      .int()
      .optional()
      .describe('Where the field sorts among the other fields.'),
  })

const customRecordChangeFields = z.strictObject({
  title: z.string().trim().min(1).max(300).describe('Title of the record.'),
  statusKey: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .optional()
    .describe('Status key from the module.'),
  projectId: customEntityId
    .nullable()
    .optional()
    .describe('Project ID the record belongs to; null for none.'),
  fields: z
    .array(
      z.strictObject({
        key: customEntityKey,
        value: z.union([
          z.string(),
          z.number(),
          z.boolean(),
          z.array(z.string()),
          z.null(),
        ]),
      })
    )
    .max(100)
    .optional()
    .describe('Field values, each with the field key and its value.'),
})

export const customRecordCreateSchema = customRecordChangeFields.extend({
  module: customEntityId.describe('Custom module ID.'),
})

export const customRecordUpdateSchema = customRecordChangeFields
  .partial()
  .extend({
    module: customEntityId.describe('Custom module ID.'),
    record: customEntityId.describe('Custom record ID.'),
  })
  .refine(
    ({ module: _module, record: _record, ...data }) =>
      Object.values(data).some((value) => value !== undefined),
    'Provide at least one custom record field to update.'
  )

export const customModuleCreateOutputSchema = z.object({
  module: customModuleSchema,
})
export const customModuleFieldCreateOutputSchema = z.object({
  field: customModuleFieldSchema,
})
export const customModuleFieldsListOutputSchema = z.object({
  fields: z.array(customModuleFieldSchema),
})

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
  nextCursor: z.string().nullable().optional(),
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
      'Resume cursor for the remaining comments; pass as startingAfter to projects_read resource issue_comment action list.'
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

export const labelDeleteOutputSchema = z.object({
  deleted: deletedPayloadSchema,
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
  nextCursor: z.string().nullable(),
})

export const goalGetOutputSchema = z.object({
  goal: goalDetailSchema.extend({ issues: z.array(issueSchema).optional() }),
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
      'Resume cursor for the remaining replies; pass as startingAfter to projects_read resource discussion_post action list.'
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
  trimmedString.describe(description)

const deliveryNullableRef = (description: string) =>
  trimmedString.nullable().optional().describe(description)

const deliveryNullableString = (max: number, description: string) =>
  trimmedString.max(max).nullable().optional().describe(description)

const deliveryNullableText = (max: number, description: string) =>
  z.string().max(max).nullable().optional().describe(description)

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

const deliveryExecutionField = trimmedString
  .optional()
  .describe('Attributed execution ID.')

const deliveryTargetsField = z
  .array(trimmedString.max(500))
  .max(50)
  .optional()
  .describe('Touched paths or packages.')

const deliveryPathsField = (description: string) =>
  z.array(trimmedString.max(500)).max(100).optional().describe(description)

const deliveryCriteriaField = (description: string) =>
  z
    .array(trimmedString.max(500))
    .max(100)
    .nullable()
    .optional()
    .describe(description)

const deliveryStepIdField = (description: string) =>
  trimmedString.nullable().optional().describe(description)

const deliveryTitleField = (description: string) =>
  trimmedString.max(300).optional().describe(description)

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

const runListStatus = z.enum([...deliveryRunStatuses.options, 'open'])
const runListRef = (description: string) =>
  trimmedString.optional().describe(description)
const runListTime = (description: string) =>
  z.number().int().min(0).optional().describe(description)

export const runsListSchema = z
  .object({
    status: z
      .union([runListStatus, z.array(runListStatus).min(1)])
      .optional()
      .describe(
        'One or several Run statuses, or open: all not completed, canceled or failed.'
      ),
    project: runListRef('Project key or ID.'),
    goal: runListRef('Goal key or ID.'),
    issue: runListRef('Issue ID or identifier.'),
    plan: runListRef('Plan key or ID.'),
    issueStatus: z
      .enum([
        'triage',
        'backlog',
        'unstarted',
        'started',
        'completed',
        'canceled',
      ])
      .optional()
      .describe("Category of the Issue's status."),
    createdBy: runListRef('User ID of the creator.'),
    updatedBefore: runListTime('Last changed before this time, Unix seconds.'),
    updatedSince: runListTime(
      'Last changed at or after this time, Unix seconds.'
    ),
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
      .describe('nextStartingAfter of the page before.'),
  })
  .strict()
export const runsCreateSchema = z
  .object({
    supersedesRunId: trimmedString
      .optional()
      .describe(
        'Supersede an abandoned Run; active runtime blocks supersession.'
      ),
    ref: deliveryRunRef('Owning issue ID or identifier.'),
    title: trimmedString
      .max(300)
      .describe(
        'What the Run delivers, in plain words; shown wherever the Run appears.'
      ),
    strategy: deliveryStatusField(
      deliveryRunStrategies,
      'Run execution strategy.'
    ),
    baseBranch: deliveryNullableString(200, 'Starting branch.'),
    workingBranch: deliveryNullableString(200, 'Working branch.'),
    targets: deliveryTargetsField,
    sourceRef: deliveryNullableString(
      200,
      'Idempotency key; repeats return existing run.'
    ),
    createdByUserId: deliveryNullableString(200, 'Requesting user ID.'),
    harnessSessionId: deliveryNullableString(
      200,
      'Attached harness session ID.'
    ),
    executionPattern: deliveryExecutionPatterns.describe(
      'Required execution pattern.'
    ),
    baseRevision: deliveryNullableString(300, 'Starting revision.'),
    result: deliveryRunResults
      .nullable()
      .optional()
      .describe('Known run result.'),
    completionSummary: deliveryNullableText(
      5000,
      'Completion summary (null to clear).'
    ),
  })
  .strict()
export const runsGetSchema = z
  .object({
    run: deliveryRunRef('Run ID.'),
  })
  .strict()
export const runsUpdateSchema = z
  .object({
    declaredWait: z
      .object({
        reason: trimmedString.max(300),
        expectedUntil: z.number().int().positive(),
      })
      .nullable()
      .optional()
      .describe('Bounded silent wait (CI/review, <=4h); null to clear.'),
    run: deliveryRunRef('Run ID.'),
    title: deliveryTitleField('Updated title.'),
    status: deliveryStatusField(
      deliveryRunStatuses,
      'Updated status: proposed→planning→ready→implementing→verifying, then the run.complete workflow. See projects_read resource run action get allowedTransitions. Completed runs are immutable, except that one with unfinished Briefs reopens with implementing.'
    ),
    strategy: deliveryStatusField(deliveryRunStrategies, 'Execution strategy.'),
    baseBranch: deliveryNullableString(200, 'Base branch (null to clear).'),
    workingBranch: deliveryNullableString(
      200,
      'Working branch (null to clear).'
    ),
    targets: deliveryTargetsField,
    startedAt: timestampSchema.describe('Start time.'),
    completedAt: timestampSchema.describe('Completion time.'),
    planId: deliveryNullableRef('Pinned Plan ID.'),
    planRevisionId: deliveryNullableRef('Plan revision to adopt.'),
    expectedCurrentRevisionId: deliveryNullableRef(
      'Expected current revision for optimistic adoption.'
    ),
    planAdoptionReason: z
      .string()
      .trim()
      .max(1000)
      .nullable()
      .optional()
      .describe('Reason for adopting plan revision.'),
    stepId: deliveryStepIdField('Step following adopted revision.'),
    harnessSessionId: deliveryNullableString(
      200,
      'Harness session ID (null to detach).'
    ),
    executionPattern: deliveryExecutionPatterns
      .nullable()
      .optional()
      .describe('Observed execution pattern.'),
    baseRevision: deliveryNullableString(
      300,
      'Starting revision (null to clear).'
    ),
    result: deliveryRunResults
      .nullable()
      .optional()
      .describe('Run result (null to clear).'),
    completionSummary: deliveryNullableText(
      5000,
      'Completion summary (null to clear).'
    ),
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
    openBriefsReason: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .optional()
      .describe(
        'Why the Run completes although Briefs are ready, dispatched or running. Without it, such a completion is refused and lists them.'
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
        'Your own Execution. As the Run’s admitted root it is terminalized with the Run. An orchestrator off the Run, of the same person or of an organization admin, may complete a Run whose sessions have all ended and is left running.'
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
    issue: deliveryRunRef('Owning issue ID or identifier.'),
    title: deliveryTitleField('Plan title.'),
    summary: deliveryNullableText(5000, 'Plan summary.'),
    bodyMarkdown: z
      .string()
      .max(100000)
      .optional()
      .describe('Plan body in Markdown; omit when passing content.'),
    contentFormat: z
      .enum(['markdown', 'richdoc'])
      .optional()
      .describe('Set "richdoc" when content is RichDoc.'),
    content: z
      .unknown()
      .optional()
      .describe('RichDoc JSON; Markdown body is generated from it.'),
    source: z
      .string()
      .min(1)
      .max(100000)
      .optional()
      .describe(
        'Markdown with exhibit fences (see projects/planning-exhibits).'
      ),
    dryRun: z.boolean().optional().describe('Validate without saving.'),
    contentPatch: planContentPatchSchema
      .optional()
      .describe('Block patch ops (requires expectedRevisionId).'),
    expectedRevisionId: trimmedString
      .optional()
      .describe(
        'Current revision ID from projects_read resource issue_plan action get; omit on initial create.'
      ),
    status: z
      .enum(['draft', 'active', 'superseded', 'completed'])
      .optional()
      .describe('Plan revision status.'),
    sourceRef: deliveryNullableString(300, 'Imported plan source key.'),
    createdByUserId: deliveryNullableString(200, 'Plan author user ID.'),
    createdByExecutionId: deliveryNullableString(
      200,
      'Plan author execution ID.'
    ),
    runId: deliveryNullableString(200, 'Run ID pinned to this revision.'),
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
    run: deliveryRunRef('Run ID.'),
    key: trimmedString.max(100).describe('Unique kebab-case step key.'),
    title: trimmedString.max(300).describe('Step title.'),
    descriptionMarkdown: z
      .string()
      .max(50000)
      .optional()
      .describe('Step details (Markdown).'),
    status: deliveryStatusField(deliveryStepStatuses, 'Initial status.'),
    kind: stepKindSchema
      .nullable()
      .optional()
      .describe(
        'Step kind: plan, implement, verify, handoff (omit for regular Step). Legacy group/gate values are still accepted.'
      ),
    objectiveMarkdown: z
      .string()
      .max(50000)
      .nullable()
      .optional()
      .describe('Step objective in Markdown.'),
    completionCriteria: deliveryCriteriaField('Completion checklist.'),
    sourceRef: deliveryNullableString(300, 'Idempotent adapter key.'),
    position: deliveryPositionField('Zero-based position.'),
    startedAt: timestampSchema.describe('Start time.'),
    executionId: deliveryExecutionField,
  })
  .strict()
export const runStepsGetSchema = z
  .object({
    step: deliveryRunRef('Step ID.'),
  })
  .strict()
export const runStepsUpdateSchema = z
  .object({
    step: deliveryRunRef('Step ID.'),
    title: deliveryTitleField('Updated title.'),
    descriptionMarkdown: deliveryNullableText(
      50000,
      'Updated details (null to clear).'
    ),
    status: deliveryStatusField(deliveryStepStatuses, 'Updated status.'),
    kind: stepKindSchema
      .nullable()
      .optional()
      .describe('New Step kind, or null for a regular Step.'),
    objectiveMarkdown: deliveryNullableText(
      50000,
      'New Step objective (null to clear).'
    ),
    completionCriteria: deliveryCriteriaField(
      'Updated checklist (null to clear).'
    ),
    sourceRef: deliveryNullableString(300, 'Updated adapter key.'),
    position: deliveryPositionField('Updated position.'),
    startedAt: timestampSchema.describe('Start time.'),
    finishedAt: timestampSchema.describe('Finish time.'),
    executionId: deliveryExecutionField,
  })
  .strict()
export const runStepsDeleteSchema = z
  .object({
    step: deliveryRunRef('The Step ID.'),
  })
  .strict()

const briefScopePathsField = deliveryPathsField(
  'Paths implementer may read/edit.'
)
const briefForbiddenPathsField = deliveryPathsField(
  'Paths implementer must not touch.'
)
const briefSizeField = z
  .enum(['small', 'medium', 'large'])
  .nullable()
  .optional()
  .describe(
    'How much judgment and context the Brief needs; routing refuses models that cannot take this size.'
  )
const briefDataLevelField = dataLevelSchema
  .nullable()
  .optional()
  .describe(
    "Data sensitivity level; the project's execution rules may limit eligible workers."
  )
const briefParentBriefIdField = trimmedString
  .nullable()
  .optional()
  .describe('The larger Brief this Brief implements part of.')
const briefParentSectionsField = z
  .array(trimmedString.max(200))
  .max(20)
  .optional()
  .describe(
    'Headings of the parent Brief sections this Brief implements, exactly as written in the parent.'
  )

export const briefsListSchema = z
  .object({
    run: deliveryRunRef('Run ID.').optional(),
    plan: trimmedString
      .max(200)
      .optional()
      .describe("Plan slug or ID; lists the Briefs of the Plan's pinned Runs."),
    project: trimmedString
      .max(200)
      .optional()
      .describe('Project ID or key; needed with plan.'),
    q: trimmedString
      .max(200)
      .optional()
      .describe('Only Briefs whose title or key contains this text.'),
  })
  .strict()
  .refine((args) => Boolean(args.run) !== Boolean(args.plan), {
    message: 'Pass run, or plan with project.',
  })
  .refine((args) => !args.plan || Boolean(args.project), {
    message: 'project is required with plan.',
    path: ['project'],
  })
export const briefsCreateSchema = z
  .object({
    kind: briefKindSchema
      .optional()
      .describe('Work kind (default: implementation).'),
    run: deliveryRunRef('Run ID.'),
    key: trimmedString.max(100).describe('Unique kebab-case brief key.'),
    title: trimmedString.max(300).describe('Brief title.'),
    objective: deliveryNullableString(
      500,
      'Objective and verifiable stop condition.'
    ),
    bodyMarkdown: trimmedString.max(100000).describe('Brief body (Markdown).'),
    stepId: deliveryStepIdField('Target Step ID.'),
    phaseId: deliveryNullableRef(
      'Plan phase ID. A phase has one Brief; edit it instead of creating another.'
    ),
    status: deliveryStatusField(deliveryBriefStatuses, 'Initial status.'),
    scopePaths: briefScopePathsField,
    forbiddenPaths: briefForbiddenPathsField,
    recommendedCapability: deliveryNullableString(
      200,
      'Suggested harness capability.'
    ),
    position: deliveryPositionField('Zero-based position.'),
    size: briefSizeField,
    dataLevel: briefDataLevelField,
    parentBriefId: briefParentBriefIdField,
    parentSections: briefParentSectionsField,
    executionId: deliveryExecutionField,
  })
  .strict()
export const briefsGetSchema = z
  .object({
    brief: deliveryRunRef('Brief ID.'),
  })
  .strict()
export const briefsUpdateSchema = z
  .object({
    kind: briefKindSchema.optional().describe('Updated kind.'),
    brief: deliveryRunRef('Brief ID.'),
    title: deliveryTitleField('Updated title.'),
    objective: deliveryNullableString(
      500,
      'Updated objective/stop condition (null to clear).'
    ),
    bodyMarkdown: trimmedString
      .max(100000)
      .optional()
      .describe('Updated Brief body (creates a new revision when changed).'),
    stepId: deliveryStepIdField('Updated Step ID (null to detach).'),
    status: deliveryStatusField(deliveryBriefStatuses, 'Updated status.'),
    scopePaths: briefScopePathsField,
    forbiddenPaths: briefForbiddenPathsField,
    recommendedCapability: deliveryNullableString(
      200,
      'Suggested capability (null to clear).'
    ),
    position: deliveryPositionField('Updated position.'),
    size: briefSizeField,
    dataLevel: briefDataLevelField,
    parentBriefId: briefParentBriefIdField,
    parentSections: briefParentSectionsField,
    revisionNote: deliveryNullableString(
      1000,
      'Short reason for this revision when changing Brief instructions.'
    ),
    executionId: deliveryExecutionField,
  })
  .strict()
export const briefsDeleteSchema = z
  .object({
    brief: deliveryRunRef('Brief ID.'),
  })
  .strict()
export const briefContextSchema = z
  .object({
    brief: deliveryRunRef('Brief ID from prompt or PROJECTS_BRIEF_ID.'),
    correction: trimmedString
      .optional()
      .describe(
        'Correction name from prompt when updating a Brief; omit otherwise.'
      ),
    allowOpenDecisions: z
      .boolean()
      .optional()
      // TODO(guidance): Parameter description for allowOpenDecisions on briefContextSchema.
      .describe('Allow joining a Brief blocked by open Decisions.'),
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
  option: trimmedString.max(500),
  reason: trimmedString.max(5000),
})

const decisionAlternativesField = z
  .array(decisionAlternativeItemSchema)
  .max(20)
  .optional()
  .describe('Options you rejected, each with the reason.')

const decisionBodyDesc =
  'One short paragraph of one to three sentences: the situation, what was chosen (stated so it can be checked), and why.'
const decisionBodyField = z
  .string()
  .trim()
  .max(50000)
  .describe(decisionBodyDesc)
const decisionCategoryField = decisionCategorySchema
  .nullable()
  .optional()
  .describe(
    'architecture, domain, product, operations or implementation; omit when unsure.'
  )
const decisionConsequencesField = z
  .string()
  .trim()
  .max(50000)
  .optional()
  .describe('What follows from this choice, including costs and limits.')

const decisionRefDesc =
  'Decision id, or a plan-scoped number such as D04 together with plan.'

const decisionPlanField = trimmedString
  .optional()
  .describe('Plan id or key, required when decision is a number such as D04.')

const decisionProjectField = trimmedString
  .optional()
  .describe('Project id or key.')
const decisionLookupField = deliveryRunRef(
  'Decision ID, PROJ#0010 or 0010 within the project.'
)

export const decisionsListSchema = z
  .object({
    q: trimmedString
      .max(200)
      .optional()
      .describe('Text to search Decisions for.'),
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
    run: deliveryRunRef('Run ID (omit for Plan/phase-scoped).').optional(),
    title: trimmedString.max(300).describe('Decision title.'),
    kind: z
      .enum([
        'decision',
        'deviation',
        'constraint',
        'assumption',
        'open-question',
      ])
      .optional()
      .describe('Record type.'),
    bodyMarkdown: decisionBodyField.min(1).describe(decisionBodyDesc),
    category: decisionCategoryField,
    alternatives: decisionAlternativesField,
    consequencesMarkdown: decisionConsequencesField,
    references: z
      .array(decisionReferenceInputSchema)
      .max(50)
      .optional()
      .describe(
        'Records and code this Decision governs or relates to; see projects_write resource decision_reference action update.'
      ),
    stepId: deliveryStepIdField('Owning Step ID.'),
    plan: deliveryNullableRef('Plan ID (Plan-scoped when run is omitted).'),
    phase: deliveryNullableRef('Phase ID (phase-scoped when run is omitted).'),
    status: deliveryStatusField(deliveryDecisionStatuses, 'Initial status.'),
    executionId: deliveryExecutionField,
  })
  .strict()
  .refine(hasDecisionScope, { message: decisionScopeMessage })

export const decisionsGetSchema = z
  .object({
    decision: decisionLookupField,
    project: decisionProjectField,
    plan: decisionPlanField,
  })
  .strict()

export const decisionsUpdateSchema = z
  .object({
    decision: decisionLookupField,
    project: decisionProjectField,
    plan: decisionPlanField,
    title: deliveryTitleField('Updated title.'),
    bodyMarkdown: decisionBodyField
      .min(1)
      .optional()
      .describe(decisionBodyDesc),
    category: decisionCategoryField,
    alternatives: decisionAlternativesField,
    consequencesMarkdown: decisionConsequencesField,
    revisionNote: z
      .string()
      .trim()
      .max(500)
      .optional()
      .describe('What this edit changed, shown in the Decision history.'),
    stepId: deliveryStepIdField('Updated Step ID (null to detach).'),
    status: deliveryStatusField(
      deliveryDecisionStatuses,
      'Updated status (superseded requires supersededById in same run).'
    ),
    supersededById: deliveryNullableRef('Superseding Decision ID.'),
    executionId: deliveryExecutionField,
  })
  .strict()

export const decisionReferencesUpdateSchema = z
  .object({
    decision: trimmedString.describe(decisionRefDesc),
    plan: decisionPlanField,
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
    decision: trimmedString.optional().describe(decisionRefDesc),
    plan: decisionPlanField,
    targetType: decisionTargetTypeSchema
      .optional()
      .describe('Target type filter.'),
    targetId: trimmedString
      .optional()
      .describe('Target ID or "<repo id>:<path glob>".'),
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
    allowOpenDecisions: z
      .boolean()
      .optional()
      // TODO(guidance): Parameter description for allowOpenDecisions on executionCreateSchema.
      .describe(
        'Allow starting an execution on a Brief blocked by open Decisions.'
      ),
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
    q: catalogQueryField(
      'Free-text filter over model key and name (use ai_catalog.search for family, developer, alias, or effort search).'
    ),
    limit: z.number().int().min(1).max(200).optional().describe('Max entries.'),
  })
  .strict()

export const aiCatalogSearchSchema = z
  .object({
    q: z
      .string()
      .trim()
      .max(200)
      .optional()
      .describe(
        'Model search query (developer, family, model name or alias, with optional trailing effort such as "sonnet high").'
      ),
    developer: catalogQueryField('Filter by developer organization key.'),
    family: catalogQueryField('Filter by family key (including descendants).'),
    capabilities: z
      .array(aiCatalogSearchCapabilitySchema)
      .optional()
      .describe(
        'Filter by capabilities: tools, reasoning, image-input, open-weights, text-output.'
      ),
    harness: catalogQueryField(
      'Filter to models with a binding on this harness key.'
    ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe('Max results (default 20, max 50).'),
  })
  .strict()

export const aiCatalogFamiliesListSchema = z
  .object({
    developer: catalogQueryField('Filter by developer organization key.'),
    parent: catalogQueryField('Filter by parent family key.'),
  })
  .strict()

export const aiCatalogFamilyGetSchema = z
  .object({
    family: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe('Catalog model family key.'),
  })
  .strict()

export const aiCatalogDevelopersListSchema = z.object({}).strict()

export const aiCatalogDeveloperGetSchema = z
  .object({
    developer: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe('Catalog developer organization key.'),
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

export const aiCatalogSearchOutputSchema = aiCatalogSearchListSchema

export const aiCatalogFamiliesOutputSchema = z.object({
  families: z.array(aiCatalogFamilySummarySchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})

export const aiCatalogFamilyOutputSchema = aiCatalogFamilyDetailSchema

export const aiCatalogDevelopersOutputSchema = z.object({
  developers: z.array(aiCatalogDeveloperSummarySchema),
  totalCount: z.number().int().nullable().optional(),
  hasMore: z.boolean(),
})

export const aiCatalogDeveloperOutputSchema = aiCatalogDeveloperDetailSchema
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
    projectId: trimmedString.optional().describe('Project ID filter.'),
    issueId: trimmedString.optional().describe('Issue ID filter.'),
    runId: deliveryRunRef('Run ID filter.').optional(),
    executionId: deliveryRunRef('Execution ID filter.').optional(),
    kind: z
      .union([deliveryReportKinds, z.array(deliveryReportKinds).min(1).max(8)])
      .optional()
      .describe('Report kind filter.'),
    role: z
      .union([
        deliveryExecutionRoles,
        z.array(deliveryExecutionRoles).min(1).max(5),
      ])
      .optional()
      .describe('Execution role filter.'),
    modelKey: trimmedString.max(200).optional().describe('Model key filter.'),
    harnessKey: trimmedString
      .max(200)
      .optional()
      .describe('Harness key filter.'),
    routeKey: trimmedString.max(200).optional().describe('Route key filter.'),
    status: z
      .union([
        deliveryReportStatuses,
        z.array(deliveryReportStatuses).min(1).max(3),
      ])
      .optional()
      .describe('Report status filter.'),
    result: deliveryStatusField(deliveryReportResults, 'Report result filter.'),
    q: trimmedString.max(300).optional().describe('Search title and summary.'),
    limit: z.number().int().min(1).max(100).optional().describe('Page size.'),
    startingAfter: trimmedString.optional().describe('Report ID cursor.'),
  })
  .strict()
export const executionReportGetSchema = z
  .object({
    report: deliveryRunRef('Execution report ID.'),
  })
  .strict()
export const executionReportSubmitSchema = z
  .object({
    execution: deliveryRunRef('Execution ID.'),
    bodyMarkdown: z
      .string()
      .min(1)
      .max(100000)
      .describe('Report body (Markdown).'),
    title: deliveryOptionalText('Report title.', 300),
    summary: z.string().max(5000).optional().describe('Report summary.'),
    kind: deliveryReportKinds
      .optional()
      .describe('Report kind (defaults from execution role).'),
    status: deliveryReportLifecycleStatuses
      .optional()
      .describe('Report status (final requires result).'),
    result: deliveryStatusField(
      deliveryReportResults,
      'Report result. Required when status is final.'
    ),
    sourceRef: trimmedString
      .max(300)
      .optional()
      .describe('Idempotency key; repeats return existing report.'),
    artifactType: deliveryNullableString(100, 'Artifact format or category.'),
    artifactMetadata: z
      .record(z.string(), z.unknown())
      .nullable()
      .optional()
      .describe('Structured artifact metadata.'),
    supersedesReportId: trimmedString
      .optional()
      .describe('Superseded report ID.'),
  })
  .strict()

const deliveryCountField = (description: string) =>
  z.number().int().min(0).nullable().optional().describe(description)

const deliveryExecutionIdField = deliveryNullableRef

export const verificationCreateSchema = z
  .object({
    run: deliveryRunRef('Run ID.'),
    name: trimmedString.max(300).describe('Check name.'),
    kind: deliveryCheckKinds.describe('Check kind.'),
    subject: z
      .strictObject({
        type: z.enum(['statement', 'example']),
        id: trimmedString.max(200),
      })
      .optional()
      .describe(
        'Prove one agreed statement or example instead of the Run. The latest result for it decides whether it shows as verified.'
      ),
    level: deliveryStatusField(deliveryCheckLevels, 'Check runner level.'),
    command: z.string().max(2000).optional().describe('Reproducing command.'),
    stepId: deliveryExecutionIdField('Verified Step ID.'),
    briefId: deliveryExecutionIdField('Verified Brief ID.'),
    executionId: deliveryExecutionIdField('Producing Execution ID.'),
    status: deliveryStatusField(deliveryCheckStatuses, 'Initial status.'),
    summary: z.string().max(10000).optional().describe('Check summary.'),
    testCount: deliveryCountField('Tests run.'),
    failureCount: deliveryCountField('Tests failed.'),
    durationMs: deliveryCountField('Duration (ms).'),
    externalUrl: z
      .url()
      .max(2000)
      .nullable()
      .optional()
      .describe('External CI URL.'),
    fingerprint: deliveryNullableString(200, 'Workspace/command fingerprint.'),
    machineId: deliveryNullableString(200, 'Host machine ID.'),
    exitCode: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe('Process exit code.'),
    startedAt: nullableTimestampSchema.describe('Start time.'),
    finishedAt: nullableTimestampSchema.describe('Finish time.'),
    toolchain: verificationToolchainSchema
      .nullable()
      .optional()
      .describe('Toolchain versions and platform.'),
    outputDigest: deliveryNullableString(200, 'Command output digest.'),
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
  runs: z.array(runListItemSchema),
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
  executionId: z.string().optional(),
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
    // Null for a session on the project's standing no-Issue record.
    issue: issueSchema.nullable(),
    projectId: z.string(),
    unplanned: z.boolean(),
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

// ============================================================================
// Releases & Deployments Schemas
// ============================================================================

const releaseProjectIdField = z
  .string()
  .trim()
  .min(1)
  .describe('Project ID or key.')

const releaseUnitRefField = z
  .string()
  .trim()
  .min(1)
  .describe(
    'Release unit key or package name, for example `@876/billing` or `invoice`.'
  )

const billOfMaterialsEntrySchema = z.object({
  package: z.string().trim().min(1).describe('Dependency package name.'),
  version: z.string().trim().min(1).describe('Resolved dependency version.'),
  source: z
    .enum(['workspace', 'registry'])
    .describe('Dependency resolution source.'),
  commit: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe('Optional commit SHA.'),
})

const releaseArtifactInputSchema = z.object({
  kind: z.enum(['build', 'tarball', 'commit']),
  location: z.string().trim().min(1),
  sha256: z.string().trim().min(1),
  builtAt: z.number().int().nonnegative(),
  builder: z.object({
    machine: z.string().trim().min(1),
    actor: z.string().trim().min(1),
  }),
  migrations: z.array(z.string()).optional(),
})

const deploymentEnvironmentEnum = z.enum(['preview', 'staging', 'production'])
const deploymentEditionEnum = z.enum(['community', 'cloud', 'none'])
const deploymentProviderEnum = z.enum(['netlify', 'vercel', 'other'])
const deploymentStatusEnum = z.enum([
  'started',
  'succeeded',
  'failed',
  'rolled-back',
])

export const releaseUnitsListSchema = z
  .object({
    projectId: releaseProjectIdField,
  })
  .strict()

export const releaseStatusInputSchema = z
  .object({
    projectId: releaseProjectIdField,
    unit: releaseUnitRefField,
  })
  .strict()

export const releasePrepareSchema = z
  .object({
    projectId: releaseProjectIdField,
    unit: releaseUnitRefField,
    version: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional explicit version, `0.x.y` or `0.x.y-alpha.n`. Omit to accept the proposal.'
      ),
    channel: releaseChannelSchema
      .optional()
      .describe(
        'alpha, beta or stable. Defaults to stable for a version without a prerelease part.'
      ),
    goalId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional Goal that groups this release with others in a coordinated change.'
      ),
  })
  .strict()

export const releaseGetSchema = z
  .object({
    releaseId: z.string().trim().min(1).describe('Release ID.'),
    projectId: releaseProjectIdField.optional(),
  })
  .strict()

export const releaseUpdateSchema = z
  .object({
    releaseId: z.string().trim().min(1).describe('Release ID.'),
    projectId: releaseProjectIdField.optional(),
    expectedRevision: z
      .number()
      .int()
      .min(0)
      .describe('Revision you read; a stale value is rejected.'),
    status: releaseStatusSchema
      .optional()
      .describe(
        'Fields to set. A released Release only accepts status withdrawn.'
      ),
    commitSha: z
      .string()
      .trim()
      .min(7)
      .max(64)
      .optional()
      .describe(
        'Fields to set. A released Release only accepts status withdrawn.'
      ),
    tag: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Fields to set. A released Release only accepts status withdrawn.'
      ),
    artifact: releaseArtifactInputSchema
      .optional()
      .describe(
        'Fields to set. A released Release only accepts status withdrawn.'
      ),
    billOfMaterials: z
      .array(billOfMaterialsEntrySchema)
      .optional()
      .describe(
        'Fields to set. A released Release only accepts status withdrawn.'
      ),
    standardsSnapshot: z
      .record(z.string(), z.unknown())
      .optional()
      .describe(
        'Fields to set. A released Release only accepts status withdrawn.'
      ),
  })
  .strict()

export const deploymentRecordSchema = z
  .object({
    releaseId: z.string().trim().min(1).describe('Release ID.'),
    projectId: releaseProjectIdField.optional(),
    environment: deploymentEnvironmentEnum.describe(
      'Target environment: preview, staging or production.'
    ),
    edition: deploymentEditionEnum.describe(
      'Edition deployed: community, cloud or none.'
    ),
    provider: deploymentProviderEnum.describe(
      'Hosting provider: netlify, vercel or other.'
    ),
    providerDeployId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Provider deployment identifier.'),
    url: z.string().trim().url().optional().describe('Deployed URL.'),
    status: deploymentStatusEnum.describe(
      'Deployment state: started, succeeded, failed or rolled-back.'
    ),
    replacesDeploymentId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Earlier deployment ID superseded by this deployment.'),
  })
  .strict()

export const changeEntryCreateSchema = z
  .object({
    projectId: releaseProjectIdField,
    unit: releaseUnitRefField,
    summary: z
      .string()
      .trim()
      .min(1)
      .describe('One line describing the effect for a user of this unit.'),
    bump: z
      .enum(['patch', 'minor'])
      .describe('patch, or minor for a breaking change.'),
    category: z
      .enum(['added', 'changed', 'deprecated', 'removed', 'fixed', 'security'])
      .describe('added, changed, deprecated, removed, fixed or security.'),
    userVisible: z
      .boolean()
      .optional()
      .describe('True when people using the product would notice it.'),
    breaking: z
      .boolean()
      .optional()
      .describe('For a breaking change, what users must do.'),
    migration: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('For a breaking change, what users must do.'),
    issueId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Links to the work that made the change.'),
    executionId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Links to the work that made the change.'),
    pullRequestUrl: z
      .string()
      .trim()
      .url()
      .optional()
      .describe('Links to the work that made the change.'),
  })
  .strict()

export const deploymentRollbackSchema = z
  .object({
    projectId: releaseProjectIdField,
    unit: releaseUnitRefField,
    environment: z
      .enum(['staging', 'production'])
      .describe('Environment to roll back: staging or production.'),
    toVersion: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Optional earlier released version; defaults to the one before the current.'
      ),
    reason: z
      .string()
      .trim()
      .min(1)
      .describe('Why you are rolling back; recorded on the deployment.'),
    withdraw: z
      .boolean()
      .optional()
      .describe('True to also mark the current release withdrawn.'),
  })
  .strict()

export const releaseImpactInputSchema = z
  .object({
    projectId: releaseProjectIdField,
    unit: releaseUnitRefField,
    createGoal: z
      .boolean()
      .optional()
      .describe(
        'Create the coordinated Goal and consumer Issues. Requires releases.manage.'
      ),
  })
  .strict()

export const releaseCompareInputSchema = z
  .object({
    projectId: releaseProjectIdField,
    unit: releaseUnitRefField,
    from: z
      .string()
      .trim()
      .min(1)
      .describe('Versions, or environment names (staging, production).'),
    to: z
      .string()
      .trim()
      .min(1)
      .describe('Versions, or environment names (staging, production).'),
  })
  .strict()

export const reportShippedInputSchema = z
  .object({
    from: requiredTimestampSchema.describe(
      'Report window start as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    to: requiredTimestampSchema.describe(
      'Report window end as Unix timestamp in seconds or ISO-8601 date string.'
    ),
    projectIds: z
      .array(z.string().trim().min(1))
      .optional()
      .describe('Optional list of Project IDs or keys to filter.'),
    edition: deploymentEditionEnum
      .optional()
      .describe('Optional edition filter: community, cloud or none.'),
  })
  .strict()

export const releaseNotesContextInputSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Project ID or key. Resolved from the workspace when omitted.'),
    releaseId: z.string().trim().min(1).describe('Release ID.'),
    views: z
      .array(releaseNoteViewSchema)
      .min(1)
      .optional()
      .describe(
        'Which views to return inputs for: changelog, internal, public, upgrade, store. Defaults to all.'
      ),
    groupBy: z
      .enum(['capability', 'flat'])
      .optional()
      .describe(
        'Optional grouping: capability groups entries by linked SoftwareEntity and Goal (default for 0.1.0).'
      ),
  })
  .strict()

export const releaseNotesUpdateInputSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Project ID or key. Resolved from the workspace when omitted.'),
    releaseId: z.string().trim().min(1).describe('Release ID.'),
    expectedRevision: z
      .number()
      .int()
      .min(1)
      .describe('Revision you read; a stale value is rejected.'),
    notes: z
      .record(z.string(), z.unknown())
      .describe(
        'Object keyed by view (changelog, internal, public, upgrade, store). Store text is keyed by locale and store (apple, google).'
      ),
    genericStoreText: z
      .boolean()
      .optional()
      .describe(
        "Set true only when no change entry is user-visible and the store text is the organization's generic line."
      ),
  })
  .strict()

export const reportDeliveryInputSchema = z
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
      .describe('Optional Project ID or key to filter.'),
    unit: releaseUnitRefField.optional(),
  })
  .strict()

export const releaseImpactOutputSchema = z.object({
  unitId: z.string().optional(),
  unit: z.string().optional(),
  consumers: releaseImpactSchema.shape.consumers.optional(),
  goalId: z.string().optional(),
  issues: coordinatedGoalSchema.shape.issues.optional(),
})

export {
  releaseUnitListSchema as releaseUnitsListOutputSchema,
  releaseUnitStatusSchema as releaseStatusOutputSchema,
  releaseSchema as releaseOutputSchema,
  releaseDetailSchema as releaseDetailOutputSchema,
  changeEntrySchema as changeEntryOutputSchema,
  deploymentSchema as deploymentOutputSchema,
  rollbackResultSchema as deploymentRollbackOutputSchema,
  releaseCompareSchema as releaseCompareOutputSchema,
  shippedReportSchema as reportShippedOutputSchema,
  releaseNotesContextSchema as releaseNotesContextOutputSchema,
  releaseWithNotesWarningsSchema as releaseNotesUpdateOutputSchema,
  deliveryReportSchema as reportDeliveryOutputSchema,
}

export type ReleaseUnitsListArgs = z.infer<typeof releaseUnitsListSchema>
export type ReleaseStatusArgs = z.infer<typeof releaseStatusInputSchema>
export type ReleasePrepareArgs = z.infer<typeof releasePrepareSchema>
export type ReleaseGetArgs = z.infer<typeof releaseGetSchema>
export type ReleaseUpdateArgs = z.infer<typeof releaseUpdateSchema>
export type DeploymentRecordArgs = z.infer<typeof deploymentRecordSchema>
export type ChangeEntryCreateArgs = z.infer<typeof changeEntryCreateSchema>
export type DeploymentRollbackArgs = z.infer<typeof deploymentRollbackSchema>
export type ReleaseImpactArgs = z.infer<typeof releaseImpactInputSchema>
export type ReleaseCompareArgs = z.infer<typeof releaseCompareInputSchema>
export type ReportShippedArgs = z.infer<typeof reportShippedInputSchema>
export type ReleaseNotesContextArgs = z.infer<
  typeof releaseNotesContextInputSchema
>
export type ReleaseNotesUpdateArgs = z.infer<
  typeof releaseNotesUpdateInputSchema
>
export type ReportDeliveryArgs = z.infer<typeof reportDeliveryInputSchema>

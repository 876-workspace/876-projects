import { issueListQuery } from '@876/projects/contracts'
import { homedir } from 'node:os'

import { flushSessionUpdate, readSessionState } from '@876/agent-runtime'
import {
  STANDING_SESSION_ACTOR_ID,
  dependencyOrderWarningSchema,
} from '@876/projects/contracts'
import {
  buildWorkHandoffPrompt,
  createWorkHandoffSchema,
  identifyOutsidePullRequestSchema,
  isLoopbackApiUrl,
  LOOPBACK_HANDOFF_MESSAGE,
  recordExternalExecutionSchema,
  replaceWorkHandoffKeySchema,
  WORK_HANDOFF_LIST_MAX,
  workHandoffSchema,
  outsidePullRequestSchema,
  type IssuedWorkHandoff,
  type WorkHandoff,
} from '@876/projects/contracts'
import {
  budgetVarianceReportQuery,
  healthReportQuery,
  timeReportQuery,
  toBudgetVarianceReport,
  toHealthReport,
  toTimeReport,
  toWorkloadReport,
  toWorkReport,
  workloadReportQuery,
  workReportQuery,
} from '@876/projects/reports'
import type {
  CreateIssueInput,
  CreateProjectInput,
  CreateTimeEntryInput,
  ListIssuesQuery,
  ListProjectsQuery,
  UpdateIssueInput,
  UpdateProjectInput,
  Decision,
} from '@876/projects/contracts'
import type { WorkKind } from '@876/projects/contracts'
import { docsRequirementLine } from './docs-requirement-line.js'
import { refusal } from './gateway/corrections.js'
import { unknownIssueType, workKindAdvice } from './gateway/messages.js'
import {
  lintComment,
  lintIssue,
  lintUngroupedIssues,
  lintTaskList,
  validateSemanticTasks,
  normalizePlanTitle,
} from '@876/projects/contracts'
import { withLintWarnings } from './work-structure-gates.js'
import { fleetSummary } from './fleet.js'
import { delimitUntrusted } from './coordination-tools.js'
import {
  withSessionActivity,
  getCurrentSession,
  getRequestSession,
  noteSessionActivity,
  setCurrentSession,
  getCurrentPidEntry,
  getCurrentPidHomeDir,
  registerOwnedChildSession,
  childSessionNotice,
  registerSessionBrief,
  isSessionBoundToBrief,
  getOwnedBriefChildSession,
} from './agent-session-tools.js'
import {
  resolveLineage,
  parentInput,
  updatePidEntry,
} from '@876/projects/agent-lineage'
import { discoverProjectIdentity } from './project-identity-discovery.js'
import { z } from 'zod'

import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  formatAgentBrief,
  type AgentBriefAttachment,
  type AgentBriefLink,
} from '@876/projects/agent-brief'
import { MAX_INTAKE_COMMENTS, collectIssueComments } from './comment-pages.js'
import {
  formatAttachmentContinuation,
  formatContinuation,
  truncationReasonLabel,
} from './continuation.js'
import { collectGoalMembers } from './goal-members.js'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'

import { hasWriteScope, PROJECTS_WRITE_SCOPE, type Config } from './config.js'
import {
  callerIdentityError,
  effectiveCallerExecutionId,
  effectiveAuthorityRole,
  requireReadCapability,
  requireWriteCapability,
  requireExecutionWrite,
} from './authorization.js'
import {
  getTimeOperatorClient,
  toTimeContext,
  unixToDateOnly,
} from './time-client.js'
import {
  formatAcceptanceCriterion,
  formatAcceptanceCriterionList,
  formatActivityFeed,
  formatBudgetVarianceReport,
  formatComment,
  formatComments,
  formatCustomModuleList,
  formatCustomRecord,
  formatExecution,
  formatExecutionReport,
  formatExecutionReportLine,
  formatExecutionReportList,
  formatCustomRecordList,
  formatCycle,
  formatCycleList,
  formatHealthReport,
  formatBrief,
  formatBriefList,
  formatAttributionByPath,
  formatAttributionByExecution,
  formatDecision,
  formatDecisionList,
  formatDecisionReferences,
  formatDecisionHistory,
  formatDecisionImpact,
  formatRun,
  formatRunListItems,
  formatRunStep,
  formatRunStepList,
  formatIssueDeliveryProjection,
  formatDependencyWarning,
  formatIssue,
  formatIssueEventList,
  formatIssueLine,
  formatIssueList,
  formatLabel,
  formatLabelList,
  formatGoalList,
  formatGoal,
  formatRecordAttachmentList,
  formatProject,
  formatProjectOverview,
  formatProjectList,
  formatRepository,
  formatRepositoryList,
  formatProjectTemplate,
  formatProjectTemplateList,
  formatTaskListList,
  formatTimeEntry,
  formatTimeEntryList,
  formatTimeReport,
  formatTimeSummary,
  formatVerification,
  formatWorkloadReport,
  formatWorkReport,
  formatWorkflowStateList,
  formatWorkItemTypeList,
  formatWorkspace,
  toolError,
  toolSuccess,
  type ToolResult,
} from './format.js'
import { planIdForSlug } from './plan-lookup.js'
import {
  activityListSchema,
  customModuleCreateSchema,
  customModuleFieldsListSchema,
  customModuleFieldCreateSchema,
  customRecordCreateSchema,
  customRecordUpdateSchema,
  customModulesListSchema,
  customRecordGetSchema,
  customRecordsListSchema,
  cycleCreateSchema,
  cycleGetSchema,
  cycleUpdateSchema,
  cyclesListSchema,
  issueCommentSchema,
  issueCommentsSchema,
  issueCreateSchema,
  issueEventsSchema,
  issueGetSchema,
  issueBriefSchema,
  issueDependenciesListSchema,
  issueDependencyCreateSchema,
  issueRelationCreateSchema,
  issueMarkDuplicateSchema,
  issueLinkDeleteSchema,
  issueDevelopmentLinkSchema,
  issueDevelopmentLinksSchema,
  issuesListSchema,
  issueUpdateSchema,
  labelCreateSchema,
  labelDeleteSchema,
  labelUpdateSchema,
  captureCreateSchema,
  capturesListSchema,
  capturePromoteSchema,
  labelsListSchema,
  goalsListSchema,
  goalGetSchema,
  projectCreateSchema,
  projectGetSchema,
  projectOverviewGetSchema,
  projectsListSchema,
  projectUpdateSchema,
  reportBudgetVarianceSchema,
  reportHealthSchema,
  reportTimeSchema,
  reportWorkloadSchema,
  reportWorkSchema,
  taskListsListSchema,
  templateGetSchema,
  templatesListSchema,
  timeEntriesListSchema,
  timeEntryCreateSchema,
  timeSummaryQuerySchema,
  workflowStateArchiveSchema,
  workflowStateCreateSchema,
  workflowStateReorderSchema,
  workflowStateUpdateSchema,
  workflowStatesListSchema,
  workItemTypeArchiveSchema,
  workItemTypeCreateSchema,
  workItemTypeUpdateSchema,
  workItemTypesListSchema,
  workspaceGetSchema,
  repositoriesListSchema,
  repositoriesCreateSchema,
  repositoriesGetSchema,
  repositoriesUpdateSchema,
  runsListSchema,
  deliveryProjectionSchema,
  runsCreateSchema,
  runsGetSchema,
  runsUpdateSchema,
  runsCompleteSchema,
  runContextSchema,
  runHandoffSchema,
  runStepsListSchema,
  runStepsCreateSchema,
  runStepsGetSchema,
  runStepsUpdateSchema,
  runStepsDeleteSchema,
  briefsListSchema,
  briefsCreateSchema,
  briefsGetSchema,
  briefsUpdateSchema,
  briefsDeleteSchema,
  briefContextSchema,
  decisionsListSchema,
  decisionsCreateSchema,
  decisionsGetSchema,
  decisionsUpdateSchema,
  decisionReferencesUpdateSchema,
  decisionReferencesListSchema,
  decisionHistorySchema,
  decisionImpactGetSchema,
  executionContextSchema,
  executionCreateSchema,
  executionUpdateSchema,
  aiCatalogAttributionResolveSchema,
  aiCatalogDeveloperGetSchema,
  aiCatalogDevelopersListSchema,
  aiCatalogFamiliesListSchema,
  aiCatalogFamilyGetSchema,
  aiCatalogHarnessGetSchema,
  aiCatalogHarnessesListSchema,
  aiCatalogModelGetSchema,
  aiCatalogModelsListSchema,
  aiCatalogRuntimeOptionsGetSchema,
  aiCatalogSearchSchema,
  executionReportGetSchema,
  executionReportSchema,
  executionReportSubmitSchema,
  executionReportsListSchema,
  verificationCreateSchema,
  verificationUpdateSchema,
  acceptanceCriteriaListSchema,
  acceptanceCriteriaCreateSchema,
  acceptanceCriteriaGetSchema,
  acceptanceCriteriaUpdateSchema,
  acceptanceCriteriaDeleteSchema,
  codeAttributionGetSchema,
  developmentPolicyGetSchema,
  developmentPolicyUpdateSchema,
  runTasksCreateSchema,
  runTasksListSchema,
  issuePlansGetSchema,
  issuePlansHistorySchema,
  issuePlansUpsertSchema,
} from './schemas.js'

export async function resolveProjectId(
  client: ProjectsOperatorClient,
  organizationId: string,
  projectOrKey: string
): Promise<
  | { id: string; error: null }
  | { id: null; error: { code: string; message: string } }
> {
  if (projectOrKey.startsWith('prj_')) return { id: projectOrKey, error: null }

  const listRes = await client.projects.list(organizationId, {
    limit: 100,
    includeArchived: true,
  })
  if (listRes.error !== null) return { id: null, error: listRes.error }

  const upper = projectOrKey.toUpperCase()
  const found = listRes.data.data.find(
    (p) => p.key.toUpperCase() === upper || p.id === projectOrKey
  )
  if (!found)
    return {
      id: null,
      error: {
        code: 'projects/project-not-found',
        message: `Project not found for key: ${projectOrKey}`,
      },
    }

  return { id: found.id, error: null }
}

function writeScopeError(): ToolResult {
  return toolError({
    code: 'auth/insufficient-scope',
    message: `This tool requires the '${PROJECTS_WRITE_SCOPE}' scope.`,
  })
}

/**
 * Authorizes an issue-targeted mutation against a resolved issue. Grants may
 * bind either the issue id or its human identifier, so both forms satisfy
 * the issue dimension; anything else denies for non-orchestrator roles.
 */
function requireAssignedIssue(
  config: Config,
  capability:
    | 'issue.comment.write'
    | 'development_link.create.assigned'
    | 'issue.transition.assigned',
  issue: { id: string; identifier: string }
): ToolResult | null {
  const byId = requireWriteCapability(config, capability, {
    issueId: issue.id,
  })
  if (byId === null || issue.identifier === issue.id) return byId
  return requireWriteCapability(config, capability, {
    issueId: issue.identifier,
  })
}

export async function handleWorkspaceGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workspaceGetSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const tenantRes = await client.tenants.retrieve(config.organizationId)
  if (tenantRes.error !== null) return toolError(tenantRes.error)

  const [projectsRes, workflowRes] = await Promise.all([
    client.projects.list(config.organizationId, { limit: 100 }),
    client.workflowStates.list(config.organizationId),
  ])
  if (projectsRes.error !== null) return toolError(projectsRes.error)
  if (workflowRes.error !== null) return toolError(workflowRes.error)

  const openStatuses = workflowRes.data.data
    .filter(
      (state) =>
        state.archivedAt === null &&
        state.category !== 'completed' &&
        state.category !== 'canceled'
    )
    .map((state) => state.key)

  const projectEntries = await Promise.all(
    projectsRes.data.data.map(async (project) => {
      const issueRes = await client.issues.list(config.organizationId, {
        project: project.id,
        ...(openStatuses.length > 0 ? { status: openStatuses } : {}),
        limit: 1,
      })
      const openIssueCount = issueRes.data?.total_count ?? 0
      return { project, openIssueCount }
    })
  )

  return toolSuccess(formatWorkspace(tenantRes.data, projectEntries), {
    tenant: tenantRes.data,
    projects: projectEntries,
  })
}

export async function handleProjectsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = projectsListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const query: ListProjectsQuery = {}
  if (parsed.data.status !== undefined) query.status = parsed.data.status
  if (parsed.data.lead !== undefined) query.lead = parsed.data.lead
  if (parsed.data.q !== undefined) query.q = parsed.data.q
  if (parsed.data.includeArchived !== undefined)
    query.includeArchived = parsed.data.includeArchived
  if (parsed.data.limit !== undefined) query.limit = parsed.data.limit

  const result = await client.projects.list(config.organizationId, query)
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatProjectList(result.data), {
    projects: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleProjectGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = projectGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const resolved = await resolveProjectId(
    client,
    config.organizationId,
    parsed.data.project
  )
  if (resolved.error !== null) return toolError(resolved.error)

  const result = await client.projects.retrieve(
    config.organizationId,
    resolved.id
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatProject(result.data), {
    project: result.data,
  })
}

export async function handleProjectOverviewGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = projectOverviewGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const resolved = await resolveProjectId(
    client,
    config.organizationId,
    parsed.data.project
  )
  if (resolved.error !== null) return toolError(resolved.error)

  const result = await client.projects.overview(
    config.organizationId,
    resolved.id
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatProjectOverview(result.data), {
    overview: result.data,
  })
}

export async function handleProjectCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = projectCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const input: CreateProjectInput = {
    name: parsed.data.name,
    ...(parsed.data.key !== undefined ? { key: parsed.data.key } : {}),
    ...(parsed.data.description !== undefined
      ? { description: parsed.data.description }
      : {}),
    ...(parsed.data.leadUserId !== undefined
      ? { leadUserId: parsed.data.leadUserId }
      : {}),
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(parsed.data.health !== undefined ? { health: parsed.data.health } : {}),
    ...(parsed.data.targetDate !== undefined
      ? { targetDate: parsed.data.targetDate }
      : {}),
    ...(parsed.data.defaultDependencySatisfiedWhen !== undefined
      ? {
          defaultDependencySatisfiedWhen:
            parsed.data.defaultDependencySatisfiedWhen,
        }
      : {}),
    ...(parsed.data.defaultWorkItemTypeId !== undefined
      ? { defaultWorkItemTypeId: parsed.data.defaultWorkItemTypeId }
      : {}),
  }

  const result = config.defaultUserId
    ? await client.projects.create(config.organizationId, input, {
        actorUserId: config.defaultUserId,
      })
    : await client.projects.create(config.organizationId, input)
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatProject(result.data), {
    project: result.data,
  })
}

export async function handleProjectUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = projectUpdateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const resolved = await resolveProjectId(
    client,
    config.organizationId,
    parsed.data.project
  )
  if (resolved.error !== null) return toolError(resolved.error)

  const input: UpdateProjectInput = {}
  if (parsed.data.archived !== undefined) input.archived = parsed.data.archived
  if (parsed.data.expectedRevision !== undefined)
    input.expectedRevision = parsed.data.expectedRevision
  if (parsed.data.identity !== undefined) input.identity = parsed.data.identity
  if (parsed.data.logo !== undefined) input.logo = parsed.data.logo
  if (parsed.data.identityObservation !== undefined)
    input.identityObservation = parsed.data.identityObservation
  if (parsed.data.refreshIdentity !== undefined)
    input.refreshIdentity = parsed.data.refreshIdentity
  if (parsed.data.detectFromDirectory) {
    const source = parsed.data.detectFromDirectory
    input.identityObservation = await discoverProjectIdentity(
      source.directory,
      source.rootPath,
      source.observedRevision
    )
  }
  if (parsed.data.name !== undefined) input.name = parsed.data.name
  if (parsed.data.key !== undefined) input.key = parsed.data.key
  if (parsed.data.description !== undefined)
    input.description = parsed.data.description
  if (parsed.data.leadUserId !== undefined)
    input.leadUserId = parsed.data.leadUserId
  if (parsed.data.status !== undefined) input.status = parsed.data.status
  if (parsed.data.health !== undefined) input.health = parsed.data.health
  if (parsed.data.targetDate !== undefined)
    input.targetDate = parsed.data.targetDate
  if (parsed.data.defaultDependencySatisfiedWhen !== undefined)
    input.defaultDependencySatisfiedWhen =
      parsed.data.defaultDependencySatisfiedWhen
  if (parsed.data.defaultWorkItemTypeId !== undefined)
    input.defaultWorkItemTypeId = parsed.data.defaultWorkItemTypeId

  const result = await client.projects.update(
    config.organizationId,
    resolved.id,
    input
  )
  if (result.error !== null) return toolError(result.error)

  const state =
    parsed.data.archived === undefined
      ? ''
      : result.data.archivedAt === null
        ? 'Restored. '
        : 'Archived. '
  return toolSuccess(`${state}${formatProject(result.data)}`, {
    project: result.data,
  })
}

export async function handleIssuesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issuesListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  let query: ListIssuesQuery
  try {
    query = issueListQuery(parsed.data)
  } catch (error) {
    return toolError({
      code: 'validation/invalid-arguments',
      message: error instanceof Error ? error.message : String(error),
    })
  }
  if (parsed.data.project !== undefined) query.project = parsed.data.project
  if (parsed.data.q !== undefined) query.q = parsed.data.q
  if (parsed.data.order !== undefined) {
    if (query.view) {
      const field = {
        updated: 'updatedAt',
        created: 'createdAt',
        priority: 'priority',
        manual: 'position',
        completed: 'completedAt',
      }[parsed.data.order]
      query.sort = [
        {
          field,
          direction:
            field === 'position' || field === 'priority' ? 'asc' : 'desc',
        },
      ]
    } else query.order = parsed.data.order
  }
  if (parsed.data.limit !== undefined) query.limit = parsed.data.limit
  if (parsed.data.startingAfter !== undefined)
    query.startingAfter = parsed.data.startingAfter

  const result = await client.issues.list(config.organizationId, query)
  if (result.error !== null) return toolError(result.error)

  // An empty filtered list looks the same for an unknown project and for a
  // project with no matching issues. Validate only the ambiguous case.
  if (query.project !== undefined && result.data.data.length === 0) {
    const project = await client.projects.retrieve(
      config.organizationId,
      query.project
    )
    if (project.error !== null) return toolError(project.error)
  }

  if (parsed.data.startingAfter !== undefined) {
    if (
      result.data.data.some((issue) => issue.id === parsed.data.startingAfter)
    ) {
      return toolError({
        code: 'projects/invalid-cursor',
        message: `Invalid cursor "${parsed.data.startingAfter}": pagination did not advance past this cursor.`,
      })
    }
    if (result.data.data.length === 0) {
      const cursorCheck = await client.issues.retrieve(
        config.organizationId,
        parsed.data.startingAfter
      )
      if (
        cursorCheck.error !== null ||
        cursorCheck.data.id !== parsed.data.startingAfter
      ) {
        return toolError({
          code: 'projects/invalid-cursor',
          message: `Invalid cursor "${parsed.data.startingAfter}": cursor was not found in this organization.`,
        })
      }
    }
  }

  const nextCursor = result.data.has_more
    ? (result.data.data.at(-1)?.id ?? null)
    : null
  const formatted = formatIssueList(result.data)
  const text = nextCursor
    ? `${formatted}\nMore: call again with cursor "${nextCursor}".`
    : formatted

  return toolSuccess(text, {
    issues: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
    nextCursor,
  })
}

export async function handleIssueGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const includeComments = parsed.data.includeComments !== false

  const [result, collected] = await Promise.all([
    client.issues.retrieve(config.organizationId, parsed.data.issue),
    includeComments
      ? collectIssueComments(client, config.organizationId, parsed.data.issue)
      : Promise.resolve(null),
  ])

  if (result.error !== null) return toolError(result.error)
  if (collected && collected.error !== null) return toolError(collected.error)

  const commentsData = collected?.data.comments
  if (!includeComments || !commentsData)
    return toolSuccess(formatIssue(result.data), { issue: result.data })

  const continuationText = formatContinuation({
    noun: 'comments',
    nounSingular: 'comment',
    shown: commentsData.length,
    startedAfter: collected.data.startedAfter,
    totalCount: collected.data.totalCount,
    stoppedBy: collected.data.stoppedBy,
    continuation: collected.data,
    tool: 'issue_comment.list',
    args: [{ name: 'issue', value: parsed.data.issue }],
    cursorParam: 'startingAfter',
  })
  const text = [
    formatIssue(result.data),
    '',
    formatComments(commentsData),
    ...(continuationText !== null ? ['', continuationText] : []),
  ].join('\n')

  return toolSuccess(text, {
    issue: result.data,
    comments: commentsData,
    commentTotalCount: collected.data.totalCount,
    hasMore: collected.data.hasMore,
    nextStartingAfter: collected.data.next,
  })
}

export async function handleIssueDependenciesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueDependenciesListSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })

  const result = await client.issueDependencies.list(
    config.organizationId,
    parsed.data.issue
  )
  if (result.error !== null) return toolError(result.error)

  const lines = [
    ...result.data.predecessors.map(
      (dependency) =>
        `Blocked by ${dependency.predecessorIssueId} (${dependency.type})`
    ),
    ...result.data.successors.map(
      (dependency) =>
        `Blocks ${dependency.successorIssueId} (${dependency.type})`
    ),
  ]

  return toolSuccess(
    lines.length ? lines.join('\n') : 'No dependencies recorded.',
    { dependencies: result.data }
  )
}

export async function handleIssueDependencyCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const depAuthz = requireWriteCapability(config, 'issue.update')
  if (depAuthz) return depAuthz

  const parsed = issueDependencyCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })

  const { ref, ...input } = parsed.data
  const target = ref ?? input.successorIssueId
  const result = await client.issueDependencies.create(
    config.organizationId,
    target,
    input
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(
    `Created ${result.data.type} dependency ${result.data.predecessorIssueId} → ${result.data.successorIssueId}.`,
    { dependency: result.data }
  )
}

export async function handleIssueRelationCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const authz = requireWriteCapability(config, 'issue.update')
  if (authz) return authz
  const parsed = issueRelationCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.message,
    })
  const { issue, ...input } = parsed.data
  const result = await client.issueRelations.create(
    config.organizationId,
    issue,
    { ...input, actorUserId: config.defaultUserId }
  )
  return result.error
    ? toolError(result.error)
    : toolSuccess('Issue relation added.', { relation: result.data })
}

export async function handleIssueMarkDuplicate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const authz = requireWriteCapability(config, 'issue.update')
  if (authz) return authz
  const parsed = issueMarkDuplicateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.message,
    })
  const { issue, ...input } = parsed.data
  const result = await client.issues.markDuplicate(
    config.organizationId,
    issue,
    input
  )
  if (result.error !== null) return toolError(result.error)
  const message = result.data.statusChanged
    ? `Marked ${result.data.duplicate.identifier} as a duplicate of ${result.data.canonical.identifier}.`
    : `Marked ${result.data.duplicate.identifier} as a duplicate of ${result.data.canonical.identifier}. Its status was kept because no canceled state exists.`
  return toolSuccess(message, { result: result.data })
}

export async function handleIssueRelationDelete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const authz = requireWriteCapability(config, 'issue.update')
  if (authz) return authz
  const parsed = issueLinkDeleteSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.message,
    })
  const result = await client.issueRelations.delete(
    config.organizationId,
    parsed.data.issue,
    parsed.data.id
  )
  return result.error
    ? toolError(result.error)
    : toolSuccess('Issue relation removed.', { deleted: result.data })
}

export async function handleIssueDependencyDelete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const authz = requireWriteCapability(config, 'issue.update')
  if (authz) return authz
  const parsed = issueLinkDeleteSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.message,
    })
  const result = await client.issueDependencies.delete(
    config.organizationId,
    parsed.data.issue,
    parsed.data.id
  )
  return result.error
    ? toolError(result.error)
    : toolSuccess('Issue dependency removed.', { deleted: result.data })
}

export async function handleIssueBrief(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueBriefSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })

  const issueResult = await client.issues.retrieve(
    config.organizationId,
    parsed.data.ref
  )
  if (issueResult.error !== null) return toolError(issueResult.error)

  const issue = issueResult.data
  const [
    commentsResult,
    subIssuesResult,
    relationsResult,
    parentResult,
    statesResult,
    developmentLinksResult,
    attachmentsResult,
  ] = await Promise.all([
    collectIssueComments(client, config.organizationId, issue.id),
    client.issues.list(config.organizationId, { parent: issue.id, limit: 100 }),
    client.issueRelations.list(config.organizationId, issue.id),
    issue.parentIssueId
      ? client.issues.retrieve(config.organizationId, issue.parentIssueId)
      : Promise.resolve(null),
    client.workflowStates.list(config.organizationId),
    client.developmentLinks.list(config.organizationId, issue.id),
    client.recordAttachments.list(config.organizationId, {
      resourceType: 'issue',
      resourceId: issue.id,
      includeComments: true,
    }),
  ])

  const notes: string[] = []
  if (commentsResult.error !== null) notes.push('Comments could not be loaded.')
  if (subIssuesResult.error !== null)
    notes.push('Sub-issues could not be loaded.')
  if (parentResult && parentResult.error !== null)
    notes.push('Parent issue could not be loaded.')
  if (statesResult.error !== null)
    notes.push('Workflow states could not be loaded.')
  if (developmentLinksResult.error !== null)
    notes.push('Development links could not be loaded.')

  let links: AgentBriefLink[] | undefined
  if (relationsResult.error !== null) {
    notes.push('Links could not be loaded.')
  } else {
    const linkedIssues = await Promise.all(
      relationsResult.data.data.map(async (relation) => {
        const issueId =
          relation.sourceIssueId === issue.id
            ? relation.targetIssueId
            : relation.sourceIssueId
        const linkedResult = await client.issues.retrieve(
          config.organizationId,
          issueId
        )
        return linkedResult.error === null
          ? {
              relation: relation.type.replaceAll('-', ' '),
              issue: linkedResult.data,
            }
          : null
      })
    )
    if (linkedIssues.some((linked) => linked === null))
      notes.push('Some linked issues could not be loaded.')
    links = linkedIssues.flatMap((linked) =>
      linked
        ? [
            {
              relation: linked.relation,
              identifier: linked.issue.identifier,
              title: linked.issue.title,
            },
          ]
        : []
    )
  }

  const collectedComments =
    commentsResult.error === null ? commentsResult.data : null
  const attachmentsEnvelope =
    attachmentsResult.error === null ? attachmentsResult.data : null
  const briefAttachments: AgentBriefAttachment[] = [
    ...(attachmentsEnvelope?.attachments.map((attachment) => ({
      name: attachment.name,
      contentType: attachment.contentType,
      sizeBytes: attachment.sizeBytes,
      fileId: attachment.fileId,
      inspectability: attachment.inspectability,
    })) ?? []),
    ...(attachmentsEnvelope?.commentAttachments.flatMap((group) =>
      group.attachments.map((attachment) => ({
        name: attachment.name,
        contentType: attachment.contentType,
        sizeBytes: attachment.sizeBytes,
        fileId: attachment.fileId,
        commentId: group.commentId,
        inspectability: attachment.inspectability,
      }))
    ) ?? []),
  ]
  const attachmentNoticeParts: string[] = []
  if (
    attachmentsEnvelope?.truncated === true &&
    attachmentsEnvelope.truncationReason !== null
  )
    attachmentNoticeParts.push(
      `Attachment list truncated (${truncationReasonLabel(attachmentsEnvelope.truncationReason)}).`
    )
  if (attachmentsEnvelope !== null && attachmentsEnvelope.unavailableCount > 0)
    attachmentNoticeParts.push(
      `${attachmentsEnvelope.unavailableCount} attachment${attachmentsEnvelope.unavailableCount === 1 ? '' : 's'} unavailable.`
    )
  const attachmentContinuation =
    attachmentsEnvelope === null
      ? null
      : formatAttachmentContinuation(attachmentsEnvelope, [
          { name: 'resourceType', value: 'issue' },
          { name: 'resourceId', value: issue.id },
          { name: 'includeComments', value: true },
        ])
  const attachmentNotice =
    attachmentNoticeParts.length > 0 || attachmentContinuation !== null
      ? [
          ...(attachmentNoticeParts.length > 0
            ? [attachmentNoticeParts.join(' ')]
            : []),
          ...(attachmentContinuation !== null ? [attachmentContinuation] : []),
        ].join('\n\n')
      : null
  const brief = formatAgentBrief({
    issue,
    goalLabel: issue.goal?.name,
    externalWorkItems: issue.externalWorkItems,
    comments: collectedComments?.comments,
    commentNotice:
      collectedComments === null
        ? null
        : formatContinuation({
            noun: 'comments',
            nounSingular: 'comment',
            shown: collectedComments.comments.length,
            startedAfter: collectedComments.startedAfter,
            totalCount: collectedComments.totalCount,
            stoppedBy: collectedComments.stoppedBy,
            continuation: collectedComments,
            tool: 'issue_comment.list',
            args: [{ name: 'issue', value: issue.identifier }],
            cursorParam: 'startingAfter',
          }),
    parentIssue: parentResult?.data,
    subIssues: subIssuesResult.data?.data,
    links,
    developmentLinks: developmentLinksResult.data?.data,
    attachments: briefAttachments,
    attachmentNotice,
    attachmentFailure:
      attachmentsResult.error === null
        ? null
        : `${attachmentsResult.error.code}: ${attachmentsResult.error.message}`,
    doneStatusKeys: statesResult.data?.data
      .filter((state) => state.category === 'completed')
      .map((state) => state.key),
  })
  const completeBrief =
    notes.length > 0 ? `${brief}\n\n> Note: ${notes.join(' ')}` : brief

  return toolSuccess(completeBrief, { brief: completeBrief })
}

export async function handleIssueDevelopmentLink(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueDevelopmentLinkSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  // The API body is strict; the issue ref travels in the path only.
  const { ref, ...input } = parsed.data
  const resolved = await client.issues.retrieve(config.organizationId, ref)
  if (resolved.error !== null) return toolError(resolved.error)
  const linkAuthz = requireAssignedIssue(
    config,
    'development_link.create.assigned',
    resolved.data
  )
  if (linkAuthz) return linkAuthz
  const result = await client.developmentLinks.create(
    config.organizationId,
    ref,
    config.principal
      ? {
          ...input,
          executionId: config.principal.grant.executionId,
          runId: config.principal.grant.runId,
        }
      : input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(
    `${result.data.kind}: ${result.data.label ?? result.data.url}`,
    { developmentLink: result.data }
  )
}

export async function handleIssueDevelopmentLinks(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueDevelopmentLinksSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const result = await client.developmentLinks.list(
    config.organizationId,
    parsed.data.ref
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(
    result.data.data
      .map((link) => `${link.kind}: ${link.label ?? link.url}`)
      .join('\n') || 'No development links.',
    { developmentLinks: result.data.data }
  )
}

/** In-memory per-MCP-session count of issues created without goal or parent. */
let ungroupedIssuesCreated = 0

export function resetUngroupedIssueCounter(): void {
  ungroupedIssuesCreated = 0
}

const UNKNOWN_TYPE_CODE = 'projects/work-item-type-not-found'

/** Words sent as an Issue type that are a kind of work on a task. */
const TYPE_WORK_KINDS: Readonly<Record<string, WorkKind>> = {
  documentation: 'documentation',
  testing: 'testing',
  refactor: 'refactor',
  research: 'investigation',
}

/**
 * The error of an Issue write. For a type that does not exist, it lists the
 * types of the workspace; the API says only that the type was not found.
 */
async function issueWriteError(
  client: ProjectsOperatorClient,
  config: Config,
  action: 'create' | 'update',
  typeKey: string | undefined,
  error: Extract<Parameters<typeof toolError>[0], object>
): Promise<ToolResult> {
  if (error.code !== UNKNOWN_TYPE_CODE || typeKey === undefined)
    return toolError(error)
  const list = await client.workItemTypes.list(config.organizationId)
  if (list.error !== null) return toolError(error)
  const types = list.data.data
    .filter((type) => type.archivedAt === null)
    .map((type) => type.key)
  // The missing type is another one, such as the parent's.
  if (types.includes(typeKey)) return toolError(error)
  const workKind = TYPE_WORK_KINDS[typeKey.toLowerCase()]
  return refusal(error.code, {
    lines: () => [
      unknownIssueType(typeKey, types),
      ...(workKind ? [workKindAdvice(workKind)] : []),
    ],
    shape: { resource: 'issue', action },
  })
}

/** The API gave no verdict: it was not reached, or could not answer. */
const NO_VERDICT_CODES = new Set([
  'network/offline',
  'network/timeout',
  'projects/api-unavailable',
  'projects/database-busy',
  'projects/identity-unavailable',
  'projects/invalid-response',
  // An API deployed before `POST /issues/check`.
  'projects/not-found',
])

/** A dry run stores nothing, so its answer has no Issue. */
const dryRunAnswer = (text: string) => toolSuccess(text, { lints: [] })
const uncheckedIssue = () => dryRunAnswer('type and Goal were not checked')

export async function handleIssueCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const issueAuthz = requireWriteCapability(config, 'issue.create')
  if (issueAuthz) return issueAuthz
  const parsed = issueCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const input: CreateIssueInput = {
    title: parsed.data.title,
    ...(parsed.data.templateId !== undefined
      ? { templateId: parsed.data.templateId }
      : {}),
    ...(parsed.data.summary !== undefined
      ? { summary: parsed.data.summary }
      : {}),
    ...(parsed.data.project !== undefined
      ? { projectId: parsed.data.project }
      : {}),
    ...(parsed.data.teamId !== undefined ? { teamId: parsed.data.teamId } : {}),
    ...(parsed.data.description !== undefined
      ? { description: parsed.data.description }
      : {}),
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(parsed.data.typeKey !== undefined
      ? { typeKey: parsed.data.typeKey }
      : {}),
    ...(parsed.data.workKind !== undefined
      ? { workKind: parsed.data.workKind }
      : {}),
    ...(parsed.data.goalId !== undefined ? { goalId: parsed.data.goalId } : {}),
    ...(parsed.data.customFields !== undefined
      ? { customFields: parsed.data.customFields }
      : {}),
    ...(parsed.data.priority !== undefined
      ? { priority: parsed.data.priority }
      : {}),
    ...(parsed.data.assigneeUserId !== undefined
      ? { assigneeUserId: parsed.data.assigneeUserId }
      : {}),
    ...(parsed.data.parentIssue !== undefined
      ? { parentIssueId: parsed.data.parentIssue }
      : {}),
    ...(parsed.data.estimate !== undefined
      ? { estimate: parsed.data.estimate }
      : {}),
    ...(parsed.data.plannedDurationMinutes !== undefined
      ? { plannedDurationMinutes: parsed.data.plannedDurationMinutes }
      : {}),
    ...(parsed.data.percentComplete !== undefined
      ? { percentComplete: parsed.data.percentComplete }
      : {}),
    ...(parsed.data.dueDate !== undefined
      ? { dueDate: parsed.data.dueDate }
      : {}),
    ...(parsed.data.labels !== undefined
      ? { labelIds: parsed.data.labels }
      : {}),
    ...(config.defaultUserId ? { creatorUserId: config.defaultUserId } : {}),
  }

  if (input.parentIssueId && !input.parentIssueId.startsWith('iss_')) {
    const parent = await client.issues.retrieve(
      config.organizationId,
      input.parentIssueId
    )
    if (parent.error)
      return parsed.data.dryRun && NO_VERDICT_CODES.has(parent.error.code)
        ? uncheckedIssue()
        : toolError(parent.error)
    input.parentIssueId = parent.data.id
  }
  const refused = (error: Parameters<typeof issueWriteError>[4]) =>
    issueWriteError(client, config, 'create', input.typeKey, error)
  if (parsed.data.dryRun) {
    const check = await client.issues.check(config.organizationId, input)
    if (check.error === null) return dryRunAnswer('The Issue can be created.')
    return NO_VERDICT_CODES.has(check.error.code)
      ? uncheckedIssue()
      : refused(check.error)
  }
  const result = await client.issues.create(config.organizationId, input)
  if (result.error !== null) return refused(result.error)

  const lints = lintIssue({
    title: result.data.title,
    description: result.data.description ?? null,
    summary: result.data.summary ?? null,
    userSuppliedTitle: parsed.data.titleSource === 'user',
  })
  if (!parsed.data.goalId && !parsed.data.parentIssue) {
    ungroupedIssuesCreated += 1
    lints.push(
      ...lintUngroupedIssues({ ungroupedCount: ungroupedIssuesCreated })
    )
  }
  return toolSuccess(withLintWarnings(formatIssue(result.data), lints), {
    issue: result.data,
    lints,
  })
}

export async function handleIssueUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueUpdateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const worker = effectiveAuthorityRole(config) !== 'orchestrator'
  const statusOnly =
    parsed.data.status !== undefined &&
    Object.keys(parsed.data).every((key) =>
      ['issue', 'status', 'expectedRevision'].includes(key)
    )
  const explicitGrant = config.principal?.capabilities?.includes(
    statusOnly ? 'issue.transition' : 'issue.update'
  )
  if (worker && !explicitGrant) {
    if (
      !parsed.data.status ||
      Object.keys(parsed.data).some(
        (key) => !['issue', 'status', 'expectedRevision'].includes(key)
      )
    )
      return toolError({
        code: 'auth/forbidden-capability',
        message:
          'Workers may only transition their assigned issue to in_progress or in_review.',
      })
    const issue = await client.issues.retrieve(
      config.organizationId,
      parsed.data.issue
    )
    if (issue.error) return toolError(issue.error)
    if (
      !['in_progress', 'in_review'].includes(parsed.data.status) &&
      !config.principal?.extraIssueGrants?.some(
        (grant) =>
          grant.issueId === issue.data.id &&
          grant.capability === 'issue.transition'
      )
    )
      return toolError({
        code: 'auth/forbidden-capability',
        message:
          'An explicit issue.transition grant is required for this status.',
      })
    const authz = requireAssignedIssue(
      config,
      'issue.transition.assigned',
      issue.data
    )
    if (authz) return authz
  } else {
    const authz = requireWriteCapability(
      config,
      statusOnly ? 'issue.transition' : 'issue.update'
    )
    if (authz) return authz
  }
  const input: UpdateIssueInput = {}
  if (parsed.data.title !== undefined) input.title = parsed.data.title
  if (parsed.data.summary !== undefined) input.summary = parsed.data.summary
  if (parsed.data.project !== undefined) input.projectId = parsed.data.project
  if (parsed.data.description !== undefined)
    input.description = parsed.data.description
  if (parsed.data.status !== undefined) input.status = parsed.data.status
  if (parsed.data.typeKey !== undefined) input.typeKey = parsed.data.typeKey
  if (parsed.data.workKind !== undefined) input.workKind = parsed.data.workKind
  if (parsed.data.goalId !== undefined) input.goalId = parsed.data.goalId
  if (parsed.data.customFields !== undefined)
    input.customFields = parsed.data.customFields
  if (parsed.data.priority !== undefined) input.priority = parsed.data.priority
  if (parsed.data.assigneeUserId !== undefined)
    input.assigneeUserId = parsed.data.assigneeUserId
  if (parsed.data.parentIssue !== undefined)
    input.parentIssueId = parsed.data.parentIssue
  if (parsed.data.estimate !== undefined) input.estimate = parsed.data.estimate
  if (parsed.data.plannedDurationMinutes !== undefined)
    input.plannedDurationMinutes = parsed.data.plannedDurationMinutes
  if (parsed.data.percentComplete !== undefined)
    input.percentComplete = parsed.data.percentComplete
  if (parsed.data.dueDate !== undefined) input.dueDate = parsed.data.dueDate
  if (parsed.data.labels !== undefined) input.labelIds = parsed.data.labels
  if (parsed.data.introducedInReleaseId !== undefined)
    input.introducedInReleaseId = parsed.data.introducedInReleaseId
  if (parsed.data.expectedRevision !== undefined)
    input.expectedRevision = parsed.data.expectedRevision
  if (!worker && !config.principal && config.defaultUserId)
    input.actorUserId = config.defaultUserId
  if (input.parentIssueId && !input.parentIssueId.startsWith('iss_')) {
    const parent = await client.issues.retrieve(
      config.organizationId,
      input.parentIssueId
    )
    if (parent.error) return toolError(parent.error)
    input.parentIssueId = parent.data.id
  }

  const result = await client.issues.update(
    config.organizationId,
    parsed.data.issue,
    input
  )
  if (result.error !== null) {
    if (result.error.code === UNKNOWN_TYPE_CODE)
      return issueWriteError(
        client,
        config,
        'update',
        input.typeKey,
        result.error
      )
    if (result.error.param === 'status' && result.error.description)
      return toolError({
        ...result.error,
        message: `status: ${result.error.description}`,
      })
    const warning = dependencyOrderWarningSchema.safeParse(
      (result.error.details as { dependencyWarning?: unknown } | undefined)
        ?.dependencyWarning
    )
    if (warning.success)
      return toolError({
        ...result.error,
        message: `${result.error.message}\n${formatDependencyWarning(warning.data)}`,
      })
    return toolError(result.error)
  }

  const lints =
    parsed.data.title !== undefined ||
    parsed.data.description !== undefined ||
    parsed.data.summary !== undefined
      ? lintIssue({
          title: result.data.title,
          description: result.data.description ?? null,
          summary: result.data.summary ?? null,
        })
      : []
  return toolSuccess(withLintWarnings(formatIssue(result.data), lints), {
    issue: result.data,
    lints,
  })
}

export async function handleIssueComment(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueCommentSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  // Agent comments are attributed like agent-created Issues: the API records
  // the agent actor and resolves its owning user from the agent's Run.
  const { issue, ...content } = parsed.data
  const resolved = await client.issues.retrieve(config.organizationId, issue)
  if (resolved.error !== null) return toolError(resolved.error)
  const commentAuthz = requireAssignedIssue(
    config,
    'issue.comment.write',
    resolved.data
  )
  if (commentAuthz) return commentAuthz
  const result = await client.comments.create(config.organizationId, issue, {
    ...content,
    ...(config.defaultUserId && !config.principal
      ? { authorUserId: config.defaultUserId }
      : {}),
  })
  if (result.error !== null) return toolError(result.error)

  const lints = lintComment({ body: parsed.data.body ?? '' })
  return toolSuccess(withLintWarnings(formatComment(result.data), lints), {
    comment: result.data,
    lints,
  })
}

export async function handleIssueComments(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueCommentsSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const collected = await collectIssueComments(
    client,
    config.organizationId,
    parsed.data.issue,
    {
      maxTotal: parsed.data.limit ?? MAX_INTAKE_COMMENTS,
      ...(parsed.data.order ? { order: parsed.data.order } : {}),
      ...(parsed.data.startingAfter !== undefined
        ? { startingAfter: parsed.data.startingAfter }
        : {}),
    }
  )
  if (collected.error !== null) return toolError(collected.error)

  const continuationText = formatContinuation({
    noun: 'comments',
    nounSingular: 'comment',
    shown: collected.data.comments.length,
    startedAfter: collected.data.startedAfter,
    totalCount: collected.data.totalCount,
    stoppedBy: collected.data.stoppedBy,
    continuation: collected.data,
    tool: 'issue_comment.list',
    args: [
      { name: 'issue', value: parsed.data.issue },
      ...(parsed.data.order
        ? [{ name: 'order', value: parsed.data.order }]
        : []),
      ...(parsed.data.limit !== undefined
        ? [{ name: 'limit', value: parsed.data.limit }]
        : []),
    ],
    cursorParam: 'startingAfter',
  })
  const text = [
    formatComments(collected.data.comments),
    ...(continuationText !== null ? ['', continuationText] : []),
  ].join('\n')

  return toolSuccess(text, {
    comments: collected.data.comments,
    commentTotalCount: collected.data.totalCount,
    hasMore: collected.data.hasMore,
    nextStartingAfter: collected.data.next,
  })
}

export async function handleIssueEvents(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issueEventsSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.issues.events.list(
    config.organizationId,
    parsed.data.issue
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatIssueEventList(result.data), {
    events: result.data.data,
  })
}

export async function handleLabelsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = labelsListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.labels.list(config.organizationId)
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatLabelList(result.data), {
    labels: result.data.data,
  })
}

export async function handleWorkItemTypesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workItemTypesListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.workItemTypes.list(config.organizationId)
  if (result.error !== null) return toolError(result.error)

  const activeTypes = result.data.data.filter(
    (type) => type.archivedAt === null
  )
  return toolSuccess(
    formatWorkItemTypeList({
      ...result.data,
      data: activeTypes,
    }),
    {
      workItemTypes: activeTypes,
    }
  )
}

export async function handleWorkItemTypeCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workItemTypeCreateSchema.safeParse(args)
  if (!parsed.success) return workItemTypeInputError(parsed.error)
  const result = await client.workItemTypes.create(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Created work item type ${result.data.name}.`, {
    workItemType: result.data,
  })
}

export async function handleWorkItemTypeUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workItemTypeUpdateSchema.safeParse(args)
  if (!parsed.success) return workItemTypeInputError(parsed.error)
  const { typeId, ...input } = parsed.data
  const result = await client.workItemTypes.update(
    config.organizationId,
    typeId,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Updated work item type ${result.data.name}.`, {
    workItemType: result.data,
  })
}

export async function handleWorkItemTypeArchive(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workItemTypeArchiveSchema.safeParse(args)
  if (!parsed.success) return workItemTypeInputError(parsed.error)
  const result = await client.workItemTypes.delete(
    config.organizationId,
    parsed.data.typeId
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Archived work item type ${result.data.id}.`, {
    archived: result.data,
  })
}

function workItemTypeInputError(error: { issues: Array<{ message: string }> }) {
  return toolError({
    code: 'validation/invalid-arguments',
    message: error.issues.map((issue) => issue.message).join(', '),
  })
}

export async function handleWorkflowStatesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workflowStatesListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.workflowStates.list(
    config.organizationId,
    parsed.data.teamId ? { teamId: parsed.data.teamId } : {}
  )
  if (result.error !== null) return toolError(result.error)

  const activeStates = result.data.data.filter(
    (state) => state.archivedAt === null
  )
  return toolSuccess(
    formatWorkflowStateList({
      ...result.data,
      data: activeStates,
    }),
    {
      workflowStates: activeStates,
    }
  )
}

export async function handleWorkflowStateCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workflowStateCreateSchema.safeParse(args)
  if (!parsed.success) return workflowInputError(parsed.error)
  const result = await client.workflowStates.create(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Created workflow state ${result.data.name}.`, {
    workflowState: result.data,
  })
}

export async function handleWorkflowStateUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workflowStateUpdateSchema.safeParse(args)
  if (!parsed.success) return workflowInputError(parsed.error)
  const { stateId, ...input } = parsed.data
  const result = await client.workflowStates.update(
    config.organizationId,
    stateId,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Updated workflow state ${result.data.name}.`, {
    workflowState: result.data,
  })
}

export async function handleWorkflowStateReorder(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workflowStateReorderSchema.safeParse(args)
  if (!parsed.success) return workflowInputError(parsed.error)
  const result = await client.workflowStates.reorder(
    config.organizationId,
    parsed.data.stateIds
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatWorkflowStateList(result.data), {
    workflowStates: result.data.data,
  })
}

export async function handleWorkflowStateArchive(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workflowStateArchiveSchema.safeParse(args)
  if (!parsed.success) return workflowInputError(parsed.error)
  const result = await client.workflowStates.delete(
    config.organizationId,
    parsed.data.stateId
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Archived workflow state ${result.data.id}.`, {
    archived: result.data,
  })
}

function workflowInputError(error: { issues: Array<{ message: string }> }) {
  return toolError({
    code: 'validation/invalid-arguments',
    message: error.issues.map((issue) => issue.message).join(', '),
  })
}

export async function handleLabelCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = labelCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.labels.create(config.organizationId, {
    name: parsed.data.name,
    ...(parsed.data.color !== undefined ? { color: parsed.data.color } : {}),
    ...(parsed.data.description !== undefined
      ? { description: parsed.data.description }
      : {}),
    ...(parsed.data.parentId !== undefined
      ? { parentId: parsed.data.parentId }
      : {}),
    ...(parsed.data.isGroup !== undefined
      ? { isGroup: parsed.data.isGroup }
      : {}),
  })
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatLabel(result.data), {
    label: result.data,
  })
}

export async function handleLabelUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = labelUpdateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues.map((issue) => issue.message).join(', '),
    })

  const { labelId, ...input } = parsed.data
  const result = await client.labels.update(
    config.organizationId,
    labelId,
    input
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatLabel(result.data), { label: result.data })
}

export async function handleLabelDelete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = labelDeleteSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues.map((issue) => issue.message).join(', '),
    })

  const result = await client.labels.delete(
    config.organizationId,
    parsed.data.labelId
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(`Deleted label ${result.data.id}.`, {
    deleted: result.data,
  })
}

export async function handleCaptureCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const captureAuthz = requireWriteCapability(config, 'followup.propose')
  if (captureAuthz) return captureAuthz
  const parsed = captureCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const project = parsed.data.projectKey
    ? await resolveProjectId(
        client,
        config.organizationId,
        parsed.data.projectKey
      )
    : null
  if (project?.error) return toolError(project.error)
  const result = await client.captures.create(config.organizationId, {
    title: parsed.data.title,
    ...(parsed.data.body !== undefined ? { body: parsed.data.body } : {}),
    ...(project?.id ? { projectId: project.id } : {}),
    source: 'mcp',
    createdBy: config.defaultUserId ?? 'mcp',
  })
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`${result.data.title}`, { capture: result.data })
}

export async function handleCapturesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = capturesListSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const result = await client.captures.list(config.organizationId, {
    status: parsed.data.status ?? 'inbox',
  })
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(
    result.data.data.map((capture) => capture.title).join('\n') ||
      '0 captures found.',
    { captures: result.data.data }
  )
}

export async function handleCapturePromote(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const promoteAuthz = requireWriteCapability(config, 'issue.create')
  if (promoteAuthz) return promoteAuthz
  const parsed = capturePromoteSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join(', '),
    })
  const project = await resolveProjectId(
    client,
    config.organizationId,
    parsed.data.projectKey
  )
  if (project.error) return toolError(project.error)
  const result = await client.captures.promote(
    config.organizationId,
    parsed.data.id,
    {
      projectId: project.id,
      ...(parsed.data.typeKey ? { typeKey: parsed.data.typeKey } : {}),
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(config.defaultUserId ? { creatorUserId: config.defaultUserId } : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatIssue(result.data), { issue: result.data })
}

export async function handleGoalsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = goalsListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const { status, q, limit, after } = parsed.data
  const filters = {
    ...(status !== undefined ? { status } : {}),
    ...(q ? { q } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(after ? { after } : {}),
  }
  const projectId = parsed.data.projectId ?? config.principal?.grant.projectId
  const result = await client.goals.listAll(config.organizationId, {
    ...filters,
    ...(projectId ? { projectId } : {}),
  })
  if (result.error !== null) return toolError(result.error)

  const nextCursor = result.data.has_more
    ? (result.data.data.at(-1)?.id ?? result.data.next_cursor ?? null)
    : null
  const formatted = formatGoalList(result.data.data)
  const text = nextCursor
    ? `${formatted}\nMore: call again with cursor "${nextCursor}".`
    : formatted
  return toolSuccess(text, {
    goals: result.data.data,
    nextCursor,
  })
}

export async function handleGoalGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = goalGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.goals.retrieve(
    config.organizationId,
    parsed.data.goal
  )
  if (result.error !== null) return toolError(result.error)

  const [members, attachments] = await Promise.all([
    collectGoalMembers(client, config.organizationId, parsed.data.goal, {
      ...(parsed.data.membersStartingAfter !== undefined
        ? { startingAfter: parsed.data.membersStartingAfter }
        : {}),
    }),
    client.recordAttachments.list(config.organizationId, {
      resourceType: 'goal',
      resourceId: result.data.id,
    }),
  ])
  if (members.error !== null) return toolError(members.error)

  const notes: string[] = []
  if (attachments.error !== null)
    notes.push(
      `Attachments could not be listed. Attachment evidence is unreviewed. Reason: ${attachments.error.code}: ${attachments.error.message}`
    )

  const memberContinuation = formatContinuation({
    noun: 'member issues',
    nounSingular: 'member issue',
    shown: members.data.issues.length,
    startedAfter: members.data.startedAfter,
    totalCount: members.data.totalCount,
    stoppedBy: members.data.stoppedBy,
    continuation: members.data,
    tool: 'goal.get',
    args: [{ name: 'goal', value: parsed.data.goal }],
    cursorParam: 'membersStartingAfter',
  })
  const attachmentNoticeParts: string[] = []
  if (
    attachments.error === null &&
    attachments.data.truncated &&
    attachments.data.truncationReason !== null
  )
    attachmentNoticeParts.push(
      `Attachment list truncated (${truncationReasonLabel(attachments.data.truncationReason)}).`
    )
  if (attachments.error === null && attachments.data.unavailableCount > 0)
    attachmentNoticeParts.push(
      `${attachments.data.unavailableCount} attachment${attachments.data.unavailableCount === 1 ? '' : 's'} unavailable.`
    )
  const attachmentContinuation =
    attachments.error === null
      ? formatAttachmentContinuation(attachments.data, [
          { name: 'resourceType', value: 'goal' },
          { name: 'resourceId', value: result.data.id },
        ])
      : null
  const text = [
    formatGoal(result.data),
    '',
    members.data.issues.length > 0
      ? [
          `Member issues (${members.data.issues.length}):`,
          ...members.data.issues.map(formatIssueLine),
        ].join('\n')
      : '0 member issues.',
    ...(memberContinuation !== null ? ['', memberContinuation] : []),
    ...(attachments.error === null
      ? [
          '',
          formatRecordAttachmentList({
            attachments: attachments.data.attachments,
            commentAttachments: attachments.data.commentAttachments,
            unavailableCount: attachments.data.unavailableCount,
          }),
          ...(attachmentContinuation !== null
            ? ['', attachmentContinuation]
            : []),
        ]
      : []),
    ...(notes.length > 0 ? ['', `> Note: ${notes.join(' ')}`] : []),
  ].join('\n')

  return toolSuccess(text, {
    goal: { ...result.data, issues: members.data.issues },
    memberIssueTotalCount: members.data.totalCount,
    hasMore: members.data.hasMore,
    nextStartingAfter: members.data.next,
    ...(attachments.error === null
      ? {
          attachments: attachments.data.attachments,
          attachmentNotice:
            attachmentNoticeParts.length > 0
              ? attachmentNoticeParts.join(' ')
              : null,
        }
      : {}),
  })
}

export async function handleCyclesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = cyclesListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.cycles.list(config.organizationId, {
    ...(parsed.data.projectId !== undefined
      ? { projectId: parsed.data.projectId }
      : {}),
    ...(parsed.data.teamId !== undefined ? { teamId: parsed.data.teamId } : {}),
    ...(parsed.data.current
      ? { status: 'active' as const }
      : parsed.data.status !== undefined
        ? { status: parsed.data.status }
        : {}),
  })
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatCycleList(result.data.data), {
    cycles: result.data.data,
  })
}

export async function handleCycleGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = cycleGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.cycles.retrieve(
    config.organizationId,
    parsed.data.cycle
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatCycle(result.data), {
    cycle: result.data,
  })
}

export async function handleCycleCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = cycleCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues.map((issue) => issue.message).join(', '),
    })

  const result = await client.cycles.create(config.organizationId, {
    ...parsed.data,
    ...(config.defaultUserId ? { actorUserId: config.defaultUserId } : {}),
  })
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatCycle(result.data), { cycle: result.data })
}

export async function handleCycleUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = cycleUpdateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues.map((issue) => issue.message).join(', '),
    })

  const { cycle, ...input } = parsed.data
  const result = await client.cycles.update(config.organizationId, cycle, {
    ...input,
    ...(config.defaultUserId ? { actorUserId: config.defaultUserId } : {}),
  })
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatCycle(result.data), { cycle: result.data })
}

export async function handleCycleDelete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = cycleGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues.map((issue) => issue.message).join(', '),
    })

  const result = await client.cycles.delete(
    config.organizationId,
    parsed.data.cycle
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Deleted cycle ${result.data.id}.`, {
    deleted: result.data,
  })
}

export async function handleTaskListsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = taskListsListSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.taskLists.list(
    config.organizationId,
    parsed.data.projectId,
    {
      ...(parsed.data.includeArchived !== undefined
        ? { includeArchived: parsed.data.includeArchived }
        : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatTaskListList(result.data.data), {
    taskLists: result.data.data,
  })
}

export async function handleTimeEntriesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = timeEntriesListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const timeClient = await getTimeOperatorClient(config, client)
  if (timeClient && parsed.data.billable === undefined) {
    const context = toTimeContext(
      parsed.data.projectId ?? undefined,
      parsed.data.issueId ?? undefined
    )
    const toDateOnly = (value: unknown): string | undefined => {
      if (value === undefined) return undefined
      if (typeof value === 'number') return unixToDateOnly(value)
      if (typeof value === 'string') {
        const trimmed = value.trim()
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
        const parsedDate = Date.parse(trimmed)
        if (!Number.isNaN(parsedDate))
          return new Date(parsedDate).toISOString().slice(0, 10)
        const asNumber = Number(trimmed)
        if (Number.isSafeInteger(asNumber)) return unixToDateOnly(asNumber)
        return undefined
      }
      return undefined
    }
    const timeResult = await timeClient.entries.list(config.organizationId, {
      ...(parsed.data.userId !== undefined
        ? { workerId: parsed.data.userId }
        : {}),
      ...(toDateOnly(parsed.data.from)
        ? { from: toDateOnly(parsed.data.from) as string }
        : {}),
      ...(toDateOnly(parsed.data.to)
        ? { to: toDateOnly(parsed.data.to) as string }
        : {}),
      ...context,
      ...(parsed.data.approvalStatus !== undefined
        ? { approvalStatus: parsed.data.approvalStatus }
        : {}),
    })
    if (timeResult.error !== null) return toolError(timeResult.error)
    const lines = timeResult.data.data.map((entry) => {
      const contextId = entry.contextId ?? entry.parentContextId ?? ''
      const duration =
        entry.durationMinutes !== null ? ` ${entry.durationMinutes}m` : ''
      return `${entry.id.padEnd(16)} @${entry.workerId.padEnd(16)} ${contextId}${duration}  ${entry.workDate}`
    })
    const text =
      lines.length === 0
        ? '0 time entries found.'
        : `${lines.length} time entries:\n${lines.join('\n')}`
    return toolSuccess(text, { timeEntries: timeResult.data.data })
  }

  const result = await client.timeEntries.list(config.organizationId, {
    ...(parsed.data.userId !== undefined ? { userId: parsed.data.userId } : {}),
    ...(parsed.data.projectId !== undefined
      ? { projectId: parsed.data.projectId }
      : {}),
    ...(parsed.data.issueId !== undefined
      ? { issueId: parsed.data.issueId }
      : {}),
    ...(parsed.data.from !== undefined ? { from: parsed.data.from } : {}),
    ...(parsed.data.to !== undefined ? { to: parsed.data.to } : {}),
    ...(parsed.data.billable !== undefined
      ? { billable: parsed.data.billable }
      : {}),
    ...(parsed.data.approvalStatus !== undefined
      ? { approvalStatus: parsed.data.approvalStatus }
      : {}),
  })
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatTimeEntryList(result.data.data), {
    timeEntries: result.data.data,
  })
}

export async function handleTimeSummary(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = timeSummaryQuerySchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.timeEntries.summary(config.organizationId, {
    groupBy: parsed.data.groupBy,
    from: parsed.data.from,
    to: parsed.data.to,
    ...(parsed.data.userId !== undefined ? { userId: parsed.data.userId } : {}),
    ...(parsed.data.projectId !== undefined
      ? { projectId: parsed.data.projectId }
      : {}),
    ...(parsed.data.issueId !== undefined
      ? { issueId: parsed.data.issueId }
      : {}),
  })
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatTimeSummary(result.data), {
    summary: result.data,
  })
}

export async function handleReportWork(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = reportWorkSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const period = { from: parsed.data.from, to: parsed.data.to }
  const query = workReportQuery(period, parsed.data.projectId)
  const [result, metrics] = await Promise.all([
    client.reports.runAll(config.organizationId, query),
    client.metrics.query(config.organizationId, {
      scope: query.scope,
      metrics: [{ key: 'issues-overdue' }],
    }),
  ])
  if (result.error !== null) return toolError(result.error)
  if (metrics.error !== null) return toolError(metrics.error)
  const overdue = metrics.data.data[0]!
  // An unavailable count is an error, never a zero.
  if (overdue.status !== 'ok') return toolError(overdue.error)

  const report = {
    ...toWorkReport(result.data, period),
    overdue: Number(overdue.groups[0]!.value),
  }
  return toolSuccess(formatWorkReport(report), { report })
}

export async function handleReportHealth(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = reportHealthSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.reports.runAll(
    config.organizationId,
    healthReportQuery()
  )
  if (result.error !== null) return toolError(result.error)

  const report = toHealthReport(result.data)
  return toolSuccess(formatHealthReport(report), { report })
}

export async function handleReportTime(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = reportTimeSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const period = { from: parsed.data.from, to: parsed.data.to }
  const result = await client.reports.runAll(
    config.organizationId,
    timeReportQuery(parsed.data.groupBy, period, parsed.data.projectId)
  )
  if (result.error !== null) return toolError(result.error)

  const report = toTimeReport(result.data, parsed.data.groupBy, period)
  return toolSuccess(formatTimeReport(report), { report })
}

export async function handleReportBudgetVariance(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = reportBudgetVarianceSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const period = { from: parsed.data.from, to: parsed.data.to }
  const result = await client.reports.runAll(
    config.organizationId,
    budgetVarianceReportQuery(period)
  )
  if (result.error !== null) return toolError(result.error)

  const report = toBudgetVarianceReport(result.data, period)
  return toolSuccess(formatBudgetVarianceReport(report), { report })
}

export async function handleReportWorkload(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = reportWorkloadSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const period = { from: parsed.data.from, to: parsed.data.to }
  const result = await client.reports.runAll(
    config.organizationId,
    workloadReportQuery(period, parsed.data.projectId)
  )
  if (result.error !== null) return toolError(result.error)

  const report = toWorkloadReport(result.data, period)
  return toolSuccess(formatWorkloadReport(report), { report })
}

export async function handleTemplatesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = templatesListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.projectTemplates.list(config.organizationId)
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatProjectTemplateList(result.data.data), {
    templates: result.data.data,
  })
}

export async function handleTemplateGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = templateGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.projectTemplates.retrieve(
    config.organizationId,
    parsed.data.template
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatProjectTemplate(result.data), {
    template: result.data,
  })
}

function customModuleInputError(error: { issues: Array<{ message: string }> }) {
  return toolError({
    code: 'validation/invalid-arguments',
    message: error.issues.map((issue) => issue.message).join(', '),
  })
}

export async function handleCustomModuleCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customModuleCreateSchema.safeParse(args)
  if (!parsed.success) return customModuleInputError(parsed.error)
  const result = await client.customModules.createModule(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Created module: ${result.data.key}.`, {
    module: result.data,
  })
}

export async function handleCustomModuleFieldsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customModuleFieldsListSchema.safeParse(args)
  if (!parsed.success) return customModuleInputError(parsed.error)
  const result = await client.customModules.listFields(
    config.organizationId,
    parsed.data.module
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Fields in module: ${result.data.data.length}.`, {
    fields: result.data.data,
  })
}

export async function handleCustomModuleFieldCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customModuleFieldCreateSchema.safeParse(args)
  if (!parsed.success) return customModuleInputError(parsed.error)
  const { module, ...input } = parsed.data
  const result = await client.customModules.createField(
    config.organizationId,
    module,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Created field: ${result.data.key}.`, {
    field: result.data,
  })
}

export async function handleCustomRecordCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customRecordCreateSchema.safeParse(args)
  if (!parsed.success) return customModuleInputError(parsed.error)
  const { module, ...input } = parsed.data
  const result = await client.customModules.createRecord(
    config.organizationId,
    module,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Created record: ${result.data.title}.`, {
    record: result.data,
  })
}

export async function handleCustomRecordUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customRecordUpdateSchema.safeParse(args)
  if (!parsed.success) return customModuleInputError(parsed.error)
  const { module, record, ...input } = parsed.data
  const result = await client.customModules.updateRecord(
    config.organizationId,
    module,
    record,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Updated record: ${result.data.title}.`, {
    record: result.data,
  })
}

export async function handleCustomModulesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customModulesListSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.customModules.listModules(config.organizationId)
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatCustomModuleList(result.data.data), {
    modules: result.data.data,
  })
}

export async function handleCustomRecordsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customRecordsListSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.customModules.listRecords(
    config.organizationId,
    parsed.data.module,
    {
      ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
      ...(parsed.data.startingAfter !== undefined
        ? { startingAfter: parsed.data.startingAfter }
        : {}),
      ...(parsed.data.endingBefore !== undefined
        ? { endingBefore: parsed.data.endingBefore }
        : {}),
      ...(parsed.data.status !== undefined
        ? { status: parsed.data.status }
        : {}),
      ...(parsed.data.projectId !== undefined
        ? { projectId: parsed.data.projectId }
        : {}),
      ...(parsed.data.q !== undefined ? { q: parsed.data.q } : {}),
      ...(parsed.data.fieldKey !== undefined
        ? { fieldKey: parsed.data.fieldKey }
        : {}),
      ...(parsed.data.fieldValue !== undefined
        ? { fieldValue: parsed.data.fieldValue }
        : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatCustomRecordList(result.data.data), {
    records: result.data.data,
  })
}

export async function handleCustomRecordGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = customRecordGetSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.customModules.retrieveRecord(
    config.organizationId,
    parsed.data.module,
    parsed.data.record
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatCustomRecord(result.data), {
    record: result.data,
  })
}

export async function handleActivityList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = activityListSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const result = await client.activity.listProjectActivity(
    config.organizationId,
    parsed.data.projectId,
    {
      ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
      ...(parsed.data.cursor !== undefined
        ? { cursor: parsed.data.cursor }
        : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatActivityFeed(result.data), {
    items: result.data.items,
    nextCursor: result.data.nextCursor,
    hasMore: result.data.hasMore,
  })
}

export async function handleTimeEntryCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()

  const parsed = timeEntryCreateSchema.safeParse(args)
  if (!parsed.success)
    return toolError({
      code: 'validation/invalid-arguments',
      message: parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join(', '),
    })

  const userId = parsed.data.userId ?? config.defaultUserId
  if (!userId)
    return toolError({
      code: 'projects/time-entry-user-required',
      message:
        'A user ID is required to log time so ownership remains enforceable. Pass userId or configure a default user.',
    })

  const timeClient = await getTimeOperatorClient(config, client)
  const hasTimeOnlyFields =
    parsed.data.goalId === undefined &&
    parsed.data.taskListId === undefined &&
    parsed.data.billable === undefined &&
    parsed.data.durationMinutes === undefined
  if (timeClient && hasTimeOnlyFields) {
    const context = toTimeContext(
      parsed.data.projectId ?? undefined,
      parsed.data.issueId ?? undefined
    )
    const toUnix = (value: unknown): number => {
      if (typeof value === 'number') return value
      const parsedDate = Date.parse(String(value))
      return Math.floor(parsedDate / 1000)
    }
    const startedAt = toUnix(parsed.data.startedAt)
    const endedAt = toUnix(parsed.data.endedAt)
    const timeResult = await timeClient.entries.create(config.organizationId, {
      workerId: userId,
      workDate: unixToDateOnly(startedAt),
      startedAt,
      endedAt,
      ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
      source: 'manual',
      ...context,
    })
    if (timeResult.error !== null) return toolError(timeResult.error)
    const entry = timeResult.data
    const text = `Time entry ${entry.id}\nContext: ${entry.contextId ?? ''}\nWorker: @${entry.workerId}\nDate: ${entry.workDate}`
    return toolSuccess(text, { timeEntry: entry })
  }

  const input: CreateTimeEntryInput = {
    userId,
    projectId: parsed.data.projectId,
    ...(parsed.data.issueId !== undefined
      ? { issueId: parsed.data.issueId }
      : {}),
    ...(parsed.data.goalId !== undefined ? { goalId: parsed.data.goalId } : {}),
    ...(parsed.data.taskListId !== undefined
      ? { taskListId: parsed.data.taskListId }
      : {}),
    startedAt: parsed.data.startedAt,
    endedAt: parsed.data.endedAt,
    ...(parsed.data.durationMinutes !== undefined
      ? { durationMinutes: parsed.data.durationMinutes }
      : {}),
    ...(parsed.data.billable !== undefined
      ? { billable: parsed.data.billable }
      : {}),
    ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
    ...(config.defaultUserId ? { createdBy: config.defaultUserId } : {}),
  }

  const result = await client.timeEntries.create(config.organizationId, input)
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatTimeEntry(result.data), {
    timeEntry: result.data,
  })
}

function invalidArguments(error: z.ZodError): ToolResult {
  return toolError({
    code: 'validation/invalid-arguments',
    message: error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join(', '),
  })
}

export async function handleRepositoriesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = repositoriesListSchema.safeParse(args ?? {})
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.repositories.list(config.organizationId)
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRepositoryList(result.data), {
    repositories: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleRepositoriesCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = repositoriesCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.repositories.create(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRepository(result.data), {
    repository: result.data,
  })
}

export async function handleRepositoriesGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = repositoriesGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.repositories.retrieve(
    config.organizationId,
    parsed.data.repository
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRepository(result.data), {
    repository: result.data,
  })
}

export async function handleRepositoriesUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = repositoriesUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { repository, ...input } = parsed.data
  const result = await client.delivery.repositories.update(
    config.organizationId,
    repository,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRepository(result.data), {
    repository: result.data,
  })
}

export async function handleIssueDeliveryProjection(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = deliveryProjectionSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.issueProjection.forIssue(
    config.organizationId,
    parsed.data.ref
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatIssueDeliveryProjection(result.data), {
    projection: result.data,
  })
}

export async function handleRunsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.runs.listAll(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  const { data: runs, has_more: hasMore } = result.data
  return toolSuccess(formatRunListItems(runs), {
    runs,
    totalCount: result.data.total_count,
    hasMore,
    nextStartingAfter: result.data.next_cursor ?? null,
  })
}

export async function handleRunsCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const runAuthz = requireWriteCapability(config, 'run.create')
  if (runAuthz) return runAuthz
  const parsed = runsCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { ref, ...input } = parsed.data
  const result = await client.delivery.runs.create(
    config.organizationId,
    ref,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRun(result.data), {
    run: result.data,
  })
}

export async function handleRunsGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runsGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.runs.retrieve(
    config.organizationId,
    parsed.data.run
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRun(result.data), {
    run: result.data,
  })
}

export async function handleRunsUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const runAuthz = requireWriteCapability(config, 'run.update')
  if (runAuthz) return runAuthz
  const parsed = runsUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, ...input } = parsed.data
  const result = await client.delivery.runs.update(
    config.organizationId,
    run,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRun(result.data), {
    run: result.data,
  })
}

export async function handleRunsComplete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const runAuthz = requireWriteCapability(config, 'run.complete')
  if (runAuthz) return runAuthz
  const parsed = runsCompleteSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const caller = effectiveCallerExecutionId(config)
  if (!caller) return callerIdentityError()
  if (parsed.data.finalizingExecutionId !== caller)
    return toolError({
      code: 'auth/forbidden-capability',
      message:
        'The finalizing root must be the authenticated caller Execution.',
    })
  const result = await client.delivery.runs.complete(
    config.organizationId,
    parsed.data.run,
    {},
    {
      result: parsed.data.result,
      completionSummary: parsed.data.completionSummary,
      finalizingExecutionId: parsed.data.finalizingExecutionId,
      taskResolutions: parsed.data.taskResolutions,
      waivers: parsed.data.waivers,
      openBriefsReason: parsed.data.openBriefsReason,
      cancelChildren: parsed.data.cancelChildren,
      supersededByRunId: parsed.data.supersededByRunId,
    }
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRun(result.data), {
    run: result.data,
    ...(result.data.finalization
      ? {
          finalization: result.data.finalization,
          execution: result.data.finalization.execution,
          issue: {
            id: result.data.issueId,
            status: result.data.finalization.finalIssueState,
            category: result.data.finalization.issueCategory,
          },
        }
      : {}),
  })
}

export async function handleRunContext(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runContextSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.runs.context(
    config.organizationId,
    parsed.data.run
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(
    `${result.data.markdown}\n${await fleetSummary(client, config.organizationId)}`,
    { context: result.data }
  )
}

export async function handleIssuePlansGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issuePlansGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const options = { includeBody: parsed.data.includeBody ?? false }
  const result = parsed.data.issue
    ? await client.delivery.plans.get(
        config.organizationId,
        parsed.data.issue,
        options
      )
    : await client.delivery.plans.getForRun(
        config.organizationId,
        parsed.data.runId!,
        options
      )
  if (result.error !== null) return toolError(result.error)
  const plan = result.data
  return toolSuccess(
    `${delimitUntrusted(plan.title)} [${plan.status}] revision ${plan.revisionCount}; ${delimitUntrusted(plan.summary ?? 'no summary')}${plan.bodyMarkdown ? `\n${delimitUntrusted(plan.bodyMarkdown)}` : ''}${plan.webUrl ? `\nPlan: ${plan.webUrl}` : ''}`,
    { plan }
  )
}

export async function handleIssuePlansUpsert(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const planAuthz = requireWriteCapability(config, 'run.update')
  if (planAuthz) return planAuthz
  const parsed = issuePlansUpsertSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { issue, ...input } = parsed.data
  const result = await client.delivery.plans.upsert(
    config.organizationId,
    issue,
    input.title === undefined
      ? input
      : { ...input, title: normalizePlanTitle(input.title) }
  )
  if (result.error !== null) return toolError(result.error)
  if ('valid' in result.data)
    return toolSuccess(JSON.stringify(result.data), { dryRun: result.data })
  return toolSuccess(
    `${result.data.title} [${result.data.status}] revision ${result.data.revisionCount} saved.${result.data.webUrl ? `\nPlan: ${result.data.webUrl}` : ''}`,
    { plan: result.data }
  )
}

export async function handleIssuePlansHistory(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = issuePlansHistorySchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.plans.history(
    config.organizationId,
    parsed.data.issue,
    { limit: parsed.data.limit }
  )
  if (result.error !== null) return toolError(result.error)
  const revisions = result.data.data
  const summary =
    revisions.length === 0
      ? 'No plan revisions found.'
      : revisions
          .map(
            (revision) =>
              `v${revision.version} ${revision.title} (${revision.id})`
          )
          .join('\n')
  return toolSuccess(summary, {
    revisions,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleDevelopmentPolicyGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = developmentPolicyGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.policy.retrieve(
    config.organizationId,
    parsed.data.project
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(
    `${result.data.projectId} [${result.data.trackingMode}] plan=${result.data.planPolicy}, nativeTaskSync=${result.data.nativeTaskSync}, reports=${result.data.reportPolicy}, verificationReuse=${result.data.verificationReuse ?? 'allowed'}, executionRules=${result.data.executionRules.length}.`,
    { policy: result.data }
  )
}

export async function handleRunTasksList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runTasksListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const scope = parsed.data.run ?? parsed.data.issue
  if (scope === undefined)
    throw new Error('Task list schema accepted no issue or run scope.')
  const result =
    parsed.data.run !== undefined
      ? await client.delivery.tasks.list(config.organizationId, parsed.data.run)
      : await client.delivery.tasks.listForIssue(config.organizationId, scope)
  if (result.error !== null) return toolError(result.error)
  const tasks = result.data.data
  const summary =
    tasks.length === 0
      ? 'No implementation tasks found.'
      : tasks
          .map(
            (task) => `[${task.status}] ${task.key ?? task.id} — ${task.title}`
          )
          .join('\n')
  return toolSuccess(summary, {
    tasks,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleRunTasksCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = runTasksCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const violations = validateSemanticTasks([parsed.data])
  if (violations.length > 0)
    return toolError({
      code: 'projects/task-structural-wrapper',
      message: violations.map((item) => item.message).join('\n'),
    })
  const { issue, ...input } = parsed.data
  const result = await client.delivery.tasks.createForIssue(
    config.organizationId,
    issue,
    input
  )
  if (result.error !== null) return toolError(result.error)
  const lints = lintTaskList([
    { title: result.data.title, activeForm: result.data.activeForm ?? null },
  ])
  return toolSuccess(
    withLintWarnings(
      `[${result.data.status}] ${result.data.title} (${result.data.id})`,
      lints
    ),
    {
      task: result.data,
      lints,
    }
  )
}

export async function handleDevelopmentPolicyUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const policyAuthz = requireWriteCapability(config, 'policy.manage')
  if (policyAuthz) return policyAuthz
  const parsed = developmentPolicyUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { project, ...input } = parsed.data
  const result = await client.delivery.policy.update(
    config.organizationId,
    project,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(
    `${result.data.projectId} development policy updated [${result.data.trackingMode}] (verificationReuse=${result.data.verificationReuse ?? 'allowed'}, executionRules=${result.data.executionRules.length}).`,
    { policy: result.data }
  )
}

export async function handleRunHandoff(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runHandoffSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.runs.handoff(
    config.organizationId,
    parsed.data.run
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(result.data.markdown, { handoff: result.data })
}

export async function handleRunStepsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runStepsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.steps.list(
    config.organizationId,
    parsed.data.run
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRunStepList(result.data), {
    steps: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleRunStepsCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const stepAuthz = requireWriteCapability(config, 'run.update')
  if (stepAuthz) return stepAuthz
  const parsed = runStepsCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, ...input } = parsed.data
  const result = await client.delivery.steps.create(
    config.organizationId,
    run,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRunStep(result.data), {
    step: result.data,
  })
}

export async function handleRunStepsGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runStepsGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.steps.retrieve(
    config.organizationId,
    parsed.data.step
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRunStep(result.data), {
    step: result.data,
  })
}

export async function handleRunStepsUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = runStepsUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { step, ...input } = parsed.data
  const resolved = await client.delivery.steps.retrieve(
    config.organizationId,
    step
  )
  if (resolved.error !== null) return toolError(resolved.error)
  const stepAuthz = requireWriteCapability(config, 'issue.progress.write', {
    runId: resolved.data.runId,
  })
  if (stepAuthz) return stepAuthz
  const result = await client.delivery.steps.update(
    config.organizationId,
    step,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatRunStep(result.data), {
    step: result.data,
  })
}

export async function handleRunStepsDelete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = runStepsDeleteSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.steps.delete(
    config.organizationId,
    parsed.data.step
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Deleted step ${result.data.id}.`, {
    step: result.data,
  })
}

export async function handleBriefsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = briefsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, plan, project, q } = parsed.data
  let runIds = run ? [run] : []
  if (plan && project) {
    // A slug match wins; otherwise the value is taken as the Plan ID.
    const found = await planIdForSlug(
      client,
      config.organizationId,
      project,
      plan
    )
    if (!found.ok) return toolError(found.error)
    const planned = await client.plans.retrieve(
      config.organizationId,
      project,
      found.planId ?? plan
    )
    if (planned.error)
      return found.planId
        ? toolError(planned.error)
        : toolError(
            'projects/not-found',
            `No Plan with slug or ID ${plan} in project ${project}.`
          )
    runIds = planned.data.pinnedRuns.map((pinned) => pinned.id)
  }
  const lists = []
  for (const runId of runIds) {
    const result = await client.delivery.briefs.list(
      config.organizationId,
      runId
    )
    if (result.error !== null) return toolError(result.error)
    lists.push(result.data)
  }
  const needle = q?.toLowerCase()
  const briefs = lists
    .flatMap((list) => list.data)
    .filter(
      (brief) =>
        !needle ||
        brief.title.toLowerCase().includes(needle) ||
        brief.key.toLowerCase().includes(needle)
    )
  const hasMore = lists.some((list) => list.has_more)
  const filtered = Boolean(needle) || lists.length !== 1
  return toolSuccess(formatBriefList({ ...lists[0]!, data: briefs }), {
    briefs,
    totalCount: filtered ? briefs.length : (lists[0]?.total_count ?? null),
    hasMore,
  })
}

export async function handleBriefsCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const briefAuthz = requireWriteCapability(config, 'execution.delegate')
  if (briefAuthz) return briefAuthz
  const parsed = briefsCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, ...input } = parsed.data
  const result = await client.delivery.briefs.create(
    config.organizationId,
    run,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatBrief(result.data), {
    brief: result.data,
  })
}

export async function handleBriefsGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = briefsGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.briefs.retrieve(
    config.organizationId,
    parsed.data.brief
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatBrief(result.data), {
    brief: result.data,
  })
}

export async function handleBriefsUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const briefAuthz = requireWriteCapability(config, 'execution.delegate')
  if (briefAuthz) return briefAuthz
  const parsed = briefsUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { brief, ...input } = parsed.data
  const result = await client.delivery.briefs.update(
    config.organizationId,
    brief,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatBrief(result.data), {
    brief: result.data,
  })
}

export async function handleBriefsDelete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = briefsDeleteSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.briefs.delete(
    config.organizationId,
    parsed.data.brief
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Deleted brief ${result.data.id}.`, {
    brief: result.data,
  })
}

export async function handleBriefContext(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = briefContextSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  let warning = ''
  let attempt: number | undefined
  let executionId: string | undefined
  let childNotice = ''
  try {
    const entry = getCurrentPidEntry()
    const pidHome = getCurrentPidHomeDir()
    const lineage = await resolveLineage({
      env: process.env,
      homeDir: pidHome,
      selfNativeRef: entry?.nativeRef,
      selfHarnessPid: entry?.pid,
    })
    const principalSession = config.principal?.grant.executionId
    const envSession =
      process.env.PROJECTS_EXECUTION_ID?.trim() ||
      process.env.PROJECTS_CALLER_EXECUTION_ID?.trim() ||
      undefined
    const envBrief = process.env.PROJECTS_BRIEF_ID?.trim() || undefined
    const requestSession = getRequestSession()
    const existingSession = principalSession ?? envSession ?? requestSession
    // A process's launch identity is a resume candidate. Only a shared MCP
    // session or an authenticated orchestrator can act as the worker's parent.
    const isDedicatedWorkerSession =
      config.principal?.role === 'worker' ||
      (config.principal?.role !== 'orchestrator' &&
        (envSession !== undefined || envBrief !== undefined))
    const sharedParentSession =
      existingSession && !isDedicatedWorkerSession ? existingSession : undefined
    const reusingSelfBrief =
      sharedParentSession !== undefined &&
      isSessionBoundToBrief(
        config.organizationId,
        sharedParentSession,
        parsed.data.brief
      )
    const existingChildForBrief =
      sharedParentSession !== undefined && !reusingSelfBrief
        ? getOwnedBriefChildSession(
            config.organizationId,
            sharedParentSession,
            parsed.data.brief
          )
        : undefined
    const joiningAsSharedSubagent =
      sharedParentSession !== undefined &&
      !reusingSelfBrief &&
      existingChildForBrief === undefined
    const attachment = joiningAsSharedSubagent
      ? { parent: { sessionId: sharedParentSession } }
      : existingChildForBrief !== undefined
        ? { sessionId: existingChildForBrief }
        : {
            sessionId: existingSession,
            ...(entry ? { nativeRef: entry.nativeRef } : {}),
            ...(lineage.kind === 'parent'
              ? { parent: parentInput(lineage.parent) }
              : {}),
          }
    const joined = await client.delivery.briefs.attempt(
      config.organizationId,
      parsed.data.brief,
      {
        ...attachment,
        requireBriefRun: true,
        ...(parsed.data.correction
          ? { correction: parsed.data.correction }
          : {}),
        ...(parsed.data.allowOpenDecisions !== undefined
          ? { allowOpenDecisions: parsed.data.allowOpenDecisions }
          : {}),
      }
    )
    if (joined.error) {
      if (
        parsed.data.correction ||
        joined.error.code === 'projects/brief-attempt-conflict' ||
        joined.error.code === 'projects/brief-attempt-run-conflict'
      ) {
        return toolError(joined.error)
      }
      throw new Error(joined.error.message)
    }
    const id = joined.data.execution.id
    executionId = id
    attempt = joined.data.attempt
    const briefRefs = [
      parsed.data.brief,
      joined.data.brief?.id,
      joined.data.brief?.key,
    ].filter((value): value is string => Boolean(value))
    if (!existingSession) {
      setCurrentSession(id)
      registerSessionBrief(config.organizationId, id, briefRefs)
      if (entry && !entry.executionId)
        await updatePidEntry(pidHome, entry.pid, entry.nativeSessionId, {
          executionId: id,
        })
    } else if (existingSession === id) {
      registerSessionBrief(config.organizationId, id, briefRefs)
    } else if (
      sharedParentSession ||
      config.principal?.role === 'orchestrator'
    ) {
      registerOwnedChildSession(
        config.organizationId,
        existingSession,
        id,
        briefRefs
      )
      childNotice = `\n${childSessionNotice(id)}`
    }
    noteSessionActivity(id)
    // Best effort: a session without a process record yet cannot be marked
    // connected, and that never makes the join itself fail.
    await withSessionActivity(id, () =>
      client.delivery.delegation
        .runtimeUpdate(config.organizationId, id, {
          runtimeStatus: 'connected',
        })
        .catch(() => undefined)
    )
  } catch {
    warning =
      '\nWarning: 876 could not complete the Brief join; assignment context is still available.'
  }
  const result = await client.delivery.briefs.context(
    config.organizationId,
    parsed.data.brief,
    {
      ...(executionId ? { executionId } : {}),
      ...(parsed.data.correction ? { correction: parsed.data.correction } : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)
  const header = executionId
    ? `session: ${executionId}\nexecution: ${executionId}${childNotice}\n\n`
    : ''
  const budget = Math.max(0, 12000 - header.length - warning.length)
  let body = result.data.markdown
  if (header.length + body.length + warning.length > 12000) {
    const notice = `\n\n[Truncated at 12000 characters; read the full Brief at /runs/briefs/${parsed.data.brief}.]`
    body = `${body.slice(0, Math.max(0, budget - notice.length)).trimEnd()}${notice}`
  }
  const markdown = `${header}${body}${warning}`
  return toolSuccess(markdown, {
    briefContext: result.data,
    ...(executionId ? { executionId } : {}),
    ...(attempt !== undefined ? { attempt } : {}),
    attempts: result.data.attempts ?? [],
  })
}

export async function resolveDecisionRef(
  client: ProjectsOperatorClient,
  config: Config,
  decision: string,
  plan?: string,
  project?: string
): Promise<Decision | ToolResult> {
  const trimmed = decision.trim()
  const qualified = /^([\w-]+)#(\d+)$/.exec(trimmed)
  const projectRef =
    qualified?.[1] ??
    project ??
    (!plan ? config.principal?.grant.projectId : undefined)
  if (projectRef && (qualified || /^#?\d+$/.test(trimmed))) {
    const result = await client.delivery.decisions.byProjectNumber(
      config.organizationId,
      projectRef,
      qualified?.[2] ?? trimmed
    )
    return result.error !== null ? toolError(result.error) : result.data
  }
  if (/^D?\d+$/i.test(trimmed)) {
    if (!plan) {
      return toolError(
        'projects/decision-plan-required',
        `A Decision number such as ${trimmed} needs the plan it belongs to.`
      )
    }
    let planId = plan
    if (!planId.startsWith('plan_')) {
      const projectsRes = await client.projects.list(config.organizationId, {
        limit: 100,
        includeArchived: true,
      })
      if (projectsRes.data?.data) {
        for (const proj of projectsRes.data.data) {
          const plansRes = await client.plans.list(
            config.organizationId,
            proj.id,
            { limit: 100 }
          )
          if (plansRes.data?.data) {
            const found = plansRes.data.data.find(
              (p) =>
                (p as { key?: string }).key?.toUpperCase() ===
                  planId.toUpperCase() || p.id === planId
            )
            if (found) {
              planId = found.id
              break
            }
          }
        }
      }
    }
    const result = await client.delivery.decisions.byNumber(
      config.organizationId,
      planId,
      trimmed
    )
    if (result.error !== null) return toolError(result.error)
    return result.data
  }
  const result = await client.delivery.decisions.retrieve(
    config.organizationId,
    trimmed
  )
  if (result.error !== null) return toolError(result.error)
  return result.data
}

export async function handleDecisionsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = decisionsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, plan, phase, project, status, q } = parsed.data
  if (q && !project)
    return toolError(
      'projects/invalid-request',
      'Decision search needs a Project.'
    )
  if (project) {
    const statuses = status?.length
      ? status
      : (['proposed', 'accepted', 'rejected', 'superseded'] as const)
    const result = await client.delivery.decisions.listForProject(
      config.organizationId,
      project,
      { status: [...statuses], ...(q ? { q } : {}) }
    )
    if (result.error !== null) return toolError(result.error)
    return toolSuccess(formatDecisionList(result.data), {
      decisions: result.data.data,
      totalCount: result.data.total_count,
      hasMore: result.data.has_more,
    })
  }

  const result = run
    ? await client.delivery.decisions.list(config.organizationId, run)
    : phase
      ? await client.delivery.phases.decisions.list(
          config.organizationId,
          phase
        )
      : await client.delivery.planDecisions.list(config.organizationId, plan!)
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatDecisionList(result.data), {
    decisions: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleDecisionsCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = decisionsCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, plan, phase, stepId, references, ...input } = parsed.data
  const decisionAuthz = requireWriteCapability(config, 'decision.propose', {
    runId: run,
  })
  if (decisionAuthz) return decisionAuthz
  if (!run && stepId)
    return toolError(
      'projects/invalid-request',
      'stepId requires a run; Plan- and phase-scoped decisions have no step.'
    )
  // Without a run the Decision belongs to the phase (which implies its Plan)
  // or, failing that, to the Plan.
  const result = run
    ? await client.delivery.decisions.create(config.organizationId, run, {
        ...input,
        ...(stepId !== undefined ? { stepId } : {}),
        planId: plan,
        phaseId: phase,
      })
    : phase
      ? await client.delivery.phases.decisions.create(
          config.organizationId,
          phase,
          input
        )
      : await client.delivery.planDecisions.create(
          config.organizationId,
          plan!,
          input
        )
  if (result.error !== null) return toolError(result.error)

  let linkWarning: string | null = null
  if (references && references.length > 0) {
    const currentExecutionId =
      config.principal?.grant.executionId ?? getCurrentSession() ?? null
    const refResult = await client.delivery.decisions.references.update(
      config.organizationId,
      result.data.id,
      {
        add: references,
        executionId: currentExecutionId,
      }
    )
    if (refResult.error !== null) {
      linkWarning = `Decision created, but its links failed: ${refResult.error.message}`
    }
  }

  const baseText = formatDecision(result.data)
  const text = linkWarning ? `${baseText}\n${linkWarning}` : baseText
  return toolSuccess(text, {
    decision: result.data,
  })
}

export async function handleDecisionsGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = decisionsGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { decision, plan, project } = parsed.data
  const result = await resolveDecisionRef(
    client,
    config,
    decision,
    plan,
    project
  )
  if ('content' in result) return result
  const refsResult = await client.delivery.decisions.references.list(
    config.organizationId,
    result.id
  )
  const decisionText = formatDecision(result)
  if (
    refsResult.error === null &&
    (refsResult.data.references.length > 0 ||
      refsResult.data.referencedBy.length > 0)
  ) {
    const formattedRefs = formatDecisionReferences(refsResult.data)
    return toolSuccess(`${decisionText}\n${formattedRefs}`, {
      decision: result,
      references: refsResult.data,
    })
  }
  return toolSuccess(decisionText, {
    decision: result,
    ...(refsResult.data ? { references: refsResult.data } : {}),
  })
}

export async function handleDecisionsUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const decisionAuthz = requireWriteCapability(config, 'decision.manage')
  if (decisionAuthz) return decisionAuthz
  const parsed = decisionsUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { decision, plan, project, ...input } = parsed.data
  const isNumberRef = (ref: string) =>
    /^(?:D|#)?\d+$|^[\w-]+#\d+$/i.test(ref.trim())
  const resolved = isNumberRef(decision)
    ? await resolveDecisionRef(client, config, decision, plan, project)
    : { id: decision, projectId: project }
  if ('content' in resolved) return resolved
  if (input.supersededById && isNumberRef(input.supersededById)) {
    const replacement = await resolveDecisionRef(
      client,
      config,
      input.supersededById,
      plan,
      project ?? resolved.projectId ?? undefined
    )
    if ('content' in replacement) return replacement
    input.supersededById = replacement.id
  }
  const result = await client.delivery.decisions.update(
    config.organizationId,
    resolved.id,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatDecision(result.data), {
    decision: result.data,
  })
}

export async function handleDecisionReferencesUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const decisionAuthz = requireWriteCapability(config, 'decision.manage')
  if (decisionAuthz) return decisionAuthz
  const parsed = decisionReferencesUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const resolved = await resolveDecisionRef(
    client,
    config,
    parsed.data.decision,
    parsed.data.plan
  )
  if ('content' in resolved) return resolved
  const currentExecutionId =
    config.principal?.grant.executionId ?? getCurrentSession() ?? null
  const result = await client.delivery.decisions.references.update(
    config.organizationId,
    resolved.id,
    {
      add: parsed.data.add,
      remove: parsed.data.remove,
      executionId: currentExecutionId,
    }
  )
  if (result.error !== null) return toolError(result.error)
  const text = formatDecisionReferences(result.data)
  return toolSuccess(text || 'Decision references updated.', {
    references: result.data.references,
    referencedBy: result.data.referencedBy,
  })
}

export async function handleDecisionReferencesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = decisionReferencesListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  if (parsed.data.decision) {
    const resolved = await resolveDecisionRef(
      client,
      config,
      parsed.data.decision,
      parsed.data.plan
    )
    if ('content' in resolved) return resolved
    const result = await client.delivery.decisions.references.list(
      config.organizationId,
      resolved.id
    )
    if (result.error !== null) return toolError(result.error)
    return toolSuccess(formatDecisionReferences(result.data), {
      references: result.data.references,
      referencedBy: result.data.referencedBy,
    })
  }

  const result = await client.delivery.decisions.references.forTarget(
    config.organizationId,
    {
      targetType: parsed.data.targetType!,
      targetId: parsed.data.targetId!,
      relation: parsed.data.relation,
    }
  )
  if (result.error !== null) return toolError(result.error)
  const decisions = result.data.map((item) => item.decision)
  const list = {
    data: decisions,
    total_count: decisions.length,
    has_more: false,
  }
  return toolSuccess(formatDecisionList(list), {
    decisions,
    appliedDecisions: result.data,
  })
}

export async function handleDecisionHistory(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = decisionHistorySchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const resolved = await resolveDecisionRef(
    client,
    config,
    parsed.data.decision,
    parsed.data.plan
  )
  if ('content' in resolved) return resolved
  const result = await client.delivery.decisions.history(
    config.organizationId,
    resolved.id
  )
  if (result.error !== null) return toolError(result.error)
  const displayId = resolved.displayId ?? resolved.id
  return toolSuccess(formatDecisionHistory(result.data, displayId), {
    history: result.data,
  })
}

export async function handleDecisionImpactGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = decisionImpactGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const resolved = await resolveDecisionRef(
    client,
    config,
    parsed.data.decision,
    parsed.data.plan
  )
  if ('content' in resolved) return resolved
  const result = await client.delivery.decisions.impact(
    config.organizationId,
    resolved.id
  )
  if (result.error !== null) return toolError(result.error)
  const displayId = resolved.displayId ?? resolved.id
  return toolSuccess(formatDecisionImpact(result.data, displayId), {
    impact: result.data,
  })
}

export async function handleExecutionCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, ...input } = parsed.data
  const createAuthz = requireWriteCapability(config, 'execution.create')
  if (createAuthz) return createAuthz
  const result = await client.delivery.executions.create(
    config.organizationId,
    run,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatExecution(result.data), {
    execution: result.data,
  })
}

export const executionRecordExternalSchema =
  recordExternalExecutionSchema.safeExtend({
    run: z
      .string()
      .trim()
      .min(1)
      .describe('Run ID to attach the reported work to.'),
  })

export async function handleExecutionRecordExternal(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionRecordExternalSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const authz = requireWriteCapability(config, 'execution.create')
  if (authz) return authz
  const { run, ...input } = parsed.data
  const result = await client.delivery.executions.recordExternal(
    config.organizationId,
    run,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatExecution(result.data), { execution: result.data })
}

const workHandoffPromptFields = {
  repository: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .optional()
    .describe(
      'Repository the agent works in, as owner/name. The prompt leaves it out when omitted.'
    ),
  integrationBranch: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .optional()
    .describe(
      'Branch the work starts from and merges into. The prompt leaves it out when omitted.'
    ),
}
const workHandoffId = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe('Work handoff ID.')

export const workHandoffGetSchema = z.strictObject({ handoffId: workHandoffId })
export const workHandoffListSchema = z.strictObject({
  state: z
    .enum(['open', 'closed', 'all'])
    .default('open')
    .describe('Which handoffs to list; open ones by default.'),
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Project ID; omit for every project you may see.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(WORK_HANDOFF_LIST_MAX)
    .optional()
    .describe(`Maximum handoffs to return (1-${WORK_HANDOFF_LIST_MAX}).`),
})
export const workHandoffCreateSchema = createWorkHandoffSchema
  .omit({ createdByExecutionId: true })
  .extend(workHandoffPromptFields)
export const workHandoffUpdateSchema = z
  .strictObject({
    handoffId: workHandoffId,
    action: z
      .enum(['replace_key', 'revoke_key', 'close'])
      .describe(
        'replace_key issues a new key and returns the prompt again. revoke_key stops the key and keeps the handoff open. close releases the unfinished Briefs.'
      ),
    expiresInDays: replaceWorkHandoffKeySchema.shape.expiresInDays
      .unwrap()
      .optional()
      .describe(
        'replace_key only: days until the new key stops working, 1 to 30.'
      ),
    ...workHandoffPromptFields,
  })
  .refine(
    (input) =>
      input.action === 'replace_key' ||
      (input.expiresInDays === undefined &&
        input.repository === undefined &&
        input.integrationBranch === undefined),
    {
      message:
        'expiresInDays, repository and integrationBranch go with action replace_key only.',
    }
  )
export const workHandoffOutputSchema = z.object({ handoff: workHandoffSchema })
export const workHandoffIdentifySchema = identifyOutsidePullRequestSchema
export const workHandoffIdentifyOutputSchema = z.object({
  pullRequest: outsidePullRequestSchema,
})
export const workHandoffListOutputSchema = z.object({
  handoffs: z.array(workHandoffSchema),
  hasMore: z.boolean(),
})

const handoffTime = (seconds: number | null) =>
  seconds === null ? 'never' : new Date(seconds * 1000).toISOString()

/** Titles and messages come from Briefs and from the cloud agent. */
function formatWorkHandoff(handoff: WorkHandoff): string {
  const finished = handoff.items.filter((item) => item.status === 'finished')
  return [
    `${handoff.id} ${delimitUntrusted(handoff.title)} [${handoff.status}] ${handoff.harnessName}, ${finished.length} of ${handoff.items.length} finished, last update ${handoffTime(handoff.lastContactAt)}`,
    ...handoff.items.map(
      (item) =>
        `  ${item.position}. ${item.briefKey} ${delimitUntrusted(item.title)} ${item.status}${item.message ? `: ${delimitUntrusted(item.message)}` : ''}${item.pullRequestUrl ? ` ${item.pullRequestUrl}` : ''}`
    ),
  ].join('\n')
}

/** The prompt as text and the handoff as data; the key is in the prompt only. */
async function issuedWorkHandoffResult(
  client: ProjectsOperatorClient,
  config: Config,
  issued: IssuedWorkHandoff,
  place: { repository?: string; integrationBranch?: string }
): Promise<ToolResult> {
  const { handoff, key } = issued
  const plan = handoff.planId
    ? await client.plans.retrieve(
        config.organizationId,
        handoff.projectId,
        handoff.planId
      )
    : null
  // The key shows only once, so a plan that cannot be read costs one line.
  const folder = plan?.error === null ? plan.data.sourceFolder : null
  return toolSuccess(
    buildWorkHandoffPrompt({
      handoff,
      key,
      apiUrl: config.apiUrl,
      repository: place.repository ?? null,
      integrationBranch: place.integrationBranch ?? null,
      planPath: folder ? `plans/${folder}` : null,
    }),
    { handoff }
  )
}

const unreachableForCloudAgent = () =>
  toolError('projects/invalid-request', LOOPBACK_HANDOFF_MESSAGE)

export async function handleWorkHandoffGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workHandoffGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.workHandoffs.retrieve(
    config.organizationId,
    parsed.data.handoffId
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatWorkHandoff(result.data), { handoff: result.data })
}

export async function handleWorkHandoffList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workHandoffListSchema.safeParse(args ?? {})
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.workHandoffs.list(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(
    result.data.data.map(formatWorkHandoff).join('\n') || 'No handoffs.',
    { handoffs: result.data.data, hasMore: result.data.has_more }
  )
}

export async function handleWorkHandoffCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workHandoffCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const authz = requireWriteCapability(config, 'execution.create')
  if (authz) return authz
  const { repository, integrationBranch, ...input } = parsed.data
  if (input.withKey && isLoopbackApiUrl(config.apiUrl))
    return unreachableForCloudAgent()
  const createdByExecutionId =
    effectiveCallerExecutionId(config) ?? getRequestSession()
  const result = await client.delivery.workHandoffs.create(
    config.organizationId,
    { ...input, ...(createdByExecutionId ? { createdByExecutionId } : {}) }
  )
  if (result.error !== null) return toolError(result.error)
  return issuedWorkHandoffResult(client, config, result.data, {
    repository,
    integrationBranch,
  })
}

export async function handleWorkHandoffUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workHandoffUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const authz = requireWriteCapability(config, 'execution.create')
  if (authz) return authz
  const { handoffId, action, expiresInDays, ...place } = parsed.data
  const handoffs = client.delivery.workHandoffs
  if (action === 'replace_key') {
    if (isLoopbackApiUrl(config.apiUrl)) return unreachableForCloudAgent()
    const issued = await handoffs.replaceKey(
      config.organizationId,
      handoffId,
      expiresInDays ? { expiresInDays } : {}
    )
    if (issued.error !== null) return toolError(issued.error)
    return issuedWorkHandoffResult(client, config, issued.data, place)
  }
  const result =
    action === 'close'
      ? await handoffs.close(config.organizationId, handoffId)
      : await handoffs.revokeKey(config.organizationId, handoffId)
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatWorkHandoff(result.data), { handoff: result.data })
}

export async function handleWorkHandoffIdentify(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = workHandoffIdentifySchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const authz = requireWriteCapability(config, 'execution.create')
  if (authz) return authz
  const result = await client.delivery.workHandoffs.identifyOutside(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  const { number, title, agentName, model, issueKeys } = result.data
  return toolSuccess(
    [`#${number} ${title}`, [agentName, model].filter(Boolean).join(', ')]
      .concat(issueKeys)
      .join('  '),
    { pullRequest: result.data }
  )
}

export async function handleExecutionContext(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionContextSchema.safeParse(args ?? {})
  if (!parsed.success) return invalidArguments(parsed.error)
  // Self-scoped bootstrap: non-orchestrators may only load their own
  // execution; the target defaults to the authenticated caller.
  const role = effectiveAuthorityRole(config)
  const caller = effectiveCallerExecutionId(config)
  const target =
    parsed.data.execution ??
    caller ??
    (role === 'orchestrator' ? (getRequestSession() ?? null) : null)
  if (target === null) return callerIdentityError()
  if (role !== 'orchestrator' && target !== caller)
    return toolError({
      code: 'auth/forbidden-capability',
      message:
        'Non-orchestrator roles may only load their own execution context.',
    })
  const readAuthz = requireReadCapability(config, 'execution.self.read', {
    executionId: target,
  })
  if (readAuthz) return readAuthz
  const execution = await client.delivery.executions.retrieve(
    config.organizationId,
    target
  )
  if (execution.error !== null) return toolError(execution.error)
  const run = await client.delivery.runs.retrieve(
    config.organizationId,
    execution.data.runId
  )
  if (run.error !== null) return toolError(run.error)
  const issue = await client.issues.retrieve(
    config.organizationId,
    execution.data.assignedIssueId ?? run.data.issueId
  )
  if (issue.error !== null) return toolError(issue.error)
  const unplanned = issue.data.creatorActorId === STANDING_SESSION_ACTOR_ID
  const assigned = unplanned ? null : issue.data
  const brief = execution.data.briefId
    ? await client.delivery.briefs.retrieve(
        config.organizationId,
        execution.data.briefId
      )
    : null
  if (brief?.error) return toolError(brief.error)
  const step = execution.data.stepId
    ? await client.delivery.steps.retrieve(
        config.organizationId,
        execution.data.stepId
      )
    : null
  if (step?.error) return toolError(step.error)
  const parent = execution.data.parentExecutionId
    ? await client.delivery.executions.retrieve(
        config.organizationId,
        execution.data.parentExecutionId
      )
    : null
  // A parent may be on a project this session cannot read; that costs only the
  // parent's details.
  const context = {
    execution: execution.data,
    run: run.data,
    issue: assigned,
    projectId: run.data.projectId,
    unplanned,
    brief: brief?.data ?? null,
    step: step?.data ?? null,
    parentExecution: parent?.data ?? null,
    allowedCapabilities: ROLE_CAPABILITIES[role].filter(
      (capability) =>
        config.principal?.capabilities == null ||
        config.principal.capabilities.includes(capability)
    ),
    reportingExpectations: {
      progress:
        'Report progress with the execution.report workflow against your own execution; keep the run and assigned issue updated through scoped worker tools only.',
      completion:
        'Submit a final report, then mark your own execution completed with projects_write resource execution action update. Never complete the run or close the issue; the orchestrator reconciles shared state.',
    },
  }
  const lines = [
    assigned
      ? `${assigned.identifier} · ${assigned.title}`
      : 'No Issue assigned.',
    ...(unplanned ? [] : [`Run ${run.data.number}: ${run.data.title}`]),
    `Execution ${execution.data.id} (${execution.data.role}, depth ${execution.data.delegationDepth})`,
    brief?.data ? `Brief: ${brief.data.title}` : 'Brief: none assigned',
    step?.data ? `Step: ${step.data.title}` : 'Step: none assigned',
    parent?.data
      ? `Parent: ${parent.data.id} (${parent.data.role})`
      : execution.data.parentExecutionId
        ? `Parent: ${execution.data.parentExecutionId} (could not be read)`
        : 'Parent: none (root execution)',
    `Capabilities: ${context.allowedCapabilities.length} granted`,
  ]
  return toolSuccess(lines.join('\n'), { context })
}

export async function handleExecutionUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = executionUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { execution, ...input } = parsed.data
  const ownAuthz = requireExecutionWrite(config, execution)
  if (ownAuthz) return ownAuthz
  const result = await client.delivery.executions.update(
    config.organizationId,
    execution,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatExecution(result.data), {
    execution: result.data,
  })
}

function formatCatalogEntries(
  title: string,
  entries: { key: string; name: string; id: string }[],
  totalCount: number | null,
  hasMore: boolean
): string {
  const lines = entries.map((entry) => {
    return `- ${entry.key} — ${entry.name}`
  })
  lines.unshift(
    `${title}: ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}${totalCount !== null ? ` (${totalCount} total)` : ''}${hasMore ? ' (more available)' : ''}`
  )
  return lines.join('\n')
}

export async function handleAiCatalogModelsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogModelsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { limit, reasoning, ...filters } = parsed.data
  const result = await client.delivery.catalog.models(config.organizationId, {
    ...filters,
    ...(reasoning !== undefined
      ? { supportsReasoning: reasoning === 'true' }
      : {}),
    ...(limit !== undefined ? { limit } : {}),
  })
  if (result.error !== null) return toolError(result.error)
  const entries = result.data.data
  return toolSuccess(
    formatCatalogEntries(
      'Models',
      entries,
      result.data.total_count,
      result.data.has_more
    ),
    {
      entries,
      totalCount: result.data.total_count,
      hasMore: result.data.has_more,
    }
  )
}

export async function handleAiCatalogModelGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogModelGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.model(
    config.organizationId,
    parsed.data.model
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data, null, 2), {
    entry: result.data,
  })
}

export async function handleAiCatalogHarnessesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogHarnessesListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.harnesses(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  const entries = result.data.data
  return toolSuccess(
    formatCatalogEntries(
      'Harnesses',
      entries,
      result.data.total_count,
      result.data.has_more
    ),
    {
      entries,
      totalCount: result.data.total_count,
      hasMore: result.data.has_more,
    }
  )
}

export async function handleAiCatalogHarnessGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogHarnessGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.harness(
    config.organizationId,
    parsed.data.harness
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data, null, 2), {
    entry: result.data,
  })
}

export async function handleAiCatalogRuntimeOptionsGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogRuntimeOptionsGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.runtimeOptions(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data, null, 2), result.data)
}

export async function handleAiCatalogAttributionResolve(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogAttributionResolveSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.resolve(config.organizationId, {
    harnessKey: parsed.data.harnessKey ?? null,
    modelKey: parsed.data.modelKey ?? null,
    routeKey: parsed.data.routeKey ?? null,
  })
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data, null, 2), {
    attribution: result.data as unknown as Record<string, unknown>,
  })
}

export async function handleAiCatalogSearch(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogSearchSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.search(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  const header = `Search results: ${result.data.data.length}${result.data.effort ? ` (effort: ${result.data.effort})` : ''}${result.data.has_more ? ' (more available)' : ''}`
  const lines = [
    header,
    ...result.data.data.map((item) => {
      const efforts =
        item.efforts.length > 0 ? ` [${item.efforts.join(', ')}]` : ''
      const developer = item.model.developerName ?? item.model.developerOrgKey
      const family = item.model.familyName ?? item.model.familyKey
      const meta = [developer, family].filter(Boolean).join(' · ')
      return `- ${item.model.key} — ${item.model.name}${meta ? ` (${meta})` : ''}${efforts}${item.usage30d > 0 ? ` · ${item.usage30d} runs/30d` : ''}${item.installed ? ' · installed' : ''}${item.deprecated ? ' · deprecated' : ''}`
    }),
  ]
  return toolSuccess(lines.join('\n'), result.data)
}

export async function handleAiCatalogFamiliesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogFamiliesListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.families(
    config.organizationId,
    parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  const families = result.data.data
  const lines = [
    `Families: ${families.length} entr${families.length === 1 ? 'y' : 'ies'}${result.data.total_count !== null ? ` (${result.data.total_count} total)` : ''}${result.data.has_more ? ' (more available)' : ''}`,
    ...families.map(
      (family) =>
        `- ${family.key} — ${family.name} (${family.modelCount} models, ${family.childCount} child families)`
    ),
  ]
  return toolSuccess(lines.join('\n'), {
    families,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleAiCatalogFamilyGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogFamilyGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.family(
    config.organizationId,
    parsed.data.family
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data, null, 2), result.data)
}

export async function handleAiCatalogDevelopersList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogDevelopersListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.developers(config.organizationId)
  if (result.error !== null) return toolError(result.error)
  const developers = result.data.data
  const lines = [
    `Developers: ${developers.length} entr${developers.length === 1 ? 'y' : 'ies'}${result.data.total_count !== null ? ` (${result.data.total_count} total)` : ''}${result.data.has_more ? ' (more available)' : ''}`,
    ...developers.map(
      (dev) =>
        `- ${dev.key} — ${dev.name} (${dev.modelCount} models, ${dev.familyCount} families)`
    ),
  ]
  return toolSuccess(lines.join('\n'), {
    developers,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleAiCatalogDeveloperGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = aiCatalogDeveloperGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.catalog.developer(
    config.organizationId,
    parsed.data.developer
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(JSON.stringify(result.data, null, 2), result.data)
}

export async function handleExecutionReport(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = executionReportSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { execution, ...input } = parsed.data
  const ownAuthz = requireExecutionWrite(config, execution)
  if (ownAuthz) return ownAuthz
  const result = await client.delivery.executions.report(
    config.organizationId,
    execution,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatExecution(result.data), {
    execution: result.data,
  })
}

export async function handleExecutionReportsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionReportsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const runId = config.principal ? config.principal.grant.runId : undefined
  if (runId && parsed.data.runId && parsed.data.runId !== runId)
    return toolError({
      code: 'auth/forbidden-capability',
      message: 'Run is outside the delegated scope.',
    })
  const result = await client.delivery.reports.list(
    config.organizationId,
    runId ? { ...parsed.data, runId } : parsed.data
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatExecutionReportList(result.data), {
    reports: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleExecutionReportGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = executionReportGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.reports.retrieve(
    config.organizationId,
    parsed.data.report
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatExecutionReport(result.data), {
    report: result.data,
  })
}

export async function handleExecutionReportSubmit(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = executionReportSubmitSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { execution, ...input } = parsed.data
  const ownAuthz = requireExecutionWrite(config, execution)
  if (ownAuthz) return ownAuthz
  // A plan or activity line the hooks still hold goes out before the report.
  await flushSessionUpdate(homedir(), execution, async (id, update) => {
    const sent = await client.agentSessions.update(
      config.organizationId,
      id,
      update
    )
    if (sent.error) throw new Error(sent.error.message)
  }).catch(() => undefined)
  const created = await withSessionActivity(execution, () =>
    client.delivery.executions.reports.create(
      config.organizationId,
      execution,
      input
    )
  )
  if (created.error !== null) return toolError(created.error)
  let text = formatExecutionReportLine(created.data)
  if (created.data.findings?.length) {
    text += `\n\nReport check (does not block): ${created.data.findings.map((f) => f.text).join(' ')}`
  }
  if (created.data.status === 'final')
    text += '\n\nThe report is saved. Nothing more has to be filed.'
  const session = await readSessionState(
    client.agentSessions,
    config.organizationId,
    execution
  )
  text += await docsRequirementLine(
    client,
    config,
    session.error ? undefined : session.data.runId
  )
  return toolSuccess(text, {
    report: created.data,
  })
}

export async function handleVerificationCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = verificationCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { run, ...input } = parsed.data
  // Workers must attribute the check to their own execution; the grant check
  // below enforces attribution alongside the run binding.
  const checkAuthz = requireWriteCapability(
    config,
    'verification.self.create',
    { runId: run, executionId: input.executionId ?? null }
  )
  if (checkAuthz) return checkAuthz
  const result = await client.delivery.verifications.create(
    config.organizationId,
    run,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatVerification(result.data), {
    check: result.data,
  })
}

export async function handleVerificationUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = verificationUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { check, ...input } = parsed.data
  const resolved = await client.delivery.verifications.retrieve(
    config.organizationId,
    check
  )
  if (resolved.error !== null) return toolError(resolved.error)
  const checkAuthz = requireWriteCapability(
    config,
    'verification.self.update',
    { runId: resolved.data.runId, executionId: resolved.data.executionId }
  )
  if (checkAuthz) return checkAuthz
  const result = await client.delivery.verifications.update(
    config.organizationId,
    check,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatVerification(result.data), {
    check: result.data,
  })
}

export async function handleAcceptanceCriteriaList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = acceptanceCriteriaListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.acceptanceCriteria.list(
    config.organizationId,
    parsed.data.ref
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatAcceptanceCriterionList(result.data), {
    criteria: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleAcceptanceCriteriaCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = acceptanceCriteriaCreateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { ref, ...input } = parsed.data
  const result = await client.delivery.acceptanceCriteria.create(
    config.organizationId,
    ref,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatAcceptanceCriterion(result.data), {
    criterion: result.data,
  })
}

export async function handleAcceptanceCriteriaGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = acceptanceCriteriaGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.acceptanceCriteria.retrieve(
    config.organizationId,
    parsed.data.criterion
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatAcceptanceCriterion(result.data), {
    criterion: result.data,
  })
}

export async function handleAcceptanceCriteriaUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = acceptanceCriteriaUpdateSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const { criterion, ...input } = parsed.data
  const result = await client.delivery.acceptanceCriteria.update(
    config.organizationId,
    criterion,
    input
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(formatAcceptanceCriterion(result.data), {
    criterion: result.data,
  })
}

export async function handleAcceptanceCriteriaDelete(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config)) return writeScopeError()
  const parsed = acceptanceCriteriaDeleteSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)
  const result = await client.delivery.acceptanceCriteria.delete(
    config.organizationId,
    parsed.data.criterion
  )
  if (result.error !== null) return toolError(result.error)
  return toolSuccess(`Deleted criterion ${result.data.id}.`, {
    criterion: result.data,
  })
}

export async function handleCodeAttributionGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = codeAttributionGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)

  if (parsed.data.execution) {
    const result = await client.delivery.attribution.get(
      config.organizationId,
      { executionId: parsed.data.execution }
    )
    if (result.error !== null) return toolError(result.error)
    if (!('execution' in result.data)) {
      return toolError(
        'projects/invalid-attribution-result',
        'Expected execution attribution result'
      )
    }
    const text = formatAttributionByExecution(result.data)
    return toolSuccess(text, result.data)
  }

  const result = await client.delivery.attribution.get(config.organizationId, {
    repositoryId: parsed.data.repository!,
    path: parsed.data.path!,
    ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
  })
  if (result.error !== null) return toolError(result.error)
  if (!('items' in result.data)) {
    return toolError(
      'projects/invalid-attribution-result',
      'Expected path attribution items'
    )
  }
  const text = formatAttributionByPath(parsed.data.path!, result.data.items)
  return toolSuccess(text, result.data)
}

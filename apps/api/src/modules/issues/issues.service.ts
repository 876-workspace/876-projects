import type { ActivityFilter } from '@876/projects/activity-kinds'
import {
  NO_NAME_ACCESS,
  withRecordNames,
  type NameAccess,
} from '../../platform/activity-names.js'
import { createHash } from 'node:crypto'
import type { ListViewer } from '../list-views/index.js'
import { IssueCheckPassed } from './issue-check.js'
import { namedIssueOrder } from './issue-view-fields.js'
import { resolveIssueView } from './issue-view-query.js'
import { worsensDependencyDates } from './issue-dependency-dates.js'
import {
  dependencyOrderTransition,
  evaluateDependencyOrder,
} from './issue-dependency-order.js'
import { DEFAULT_BRANCH_FORMAT } from '@876/projects/branch-name'
import { type DependencyOrderWarning } from '@876/projects/contracts'
import { UNPLANNED_ACTOR_ID } from '../delivery/delivery.lifecycle.js'
import {
  authorizeIssueMutation,
  type IssueActor,
} from './issue-authorization.js'
import {
  automaticAssigneeReason,
  buildAutomaticAssigneeMetadata,
  resolveActingSessionId,
  resolveAutomaticAssignee,
  type AutomaticAssigneeStatusMove,
  type IssueAutoAssignContext,
} from './issues.auto-assignee.js'
import { issueLifecycle } from './issue-lifecycle.js'
import {
  enforceIssueProjectDates,
  ISSUE_PROJECT_DATE_FIELDS,
  type IssueProjectDates,
} from './issue-project-dates.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { headingsFor } from '@876/projects/work-lints'
import { getLogger } from '../../platform/logger.js'
import { validateRecordWriting } from '../../platform/record-writing.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'
import * as collaboration from '../collaboration/index.js'
import * as labels from '../labels/index.js'
import * as layouts from '../layouts/index.js'
import * as projects from '../projects/index.js'
import * as releases from '../releases/index.js'
import * as tenants from '../tenants/index.js'
import * as workflows from '../workflows/index.js'
import * as workStructure from '../work-structure/index.js'
import { createRelation as insertIssueRelation } from './issue-links.repository.js'
import { summarizeLinks } from './issue-links.service.js'
import { liveClaimsForIssues } from '../issue-claims/issue-claim.reads.js'
import * as repository from './issues.repository.js'
import { consumeDraft, findDraft } from './issue-drafts.repository.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

export type TransactionRepo = repository.TransactionRepo
export function createIssueTransaction(
  tx: Prisma.TransactionClient
): TransactionRepo {
  return repository.createIssueTransaction(tx)
}

/** Adopt a Goal only when the Issue has none, inside the caller's transaction. */
export function setIssueGoalIfMissing(
  ...args: Parameters<typeof repository.setIssueGoalIfMissing>
) {
  return repository.setIssueGoalIfMissing(...args)
}
import {
  bulkUpdateIssuesBodySchema,
  createIssueBodySchema,
  createSubIssuesBodySchema,
  reorderIssueBodySchema,
  updateIssueBodySchema,
} from './issues.schemas.js'
import type {
  BulkUpdateIssuesBody,
  CreateIssueBody,
  ListIssuesQuery,
  ReorderIssueBody,
  UpdateIssueBody,
} from './issues.schemas.js'
import {
  serializeIssue,
  serializeIssueEvent,
  type IssueRow,
  type SerializedIssue,
  type SerializedIssueEvent,
  type SerializedIssueTombstone,
} from './issues.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PaginatedIssues = {
  items: SerializedIssue[]
  hasMore: boolean
  totalCount: number | null
}

export type IssueMutationContext = {
  actor?: IssueActor
  /** An agent made the call: its Issues need a description (people may skip it). */
  agentCaller?: boolean
  selectionAuthorization?: { userId: string; sourceId: string }
  draftPublisherUserId?: string
  draftPublisherTeamId?: string | null
  draftPublisherCanRead?: boolean
  /** Run every check of `create` and stop before its first write. */
  checkOnly?: boolean
  createSource?: 'api' | 'mcp' | 'integration' | 'import'
  membershipId?: string
  resolveMembershipId?: () => Promise<string>
  organizationId?: string
  permissions?: string[]
  transaction?: repository.TransactionRepo
  /** Worker-only precondition. Executed with the Issue row locked just before mutation. */
  confirmAutomaticClose?: (tx: Prisma.TransactionClient) => Promise<boolean>
  /** Optional internal cross-record precondition checked inside the Issue write transaction. */
  beforeLockedMutation?: (
    tx: Prisma.TransactionClient,
    issue: IssueRow
  ) => Promise<ProjectsError | null>
  templateProvenance?: { templateId: string; templateVersion: number }
  deferredNotifications?: Array<() => Promise<void>>
  automationRuleId?: string
  causationDepth?: number
  /** Delivery moves an Issue as its Run advances; the dependency-order check is for people and agents changing status. */
  skipDependencyOrder?: boolean
  authorizeBulkIssue?: (issue: {
    projectId?: string | null
    teamId?: string | null
  }) => Promise<boolean>
  /**
   * Runs inside the create transaction after the Issue exists, so a caller can
   * persist related rows (e.g. an external link) atomically with the Issue.
   * A throw rolls the Issue back.
   */
  /** Set when the description text originates from an external system. */
  descriptionProvenance?: 'untrusted-external'
  /** Intake answers are literal text and may not subscribe or notify people. */
  suppressDescriptionMentions?: boolean
  inCreateTransaction?: (
    tx: repository.TransactionRepo,
    issue: { id: string }
  ) => Promise<void>
  sessionId?: string | null
  runId?: string | null
  runCreatorUserId?: string | null
  tokenOwnerUserId?: string | null
  autoAssign?: IssueAutoAssignContext
  autoAssignAgentWork?: boolean
}

function mutationActor(
  context: IssueMutationContext | undefined,
  fallback: string | null,
  actor?: IssueActor
): IssueActor {
  return (
    context?.actor ??
    (context?.automationRuleId
      ? { type: 'system', id: `automation:${context.automationRuleId}` }
      : (actor ??
        (fallback ? { type: 'user', id: fallback } : { type: 'system' })))
  )
}

function eventActor(actor: IssueActor) {
  return {
    actorType: actor.type,
    actorId: actor.id ?? null,
    actorUserId: actor.type === 'user' ? (actor.id ?? null) : null,
  }
}

class RetryIssueMutation extends Error {}

function sameIssueRevision(before: IssueRow, locked: IssueRow): boolean {
  const fields: Array<keyof IssueRow> = [
    'projectId',
    'title',
    'summary',
    'description',
    'status',
    'workflowStateId',
    'typeKey',
    'workItemTypeId',
    'workKind',
    'goalId',
    'taskListId',
    'cycleId',
    'priority',
    'assigneeUserId',
    'creatorUserId',
    'parentIssueId',
    'estimate',
    'dueDate',
    'plannedStartDate',
    'plannedFinishDate',
    'plannedDurationMinutes',
    'percentComplete',
    'position',
    'revision',
    'startedAt',
    'completedAt',
    'canceledAt',
    'archivedAt',
    'deletedAt',
    'updatedAt',
    'clientVisible',
  ]
  const labels = (row: IssueRow) =>
    (row.labels ?? [])
      .map((l) => l.label.id)
      .sort()
      .join(',')
  return (
    fields.every(
      (field) => String(before[field] ?? '') === String(locked[field] ?? '')
    ) && labels(before) === labels(locked)
  )
}

class IssueMutationError extends Error {
  constructor(readonly projectsError: ProjectsError) {
    super(projectsError.message)
  }
}

function issueLayoutIncoming(
  body: CreateIssueBody | UpdateIssueBody
): layouts.LayoutFieldInput {
  const incoming: layouts.LayoutFieldInput = {}
  if (body.title !== undefined) incoming.title = body.title
  if (body.description !== undefined) incoming.description = body.description
  if (body.status !== undefined) incoming.state = body.status
  if (body.priority !== undefined) incoming.priority = body.priority
  if (body.assigneeUserId !== undefined) incoming.assignee = body.assigneeUserId
  if (body.dueDate !== undefined) incoming.dueDate = body.dueDate
  if (body.plannedStartDate !== undefined)
    incoming.startDate = body.plannedStartDate
  if (body.estimate !== undefined) incoming.estimate = body.estimate
  if (body.labelIds !== undefined) incoming.labels = body.labelIds
  if (body.goalId !== undefined) incoming.goal = body.goalId
  if (body.taskListId !== undefined) incoming.taskList = body.taskListId
  return incoming
}

function unixOrNull(value: bigint | number | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value)
}

async function issueCustomFieldLayoutValues(
  organizationId: string,
  inputs: Array<{ fieldId: string; value: unknown }>
): Promise<
  | { values: layouts.LayoutFieldInput; error: null }
  | { values: null; error: ProjectsError }
> {
  if (inputs.length === 0) return { values: {}, error: null }
  const fields = await workStructure.listCustomFields(organizationId)
  if (fields.error) return { values: null, error: fields.error }
  const byId = new Map(fields.data.map((field) => [field.id, field.key]))
  const values: layouts.LayoutFieldInput = {}
  for (const input of inputs) {
    const key = byId.get(input.fieldId)
    if (key) values[`cf:${key}`] = input.value
  }
  return { values, error: null }
}

export async function resolveIssue(
  tenantId: string,
  issueRef: string
): Promise<IssueRow | null> {
  if (issueRef.startsWith('iss_'))
    return repository.retrieve(tenantId, issueRef)
  return repository.retrieveByIdentifier(tenantId, issueRef.toUpperCase())
}

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

async function resolveProject(
  tenant: { id: string; triageProjectId: string | null },
  projectIdOrKey?: string
) {
  const target = projectIdOrKey
  if (!target)
    return { project: null, error: getError('projects/project-not-found') }

  const project = await projects.resolveProject(tenant.id, target)
  if (!project)
    return { project: null, error: getError('projects/project-not-found') }

  return { project, error: null }
}

async function resolveLabels(
  tenantId: string,
  labelInputs: string[],
  find: (input: string) => Promise<{ id: string } | undefined> = (input) =>
    labels.resolveLabel(tenantId, input)
): Promise<string[]> {
  const resolvedIds: string[] = []
  const seen = new Set<string>()

  for (const input of labelInputs) {
    const label = await find(input)
    if (label && !seen.has(label.id)) {
      seen.add(label.id)
      resolvedIds.push(label.id)
    }
  }

  return resolvedIds
}

/**
 * The stored labels only, for a check: `resolveLabel` creates a missing one.
 * A label that does not exist yet has no group, so it can refuse nothing.
 */
async function findStoredLabel(organizationId: string) {
  const stored = await labels.list(organizationId, true)
  if (stored.error) return { find: null, error: stored.error }
  const find = async (input: string) =>
    (input.startsWith('lbl_')
      ? stored.data.find((label) => label.id === input)
      : undefined) ?? stored.data.find((label) => label.name === input)
  return { find, error: null }
}

/** Applies the label-group single-select rule; the last child of a group wins. */
async function collapseLabelGroups(
  tenantId: string,
  labelIds: string[],
  retainedIds?: readonly string[]
): Promise<
  { data: string[]; error: null } | { data: null; error: ProjectsError }
> {
  return retainedIds?.length
    ? labels.collapseGroupSelection(tenantId, labelIds, undefined, retainedIds)
    : labels.collapseGroupSelection(tenantId, labelIds)
}

async function validateParentHierarchy(
  tenantId: string,
  parentIssueId: string | null,
  childHierarchyLevel: number,
  childTeamId?: string | null,
  childIssueId?: string,
  transaction?: repository.TransactionRepo
): Promise<ProjectsError | null> {
  if (parentIssueId === null) return null
  if (parentIssueId === childIssueId)
    return getError('projects/issue-parent-self')
  const retrieve = transaction
    ? transaction.retrieveIssueForUpdate
    : repository.retrieve
  const parent = await retrieve(tenantId, parentIssueId)
  if (!parent || parent.deletedAt != null || parent.archivedAt != null)
    return getError('projects/issue-parent-not-found')
  if (parent.teamId && childTeamId && parent.teamId !== childTeamId)
    return getError('projects/issue-parent-team-mismatch')
  const seen = new Set<string>([parent.id])
  let ancestorId = parent.parentIssueId
  for (let depth = 0; ancestorId !== null && depth < 50; depth += 1) {
    if (ancestorId === childIssueId || seen.has(ancestorId))
      return getError('projects/issue-parent-cycle')
    seen.add(ancestorId)
    const ancestor = await retrieve(tenantId, ancestorId)
    if (!ancestor || ancestor.deletedAt != null || ancestor.archivedAt != null)
      return getError('projects/issue-parent-not-found')
    ancestorId = ancestor.parentIssueId
  }
  if (ancestorId !== null) return getError('projects/issue-parent-cycle')
  const parentType = await workStructure.resolveWorkItemTypeByKey(
    tenantId,
    parent.typeKey
  )
  if (!parentType || childHierarchyLevel >= parentType.hierarchyLevel)
    return getError('projects/issue-parent-type-invalid', {
      param: 'parentIssue',
    })
  return null
}

async function resolveCreateState(
  tenantId: string,
  status?: string,
  teamId?: string | null
) {
  return status
    ? workStructure.resolveWorkflowStateByKey(tenantId, status, teamId)
    : workStructure.resolveDefaultWorkflowState(tenantId, teamId)
}

export async function resolveTriageEntry(
  tenantId: string,
  teamId: string,
  context: IssueMutationContext | undefined,
  hasProject: boolean
) {
  const team = await repository.getTriageSettings(tenantId, teamId)
  if (!team?.triageEnabled) return null
  const source = context?.createSource
  const membershipId =
    context?.membershipId ?? (await context?.resolveMembershipId?.())
  const member = membershipId
    ? await repository.findTriageMember(tenantId, teamId, membershipId)
    : null
  const nonMember = membershipId !== undefined && !member
  const eligible =
    source === 'integration' ||
    source === 'import' ||
    (source === 'mcp' && !hasProject) ||
    (source === 'api' && team.triageApiEnabled) ||
    nonMember
  if (!eligible) return null
  return {
    state: await repository.findTriageState(tenantId, teamId),
    source: source ?? 'non-member',
  }
}

async function resolveCreateType(
  tenantId: string,
  projectDefaultWorkItemTypeId: string | null | undefined,
  typeKey?: string
) {
  if (typeKey) return workStructure.resolveWorkItemTypeByKey(tenantId, typeKey)
  if (projectDefaultWorkItemTypeId)
    return workStructure.resolveWorkItemTypeById(
      tenantId,
      projectDefaultWorkItemTypeId
    )
  return workStructure.resolveDefaultWorkItemType(tenantId)
}

async function resolveChildWorkItemType(
  organizationId: string,
  tenantId: string,
  parentTypeKey: string
) {
  const parentType = await workStructure.resolveWorkItemTypeByKey(
    tenantId,
    parentTypeKey
  )
  if (!parentType)
    return { type: null, error: getError('projects/work-item-type-not-found') }
  const types = await workStructure.listWorkItemTypes(organizationId)
  if (types.error) return { type: null, error: types.error }
  const [type] = types.data
    .filter((candidate) => candidate.hierarchyLevel < parentType.hierarchyLevel)
    .sort(
      (a, b) =>
        Number(b.isDefault) - Number(a.isDefault) ||
        b.hierarchyLevel - a.hierarchyLevel ||
        a.position - b.position ||
        a.key.localeCompare(b.key)
    )
  if (!type)
    return { type: null, error: getError('projects/issue-parent-type-invalid') }
  return { type, error: null }
}

/** A caller with no identity, limited to the projects the request may read. */
function anonymousViewer(
  readableProjectIds: readonly string[] | undefined
): ListViewer {
  return {
    userId: null,
    permissions: [],
    readableProjectIds: readableProjectIds ? new Set(readableProjectIds) : null,
    roleKeys: [],
  }
}

export async function list(
  organizationId: string,
  query: ListIssuesQuery,
  readableTeamIds?: readonly string[],
  idScope: {
    issueIds?: readonly string[]
    excludeIssueIds?: readonly string[]
    readableProjectIds?: readonly string[]
    allowUnassignedWorkspace?: boolean
    requireTeam?: boolean
    strictCursor?: boolean
  } = {},
  /** Who reads saved views; without one, only shared views resolve. */
  viewer: ListViewer = anonymousViewer(idScope.readableProjectIds)
): Promise<ServiceResult<PaginatedIssues>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const view = await resolveIssueView({
    organizationId,
    tenantId: tenant.id,
    query,
    scope: { ...idScope, readableTeamIds },
    viewer,
  })
  if (view.error !== null) return { data: null, error: view.error }

  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const named = view.data ? namedIssueOrder(view.data.sort) : undefined
  // Created and updated page by their ID tie-break, and closed by its own
  // cursor. Every other view sort is ranked so no row repeats or goes missing.
  const ranked =
    view.data && !['updated', 'created', 'completed'].includes(named ?? '')
      ? view.data.sort
      : undefined
  const order = view.data
    ? ranked
      ? 'updated'
      : named!
    : (query.order ?? 'updated')
  const includeDeleted = query.include_deleted === 'true'

  const status = query.status
    ? query.status
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    : undefined
  const priority = query.priority
    ? query.priority
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    : undefined
  const workKind = query.workKind
    ? query.workKind
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    : undefined
  const label = query.label
    ? (Array.isArray(query.label) ? query.label : [query.label])
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter(Boolean)
    : undefined

  const options: repository.ListIssuesOptions = {
    project: query.project,
    team: query.team ?? query.team_id,
    goalId: query.goalId,
    cycleId: query.cycleId,
    releaseId: query.releaseId ?? query.release,
    typeKey: query.typeKey,
    workKind,
    github: query.github,
    status,
    ...(query.status_ids
      ? {
          statusIds: query.status_ids
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }
      : {}),
    priority,
    assignee: query.assignee,
    label,
    parent: query.parent,
    q: query.q,
    updatedSince: query.updated_since,
    includeDeleted,
    includeArchived:
      query.include_archived === 'true' ||
      (view.data?.includesArchived ?? false),
    ...(view.data ? { viewWhere: view.data.where } : {}),
    ...(ranked ? { rankedSort: ranked } : {}),
    creator: query.creator,
    ...(query.claimed !== undefined
      ? { claimed: query.claimed === 'true' }
      : {}),
    order,
    limit,
    startingAfter: query.starting_after,
    endingBefore: query.ending_before,
    readableTeamIds,
    ...idScope,
  }

  const rows = await repository.list(tenant.id, options)
  const hasMore = rows.length > limit
  // A view page read backwards keeps the rows nearest its cursor.
  const takeNewerPage =
    (order === 'completed' || view.data !== null) &&
    !query.starting_after &&
    Boolean(query.ending_before)
  const pagedRows = hasMore
    ? takeNewerPage
      ? rows.slice(-limit)
      : rows.slice(0, limit)
    : rows
  const totalCount = await repository.count(tenant.id, {
    project: query.project,
    team: query.team ?? query.team_id,
    goalId: query.goalId,
    cycleId: query.cycleId,
    releaseId: query.releaseId ?? query.release,
    typeKey: query.typeKey,
    workKind,
    github: query.github,
    status,
    ...(query.status_ids
      ? {
          statusIds: query.status_ids
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }
      : {}),
    priority,
    assignee: query.assignee,
    label,
    parent: query.parent,
    q: query.q,
    updatedSince: query.updated_since,
    includeDeleted,
    includeArchived: options.includeArchived,
    ...(view.data ? { viewWhere: view.data.where } : {}),
    creator: query.creator,
    ...(query.claimed !== undefined
      ? { claimed: query.claimed === 'true' }
      : {}),
    readableTeamIds,
    ...idScope,
  })

  const issueIds = pagedRows.map((row) => row.id)
  const enrichmentMap = await repository.getBatchEnrichment(issueIds)
  const linkSummaries = await summarizeLinks(tenant.id, issueIds)
  const structures = await Promise.all(
    pagedRows.map((row) => workStructure.getIssueStructure(tenant.id, row))
  )
  const items = pagedRows.map((row, index) => {
    const details = enrichmentMap.get(row.id)
    const links = linkSummaries.get(row.id)
    return serializeIssue(row, {
      projectKey: row.project?.key,
      labels: details?.labels,
      commentCount: details?.commentCount ?? 0,
      subIssueCount: details?.subIssueCount ?? 0,
      blocked: links?.blocked ?? false,
      relationCount: links?.relationCount ?? 0,
      dependencyCount: links?.dependencyCount ?? 0,
      ...structures[index],
    })
  })

  return {
    data: { items, hasMore, totalCount },
    error: null,
  }
}

/**
 * An agent's Issue needs a description: the refusal lists the headings of its
 * type and an example, from the table the checks and projects_describe share.
 */
function describeIssueError(typeKey: string | null | undefined): ProjectsError {
  const rule = headingsFor('issue', typeKey)!
  return getError('projects/invalid-request', {
    message: `description: an Issue needs a description. Headings for ${typeKey ?? 'this type'}: ${rule.sections.join(', ')}. Example: ${JSON.stringify(rule.example)}`,
    param: 'description',
  })
}

export async function create(
  organizationId: string,
  body: CreateIssueBody,
  context?: IssueMutationContext
): Promise<ServiceResult<SerializedIssue>> {
  const parsed = createIssueBodySchema.safeParse(body)
  if (!parsed.success)
    return { data: null, error: getError('projects/invalid-request') }
  body = parsed.data
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const actor = mutationActor(context, body.creatorUserId ?? null, body.actor)
  const attempt = body.selectionSource
  const source = attempt
    ? await resolveIssue(tenant.id, attempt.issueRef)
    : null
  if (
    attempt &&
    (!context?.selectionAuthorization ||
      context.selectionAuthorization.userId !== actor.id ||
      context.selectionAuthorization.sourceId !== source?.id ||
      actor.type !== 'user' ||
      !source ||
      source.deletedAt != null ||
      source.archivedAt != null ||
      body.projectId !== source.projectId ||
      (body.teamId ?? null) !== source.teamId ||
      (body.parentIssueId && body.parentIssueId !== source.id))
  )
    return { data: null, error: getError('projects/issue-not-found') }

  if (attempt && source)
    body = {
      ...body,
      parentIssueId: attempt.relationship === 'child' ? source.id : null,
    }

  const attemptIssueId =
    attempt && source
      ? 'iss_' +
        createHash('sha256')
          .update(
            JSON.stringify([
              tenant.id,
              actor.id,
              source.id,
              attempt.draftId.toLowerCase(),
            ])
          )
          .digest('hex')
          .slice(0, 32)
      : null
  const authorization =
    context?.organizationId && context.organizationId !== organizationId
      ? getError('projects/forbidden')
      : await authorizeIssueMutation({
          organizationId,
          actor,
          assigneeUserId: body.assigneeUserId,
          permissions: context?.permissions,
          action: 'create',
        })
  if (authorization) return { data: null, error: authorization }
  // An earlier publish answers a repeated create with its Issue.
  const replay = (issueId: string) => {
    if (context?.checkOnly) throw new IssueCheckPassed()
    return retrieve(organizationId, issueId)
  }
  if (attemptIssueId && source) {
    const replayed = await repository.retrieve(tenant.id, attemptIssueId)
    if (replayed)
      return replayed.projectId === source.projectId &&
        replayed.teamId === source.teamId
        ? replay(replayed.id)
        : { data: null, error: getError('projects/issue-not-found') }
  }
  if (!body.title.trim())
    return { data: null, error: getError('projects/invalid-request') }
  if (context?.agentCaller && !body.description?.trim())
    return { data: null, error: describeIssueError(body.typeKey) }
  const writing = validateRecordWriting('issue', body)
  if (writing.error) return { data: null, error: writing.error }
  // Keep the Execution as the actor. Credit a human only from authenticated
  // context or the same-organization Run, never the customer's request body.
  const actingAgent = actor.type === 'agent' && context?.createSource === 'mcp'
  const humanFromContext = context?.tokenOwnerUserId?.trim()
  const agentPrincipal = actingAgent
    ? humanFromContext && humanFromContext !== 'local-operator'
      ? humanFromContext
      : context?.sessionId?.startsWith('agex_')
        ? ((
            await repository
              .findExecutionRunContext(organizationId, context.sessionId)
              .catch(() => null)
          )?.createdByUserId ?? null)
        : null
    : null
  const projectResolution = body.projectId
    ? await resolveProject(tenant, body.projectId)
    : null
  if (projectResolution?.error)
    return { data: null, error: projectResolution.error }
  const targetProject = projectResolution?.project ?? null
  const dateError = await enforceIssueProjectDates(
    organizationId,
    targetProject,
    body
  )
  if (dateError) return { data: null, error: dateError }

  const savedDraft = body.savedDraft
  const draftOwner =
    savedDraft &&
    actor.type === 'user' &&
    actor.id &&
    context?.draftPublisherUserId === actor.id
      ? { tenantId: tenant.id, ownerUserId: actor.id }
      : null
  const replayDraft = async (
    publishedIssueId: string
  ): Promise<ServiceResult<SerializedIssue>> => {
    if (!context?.draftPublisherCanRead)
      return { data: null, error: getError('projects/issue-draft-conflict') }
    const original = await resolveIssue(tenant.id, publishedIssueId)
    if (
      !original ||
      original.deletedAt !== null ||
      original.projectId !== (targetProject?.id ?? null) ||
      (original.teamId ?? null) !==
        (context?.draftPublisherTeamId ?? body.teamId ?? null)
    )
      return { data: null, error: getError('projects/issue-draft-conflict') }
    return replay(publishedIssueId)
  }
  if (savedDraft) {
    if (!draftOwner)
      return { data: null, error: getError('projects/issue-draft-not-found') }
    const draft = await findDraft(draftOwner, savedDraft.id)
    if (!draft)
      return { data: null, error: getError('projects/issue-draft-not-found') }
    if (draft.publishedIssueId) return replayDraft(draft.publishedIssueId)
    if (draft.revision !== savedDraft.revision)
      return { data: null, error: getError('projects/issue-draft-conflict') }
  }

  let resolvedLabelIds: string[] = []
  if (body.labelIds && body.labelIds.length > 0) {
    const stored = context?.checkOnly
      ? await findStoredLabel(organizationId)
      : null
    if (stored?.error) return { data: null, error: stored.error }
    resolvedLabelIds = await resolveLabels(
      tenant.id,
      body.labelIds,
      stored?.find
    )
  }
  if (resolvedLabelIds.length > 0) {
    const collapsed = await collapseLabelGroups(tenant.id, resolvedLabelIds)
    if (collapsed.error !== null) return { data: null, error: collapsed.error }
    resolvedLabelIds = collapsed.data
  }

  const templateParent =
    attempt?.relationship === 'child' && !body.typeKey
      ? source
      : context?.transaction && body.parentIssueId && !body.typeKey
        ? await context.transaction.retrieveIssueForUpdate(
            tenant.id,
            body.parentIssueId
          )
        : null
  const childType = templateParent
    ? await resolveChildWorkItemType(
        organizationId,
        tenant.id,
        templateParent.typeKey
      )
    : null
  if (childType?.error) return { data: null, error: childType.error }
  const workItemType =
    childType?.type ??
    (await resolveCreateType(
      tenant.id,
      targetProject?.defaultWorkItemTypeId,
      body.typeKey
    ))
  if (!workItemType)
    return { data: null, error: getError('projects/work-item-type-not-found') }
  const typeKey = workItemType.key

  const parentError = await validateParentHierarchy(
    tenant.id,
    body.parentIssueId ?? null,
    workItemType.hierarchyLevel,
    body.teamId,
    undefined,
    context?.transaction
  )
  if (parentError) return { data: null, error: parentError }

  const goal = body.goalId
    ? await workStructure.resolveGoalById(tenant.id, body.goalId)
    : null
  if (body.goalId && !goal)
    return { data: null, error: getError('projects/goal-not-found') }
  if (goal && goal.projectId !== targetProject?.id)
    return {
      data: null,
      error: getError('projects/goal-in-another-project'),
    }

  const taskList = body.taskListId
    ? await workStructure.resolveTaskListById(tenant.id, body.taskListId)
    : null
  if (
    body.taskListId &&
    (!taskList || taskList.projectId !== targetProject?.id)
  )
    return { data: null, error: getError('projects/task-list-not-found') }

  const cycle = body.cycleId
    ? await workStructure.resolveCycleById(tenant.id, body.cycleId)
    : null
  if (
    body.cycleId &&
    (!cycle || (cycle.projectId && cycle.projectId !== targetProject?.id))
  )
    return { data: null, error: getError('projects/cycle-not-found') }

  const release = body.releaseId
    ? await releases.resolveReleaseById(tenant.id, body.releaseId)
    : null
  if (body.releaseId) {
    if (!release)
      return { data: null, error: getError('projects/release-not-found') }
    if (release.projectId && release.projectId !== targetProject?.id)
      return {
        data: null,
        error: getError('projects/release-project-mismatch'),
      }
  }

  const introducedInRelease = body.introducedInReleaseId
    ? await releases.resolveReleaseById(tenant.id, body.introducedInReleaseId)
    : null
  if (body.introducedInReleaseId && !introducedInRelease)
    return { data: null, error: getError('projects/release-not-found') }

  const customFieldValidation =
    await workStructure.validateIssueCustomFieldValues(
      tenant.id,
      workItemType.id,
      body.customFields ?? []
    )
  if (customFieldValidation.error)
    return { data: null, error: customFieldValidation.error }

  const createFieldValues = await issueCustomFieldLayoutValues(
    organizationId,
    body.customFields ?? []
  )
  if (createFieldValues.error)
    return { data: null, error: createFieldValues.error }
  const createLayoutCheck = await layouts.enforceLayoutRules({
    organizationId,
    entity: 'work-item',
    workItemTypeId: workItemType.id,
    existing: {},
    incoming: {
      ...issueLayoutIncoming(body),
      ...createFieldValues.values,
    },
  })
  if (createLayoutCheck.error)
    return { data: null, error: createLayoutCheck.error }
  // Every write of a create comes after this line.
  if (context?.checkOnly) throw new IssueCheckPassed()

  const priority = body.priority ?? 'none'
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const issueId = attemptIssueId ?? generateId('issue')
  let createdRow: IssueRow
  let triageEntry: { teamId: string; source: string } | null = null
  const createdMentionedUserIds =
    body.description && !context?.suppressDescriptionMentions
      ? collaboration.mentionedUserIds(
          body.description,
          body.creatorUserId ?? null
        )
      : []

  // Pre-resolve tenant-level workflow state outside the transaction so
  // concurrent Issue creates never request a second pool connection while
  // holding the sequence lock.
  const preResolvedState = !body.teamId
    ? await resolveCreateState(tenant.id, body.status)
    : undefined

  try {
    const transact = context?.transaction
      ? <T>(callback: (tx: repository.TransactionRepo) => Promise<T>) =>
          callback(context.transaction!)
      : repository.transaction
    createdRow = await transact(async (tx) => {
      if (goal) {
        const liveGoal = await workStructure.lockLiveGoal(
          tx.transactionClient,
          tenant.id,
          goal.id,
          { projectId: targetProject?.id ?? null }
        )
        if (!liveGoal)
          throw new IssueMutationError(getError('projects/goal-not-found'))
      }
      const allocation = targetProject
        ? await tx.allocateIssueNumber(targetProject.id, body.teamId)
        : body.teamId
          ? await tx.allocateWorkspaceIssueNumber(tenant.id, body.teamId)
          : await tx.allocateWorkspaceIssueNumber(tenant.id)
      if (!allocation)
        throw new IssueMutationError(getError('projects/team-not-in-project'))
      if (cycle?.teamId && cycle.teamId !== allocation.teamId)
        throw new IssueMutationError(getError('projects/cycle-not-found'))
      if (
        cycle &&
        !cycle.teamId &&
        allocation.teamId &&
        (await workStructure.isTeamCycleEnabled(tenant.id, allocation.teamId))
      )
        throw new IssueMutationError(getError('projects/cycle-not-found'))
      const triage = allocation.teamId
        ? await resolveTriageEntry(
            tenant.id,
            allocation.teamId,
            context,
            Boolean(targetProject)
          )
        : null
      if (triage && allocation.teamId)
        triageEntry = { teamId: allocation.teamId, source: triage.source }
      const state = triage
        ? triage.state
        : allocation.teamId
          ? await resolveCreateState(tenant.id, body.status, allocation.teamId)
          : preResolvedState !== undefined
            ? preResolvedState
            : await resolveCreateState(tenant.id, body.status)
      if (!state)
        throw new IssueMutationError(
          getError(
            allocation.teamId
              ? 'projects/workflow-state-invalid-for-team'
              : 'projects/workflow-state-not-found',
            { param: 'status' }
          )
        )
      const status = state.key
      const startedAt = state.category === 'started' ? timestamp : null
      const { completedAt, canceledAt } = issueLifecycle(
        state.category,
        timestamp
      )
      const identifier = `${allocation.key}-${allocation.number}`
      const issue = await tx.createIssue({
        id: issueId,
        tenantId: tenant.id,
        ...context?.templateProvenance,
        projectId: allocation.projectId,
        ...(allocation.teamId ? { teamId: allocation.teamId } : {}),
        number: allocation.number,
        identifier,
        title: body.title.trim(),
        summary: body.summary?.trim() || null,
        description: body.description ?? null,
        descriptionProvenance: context?.descriptionProvenance ?? null,
        status,
        workflowStateId: state.id,
        typeKey,
        workItemTypeId: workItemType.id,
        workKind: body.workKind ?? null,
        goalId: goal?.id ?? null,
        taskListId: taskList?.id ?? null,
        cycleId: cycle?.id ?? null,
        releaseId: release?.id ?? null,
        introducedInReleaseId: introducedInRelease?.id ?? null,
        priority,
        assigneeUserId: body.assigneeUserId ?? null,
        creatorUserId: actor.type === 'user' ? (actor.id ?? null) : null,
        creatorActorType: actor.type,
        creatorActorId: actor.id ?? null,
        parentIssueId: body.parentIssueId ?? null,
        estimate: body.estimate ?? null,
        dueDate: nullableToDbUnixSeconds(body.dueDate),
        plannedStartDate: nullableToDbUnixSeconds(body.plannedStartDate),
        plannedFinishDate: nullableToDbUnixSeconds(body.plannedFinishDate),
        plannedDurationMinutes: body.plannedDurationMinutes ?? null,
        percentComplete: body.percentComplete ?? null,
        position: body.position ?? 0,
        startedAt,
        completedAt,
        canceledAt,
        createdAt: timestamp,
        updatedAt: timestamp,
      })

      await tx.createEvent({
        id: generateId('issueEvent'),
        tenantId: tenant.id,
        issueId: issue.id,
        ...eventActor(actor),
        ...(agentPrincipal && agentPrincipal !== 'local-operator'
          ? { actorUserId: agentPrincipal }
          : {}),
        type: 'created',
        fromValue: null,
        toValue: identifier,
        createdAt: timestamp,
      })

      if (cycle)
        await tx.createEvent({
          id: generateId('issueEvent'),
          tenantId: tenant.id,
          issueId: issue.id,
          ...eventActor(actor),
          type: 'cycle-changed',
          fromValue: null,
          toValue: cycle.id,
          createdAt: timestamp,
        })

      await automation.appendOutboxEvent(tx.transactionClient, {
        tenantId: tenant.id,
        type: 'work-item.created',
        subjectType: 'work-item',
        subjectId: issue.id,
        payload: {
          organizationId,
          projectId: issue.projectId,
          identifier,
          typeKey,
          status,
        },
        causationDepth: context?.causationDepth ?? 0,
      })

      if (resolvedLabelIds.length > 0)
        await tx.setLabels(issue.tenantId, issue.id, resolvedLabelIds)

      if (body.customFields && body.customFields.length > 0) {
        const customFields = await workStructure.setCustomFieldValuesForTenant(
          tenant.id,
          issue.id,
          body.customFields,
          body.creatorUserId,
          tx.transactionClient
        )
        if (customFields.error) throw new IssueMutationError(customFields.error)
      }

      await collaboration.ensureFollows(tx.transactionClient, tenant.id, [
        ...(body.creatorUserId
          ? [
              {
                subjectType: 'work-item',
                subjectId: issue.id,
                userId: body.creatorUserId,
              },
            ]
          : []),
        ...(body.assigneeUserId
          ? [
              {
                subjectType: 'work-item',
                subjectId: issue.id,
                userId: body.assigneeUserId,
              },
            ]
          : []),
        ...createdMentionedUserIds.map((userId) => ({
          subjectType: 'work-item',
          subjectId: issue.id,
          userId,
        })),
      ])

      if (attempt && source) {
        const currentSource = await tx.retrieveIssueForUpdate(
          tenant.id,
          source.id
        )
        if (
          !currentSource ||
          currentSource.deletedAt != null ||
          currentSource.archivedAt != null ||
          currentSource.projectId !== issue.projectId ||
          (currentSource.teamId ?? null) !== (issue.teamId ?? null) ||
          (attempt.relationship === 'child' &&
            currentSource.typeKey !== source.typeKey)
        )
          throw new IssueMutationError(
            getError('projects/issue-update-conflict')
          )
        if (attempt.relationship === 'related') {
          const [sourceIssueId, targetIssueId] = [source.id, issue.id].sort()
          const relation = await insertIssueRelation(
            {
              id: generateId('issueRelation'),
              tenantId: tenant.id,
              sourceIssueId,
              targetIssueId,
              type: 'relates-to',
              directed: false,
              createdBy: actor.id ?? null,
              createdAt: timestamp,
            },
            tx.transactionClient
          )
          await tx.createEvent({
            id: generateId('issueEvent'),
            tenantId: tenant.id,
            issueId: issue.id,
            ...eventActor(actor),
            type: 'relation-added',
            toValue: source.identifier,
            metadata: {
              linkId: relation.id,
              type: 'relates-to',
              targetIssueId: source.id,
            },
            createdAt: timestamp,
          })
        }
      }
      if (savedDraft && draftOwner) {
        const consumed = await consumeDraft(
          tx.transactionClient,
          draftOwner,
          savedDraft.id,
          savedDraft.revision,
          issue.id
        )
        if (!consumed.count)
          throw new IssueMutationError(
            getError('projects/issue-draft-conflict')
          )
      }

      await context?.inCreateTransaction?.(tx, issue)

      return issue
    })
  } catch (error) {
    if (error instanceof IssueMutationError) {
      if (
        error.projectsError.code === 'projects/issue-draft-conflict' &&
        savedDraft &&
        draftOwner &&
        !context?.transaction
      ) {
        const winner = await findDraft(draftOwner, savedDraft.id)
        if (winner?.publishedIssueId)
          return replayDraft(winner.publishedIssueId)
      }
      return { data: null, error: error.projectsError }
    }
    if (
      attemptIssueId &&
      source &&
      !context?.transaction &&
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      const recovered = await repository.retrieve(tenant.id, attemptIssueId)
      if (
        recovered &&
        recovered.projectId === source.projectId &&
        recovered.teamId === source.teamId
      )
        return retrieve(organizationId, recovered.id)
    }
    if (
      typeof error === 'object' &&
      error &&
      'code' in error &&
      error.code === 'P2002' &&
      'meta' in error &&
      JSON.stringify(error.meta).includes('identifier')
    )
      return {
        data: null,
        error: getError('projects/issue-identifier-conflict'),
      }
    throw error
  }

  const notifyMentions = () =>
    collaboration.notifyMentionedUsers({
      tenantId: tenant.id,
      userIds: createdMentionedUserIds,
      subjectType: 'work-item',
      subjectId: createdRow.id,
      title: `You were mentioned in ${createdRow.identifier}`,
    })
  if (context?.transaction && context.deferredNotifications)
    context.deferredNotifications.push(notifyMentions)
  else {
    await notifyMentions()
    for (const notify of context?.deferredNotifications ?? []) await notify()
  }

  if (context?.transaction)
    return {
      data: {
        ...serializeIssue(createdRow, { projectKey: targetProject?.key ?? '' }),
        ...writing.fields,
      },
      error: null,
    }

  if (createdRow.goalId) {
    await cascadeGoalsSafely(tenant.id, organizationId, [createdRow.goalId])
  }

  const entered = triageEntry as { teamId: string; source: string } | null
  if (entered)
    await workStructure
      .recordTriageEntry({
        tenantId: tenant.id,
        teamId: entered.teamId,
        source: entered.source,
        issue: createdRow,
        now: timestamp,
      })
      .catch((error: unknown) =>
        getLogger('issues').warn(
          { error, issueId: createdRow.id },
          'Triage entry bookkeeping failed'
        )
      )

  const enrichment = await repository.getBatchEnrichment([createdRow.id])
  const details = enrichment.get(createdRow.id)
  const structure = await workStructure.getIssueStructure(tenant.id, createdRow)
  const linkSummary = (await summarizeLinks(tenant.id, [createdRow.id])).get(
    createdRow.id
  )

  return {
    data: {
      ...serializeIssue(createdRow, {
        projectKey: targetProject?.key ?? '',
        labels: details?.labels,
        commentCount: details?.commentCount ?? 0,
        subIssueCount: details?.subIssueCount ?? 0,
        blocked: linkSummary?.blocked ?? false,
        relationCount: linkSummary?.relationCount ?? 0,
        dependencyCount: linkSummary?.dependencyCount ?? 0,
        ...structure,
      }),
      ...writing.fields,
    },
    error: null,
  }
}

export async function retrieve(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedIssue>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const row = issueRef.startsWith('iss_')
    ? await repository.retrieve(tenant.id, issueRef)
    : await repository.retrieveByIdentifier(tenant.id, issueRef.toUpperCase())
  if (!row || row.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }

  const enrichment = await repository.getBatchEnrichment([row.id])
  const details = enrichment.get(row.id)
  const structure = await workStructure.getIssueStructure(tenant.id, row)
  const linkSummary = (await summarizeLinks(tenant.id, [row.id])).get(row.id)
  const branchFormat = row.projectId
    ? await repository.getBranchFormat(row.projectId)
    : DEFAULT_BRANCH_FORMAT

  const shipped = (
    await releases.shippedStateForIssues(tenant.id, [row.id])
  ).get(row.id)
  const claims = (await liveClaimsForIssues(tenant.id, [row.id])).get(row.id)

  return {
    data: {
      ...serializeIssue(row, {
        branchFormat,
        projectKey: row.project?.key,
        labels: details?.labels,
        commentCount: details?.commentCount ?? 0,
        subIssueCount: details?.subIssueCount ?? 0,
        blocked: linkSummary?.blocked ?? false,
        relationCount: linkSummary?.relationCount ?? 0,
        dependencyCount: linkSummary?.dependencyCount ?? 0,
        ...structure,
      }),
      ...(shipped ? { shipped } : {}),
      ...(claims?.length ? { claims } : {}),
    },
    error: null,
  }
}

/**
 * Applies an Issue update. GitHub outbound sync for two-way repositories runs
 * from the work-item.updated outbox event, never in the request path, so
 * outbound failures cannot fail the update and every path (including a passed
 * transaction) is covered.
 */
export async function update(
  organizationId: string,
  issueRef: string,
  body: UpdateIssueBody,
  context?: IssueMutationContext,
  transaction?: repository.TransactionRepo,
  retry = 0
): Promise<ServiceResult<SerializedIssue>> {
  const parsedBody = updateIssueBodySchema.safeParse(body)
  if (!parsedBody.success)
    return updateWithoutOutbound(
      organizationId,
      issueRef,
      body,
      context,
      transaction,
      retry
    )
  const requestedStatus = parsedBody.data.status
  if (requestedStatus === undefined && parsedBody.data.teamId === undefined)
    return updateWithoutOutbound(
      organizationId,
      issueRef,
      body,
      context,
      transaction,
      retry
    )

  class UpdateAbort extends Error {
    constructor(readonly result: ServiceResult<SerializedIssue>) {
      super('issue-update-aborted')
    }
  }

  const transact = async <T>(
    work: (tx: repository.TransactionRepo) => Promise<T>
  ): Promise<T> => {
    if (!transaction) return repository.transaction(work)
    await transaction.transactionClient.$executeRawUnsafe(
      'SAVEPOINT issue_update_hold'
    )
    try {
      const value = await work(transaction)
      await transaction.transactionClient.$executeRawUnsafe(
        'RELEASE SAVEPOINT issue_update_hold'
      )
      return value
    } catch (error) {
      await transaction.transactionClient.$executeRawUnsafe(
        'ROLLBACK TO SAVEPOINT issue_update_hold'
      )
      throw error
    }
  }

  let result: ServiceResult<SerializedIssue>
  let previous: IssueRow
  let finalCategory: string | undefined
  try {
    const committed = await transact(async (tx) => {
      const tenantResolution = await resolveTenant(organizationId)
      if (tenantResolution.error !== null)
        throw new UpdateAbort({ data: null, error: tenantResolution.error })
      const tenant = tenantResolution.tenant
      const execution =
        requestedStatus !== undefined && context?.sessionId
          ? await tx.transactionClient.execution.findFirst({
              where: { tenantId: tenant.id, id: context.sessionId },
              select: {
                runId: true,
                parentExecutionId: true,
                harnessKey: true,
                status: true,
                finishedAt: true,
                sessionOutcome: true,
                runtimeBinding: { select: { machineId: true } },
              },
            })
          : null
      // Claim lock before Issue row, the order a worker launch takes them.
      if (requestedStatus !== undefined && context?.sessionId) {
        const target = await tx.transactionClient.issue.findFirst({
          where: {
            tenantId: tenant.id,
            ...(issueRef.startsWith('iss_')
              ? { id: issueRef }
              : { identifier: issueRef.toUpperCase() }),
          },
          select: { id: true },
        })
        if (target) {
          const claims = await import('../issue-claims/index.js')
          await claims.lockIssueClaim(
            tx.transactionClient,
            tenant.id,
            target.id
          )
        }
      }
      const existing = await tx.retrieveIssueForUpdate(tenant.id, issueRef)
      if (!existing || existing.deletedAt !== null)
        throw new UpdateAbort({
          data: null,
          error: getError('projects/issue-not-found'),
        })

      if (!transaction) {
        if (
          body.expectedRevision !== undefined &&
          existing.revision !== body.expectedRevision
        )
          throw new UpdateAbort({
            data: null,
            error: getError('projects/issue-revision-conflict', {
              param: 'expectedRevision',
              description: `Expected revision ${body.expectedRevision} but the current revision is ${existing.revision ?? 0}.`,
              details: {
                expectedRevision: body.expectedRevision,
                currentRevision: existing.revision ?? 0,
              },
            }),
          })
        if (
          context?.confirmAutomaticClose &&
          !(await context.confirmAutomaticClose(tx.transactionClient))
        )
          throw new UpdateAbort({
            data: null,
            error: getError('projects/issue-auto-close-ineligible'),
          })
        const precondition = await context?.beforeLockedMutation?.(
          tx.transactionClient,
          existing
        )
        if (precondition)
          throw new UpdateAbort({ data: null, error: precondition })
      }

      const timestamp = toDbUnixSeconds(nowUnixSeconds())
      const executionLive =
        execution !== null &&
        execution.finishedAt === null &&
        execution.sessionOutcome === null &&
        ['queued', 'running'].includes(execution.status)
      if (
        requestedStatus !== undefined &&
        context?.sessionId &&
        executionLive &&
        execution &&
        existing.projectId !== null &&
        existing.creatorActorId !== UNPLANNED_ACTOR_ID
      ) {
        const targetTeamId =
          parsedBody.data.teamId ?? existing.teamId ?? undefined
        const states = targetTeamId
          ? await workStructure.listWorkflowStates(organizationId, targetTeamId)
          : await workStructure.listWorkflowStates(organizationId)
        let candidates = states.error
          ? []
          : states.data.filter(
              (state) => state.category === 'started' && !state.archivedAt
            )
        if (!states.error && targetTeamId && candidates.length === 0) {
          const orgStates =
            await workStructure.listWorkflowStates(organizationId)
          if (!orgStates.error)
            candidates = orgStates.data.filter(
              (state) => state.category === 'started' && !state.archivedAt
            )
        }
        const policy = existing.projectId
          ? await tx.transactionClient.projectDevelopmentPolicy.findFirst({
              where: { projectId: existing.projectId },
            })
          : null
        const preferredId = policy?.startedStateId
        const target =
          candidates.find((state) => preferredId && state.id === preferredId) ??
          [...candidates].sort(
            (a, b) => a.position - b.position || a.id.localeCompare(b.id)
          )[0]
        if (target?.key === requestedStatus) {
          const claims = await import('../issue-claims/index.js')
          try {
            await claims.claimIssue(tx.transactionClient, {
              organizationId,
              tenantId: existing.tenantId,
              projectId: existing.projectId,
              issueId: existing.id,
              runId: execution.runId,
              executionId: context.sessionId,
              parentExecutionId: execution.parentExecutionId,
              harnessKey: execution.harnessKey,
              machineId: execution.runtimeBinding?.machineId ?? null,
              timestamp,
            })
          } catch (error) {
            const refusal = claims.claimRefusal(error)
            if (refusal) throw new UpdateAbort({ data: null, error: refusal })
            throw error
          }
        }
      }

      let updated: ServiceResult<SerializedIssue>
      try {
        updated = await updateWithoutOutbound(
          organizationId,
          issueRef,
          body,
          context,
          tx,
          retry
        )
      } catch (error) {
        if (error instanceof IssueMutationError)
          throw new UpdateAbort({ data: null, error: error.projectsError })
        throw error
      }
      if (updated.error !== null) throw new UpdateAbort(updated)

      let nextCategory: string | undefined
      const stateChanged =
        existing.status !== updated.data.status ||
        (existing.teamId ?? null) !== (updated.data.teamId ?? null)
      if (stateChanged) {
        const previousState = await workStructure.resolveWorkflowStateByKey(
          tenant.id,
          existing.status,
          existing.teamId
        )
        const nextState = await workStructure.resolveWorkflowStateByKey(
          tenant.id,
          updated.data.status,
          updated.data.teamId ?? null
        )
        nextCategory = nextState?.category
        if (
          previousState?.category === 'started' &&
          nextState &&
          nextState.category !== 'started'
        )
          await tx.transactionClient.issueClaim.updateMany({
            where: {
              tenantId: tenant.id,
              issueId: existing.id,
              releasedAt: null,
            },
            data: {
              releasedAt: timestamp,
              releaseReason: 'issue-moved',
              updatedAt: timestamp,
            },
          })
      }
      return { result: updated, previous: existing, nextCategory }
    })
    result = committed.result
    previous = committed.previous
    finalCategory = committed.nextCategory
  } catch (error) {
    if (error instanceof UpdateAbort) return error.result
    if (error instanceof IssueMutationError)
      return { data: null, error: error.projectsError }
    throw error
  }

  if (!transaction) {
    const nextGoalId =
      body.goalId !== undefined ? body.goalId : (previous.goalId ?? null)
    const previousGoalId = previous.goalId ?? null
    const statusChanged = previous.status !== result.data.status
    const goalChanged = previousGoalId !== nextGoalId
    if (statusChanged || goalChanged) {
      const affectedGoals: Array<string | null | undefined> = []
      if (goalChanged) affectedGoals.push(previousGoalId, nextGoalId)
      else if (statusChanged) affectedGoals.push(nextGoalId)
      await cascadeGoalsSafely(previous.tenantId, organizationId, affectedGoals)
    }
    if (statusChanged && isClosedCategory(finalCategory)) {
      await settleHandoffs(previous.tenantId, [result.data.id])
      result = {
        data: {
          ...result.data,
          ...(await runningSessionsSafely(previous.tenantId, result.data.id)),
          ...(await closeRunsSafely(organizationId, [result.data.id])),
        },
        error: null,
      }
    }
  }
  // GitHub outbound sync is owned by the development-provider worker, which
  // consumes the work-item.updated outbox event written in the same transaction.
  return result
}

async function updateWithoutOutbound(
  organizationId: string,
  issueRef: string,
  body: UpdateIssueBody,
  context?: IssueMutationContext,
  transaction?: repository.TransactionRepo,
  retry = 0,
  fallbackToOrgWorkflowState = false
): Promise<ServiceResult<SerializedIssue>> {
  const parsed =
    context?.autoAssign && Object.keys(body).length === 0
      ? ({ success: true, data: {} as UpdateIssueBody } as const)
      : updateIssueBodySchema.safeParse(body)
  if (!parsed.success)
    return { data: null, error: getError('projects/invalid-request') }
  body = parsed.data
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const existing = transaction
    ? await transaction.retrieveIssueForUpdate(tenant.id, issueRef)
    : await resolveIssue(tenant.id, issueRef)
  if (!existing || existing.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  // The standing no-Issue bucket is bookkeeping for sessions: it takes no
  // Goal and no status change, so it never reads as work.
  if (
    existing.creatorActorId === UNPLANNED_ACTOR_ID &&
    ((body.status !== undefined && body.status !== existing.status) ||
      (body.goalId !== undefined && body.goalId !== existing.goalId))
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: body.goalId !== undefined ? 'goalId' : 'status',
        description:
          'The standing no-Issue bucket takes no Goal and no status change.',
      }),
    }

  if (
    transaction &&
    body.expectedRevision !== undefined &&
    existing.revision !== body.expectedRevision
  )
    return {
      data: null,
      error: getError('projects/issue-revision-conflict', {
        details: {
          issueId: existing.id,
          expectedRevision: body.expectedRevision,
          currentRevision: existing.revision,
        },
      }),
    }

  const actor = mutationActor(context, body.actorUserId ?? null, body.actor)
  const authorization =
    context?.organizationId && context.organizationId !== organizationId
      ? getError('projects/forbidden')
      : await authorizeIssueMutation({
          organizationId,
          actor,
          assigneeUserId: body.assigneeUserId,
          permissions: context?.permissions,
          action: 'edit',
        })
  if (authorization) return { data: null, error: authorization }
  if (
    context?.agentCaller &&
    body.description !== undefined &&
    !body.description?.trim()
  )
    return { data: null, error: describeIssueError(body.typeKey ?? null) }
  const writing = validateRecordWriting('issue', body)
  if (writing.error) return { data: null, error: writing.error }
  if (
    body.creatorUserId !== undefined &&
    body.creatorUserId !== existing.creatorUserId
  )
    return { data: null, error: getError('projects/invalid-request') }
  if (body.title !== undefined && !body.title.trim())
    return { data: null, error: getError('projects/invalid-request') }
  let newProjectId: string | null | undefined
  let targetProjectKey = existing.project?.key ?? ''
  let resolvedTargetProject: Awaited<
    ReturnType<typeof projects.resolveProject>
  > = null
  if (body.projectId === null) {
    newProjectId = null
    targetProjectKey = ''
  } else if (body.projectId !== undefined) {
    const projectResolution = await resolveProject(tenant, body.projectId)
    if (projectResolution.error !== null)
      return { data: null, error: projectResolution.error }
    newProjectId = projectResolution.project.id
    targetProjectKey = projectResolution.project.key
    resolvedTargetProject = projectResolution.project
  }

  let resolvedLabelIds: string[] | undefined
  if (body.labelIds !== undefined)
    resolvedLabelIds = await resolveLabels(tenant.id, body.labelIds)
  if (resolvedLabelIds !== undefined) {
    const collapsed = await collapseLabelGroups(
      tenant.id,
      resolvedLabelIds,
      existing.labels?.map((entry) => entry.label.id)
    )
    if (collapsed.error !== null) return { data: null, error: collapsed.error }
    resolvedLabelIds = collapsed.data
  }

  const targetProjectId =
    newProjectId === undefined ? existing.projectId : newProjectId
  if (
    targetProjectId !== existing.projectId &&
    existing.goalId &&
    body.goalId === undefined
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'goalId',
        message:
          'Select a Goal in the destination project or explicitly clear the current Goal before moving.',
      }),
    }
  const movedToProject = targetProjectId !== existing.projectId
  const datesToCheck: IssueProjectDates = {}
  for (const field of ISSUE_PROJECT_DATE_FIELDS) {
    if (body[field] !== undefined) datesToCheck[field] = body[field]
    else if (movedToProject) datesToCheck[field] = existing[field]
  }
  if (
    targetProjectId &&
    Object.values(datesToCheck).some((date) => date != null)
  ) {
    const projectForDates =
      resolvedTargetProject ??
      (await projects.resolveProject(tenant.id, targetProjectId))
    if (!projectForDates)
      return { data: null, error: getError('projects/project-not-found') }
    const dateError = await enforceIssueProjectDates(
      organizationId,
      projectForDates,
      datesToCheck
    )
    if (dateError) return { data: null, error: dateError }
  }
  const targetTeamId = body.teamId ?? existing.teamId ?? undefined
  const teamChanged =
    body.teamId !== undefined && body.teamId !== (existing.teamId ?? undefined)
  const validateTeamAssociation = Boolean(
    targetTeamId &&
    (body.teamId !== undefined || targetProjectId !== existing.projectId)
  )
  if (
    teamChanged &&
    (existing.parentIssueId || (existing._count?.children ?? 0) > 0)
  )
    return { data: null, error: getError('projects/invalid-request') }
  let stateMappingRule: string | null = null
  if (teamChanged && body.status === undefined) {
    const sourceState = await workStructure.resolveWorkflowStateByKey(
      tenant.id,
      existing.status,
      existing.teamId
    )
    const destination = await workStructure.listWorkflowStates(
      organizationId,
      targetTeamId
    )
    if (destination.error) return { data: null, error: destination.error }
    const sameKey = destination.data.find(
      (state) => state.key === existing.status
    )
    const categoryDefault = destination.data.find(
      (state) => state.category === sourceState?.category && state.isDefault
    )
    const sameCategory = destination.data.find(
      (state) => state.category === sourceState?.category
    )
    const targetDefault = destination.data.find((state) => state.isDefault)
    const mapped = sameKey ?? categoryDefault ?? sameCategory ?? targetDefault
    stateMappingRule = sameKey
      ? 'same-key'
      : categoryDefault || sameCategory
        ? 'same-category'
        : 'target-default'
    if (!mapped)
      return {
        data: null,
        error: getError('projects/workflow-state-not-found'),
      }
    body = { ...body, status: mapped.key }
  }
  const targetStatus =
    body.status === undefined
      ? null
      : ((await workStructure.resolveWorkflowStateByKey(
          tenant.id,
          body.status,
          targetTeamId
        )) ??
        (fallbackToOrgWorkflowState && targetTeamId
          ? await workStructure.resolveWorkflowStateByKey(
              tenant.id,
              body.status
            )
          : null))
  if (body.status !== undefined && !targetStatus) {
    const states = await workStructure.listWorkflowStates(
      organizationId,
      targetTeamId
    )
    const keys = states.data?.map((state) => state.key).join(', ')
    return {
      data: null,
      error: getError(
        targetTeamId
          ? 'projects/workflow-state-invalid-for-team'
          : 'projects/workflow-state-not-found',
        {
          param: 'status',
          description: keys
            ? `Unknown status. Configured workflow-state keys: ${keys}.`
            : 'Unknown status. List configured workflow states and retry.',
        }
      ),
    }
  }

  const targetType =
    body.typeKey === undefined
      ? null
      : await workStructure.resolveWorkItemTypeByKey(tenant.id, body.typeKey)
  if (body.typeKey !== undefined && !targetType)
    return { data: null, error: getError('projects/work-item-type-not-found') }

  const effectiveType =
    targetType ??
    (await workStructure.resolveWorkItemTypeByKey(tenant.id, existing.typeKey))
  if (!effectiveType)
    return { data: null, error: getError('projects/work-item-type-not-found') }

  if (body.parentIssueId !== undefined || body.typeKey !== undefined) {
    const parentError = await validateParentHierarchy(
      tenant.id,
      body.parentIssueId === undefined
        ? existing.parentIssueId
        : body.parentIssueId,
      effectiveType.hierarchyLevel,
      targetTeamId,
      existing.id
    )
    if (parentError) return { data: null, error: parentError }
  }

  const targetGoal =
    body.goalId === undefined || body.goalId === null
      ? null
      : await workStructure.resolveGoalById(tenant.id, body.goalId)
  if (body.goalId !== undefined && body.goalId !== null && !targetGoal)
    return { data: null, error: getError('projects/goal-not-found') }
  if (targetGoal && targetGoal.projectId !== targetProjectId)
    return {
      data: null,
      error: getError('projects/goal-in-another-project'),
    }

  const targetTaskList =
    body.taskListId === undefined || body.taskListId === null
      ? null
      : await workStructure.resolveTaskListById(tenant.id, body.taskListId)
  if (
    body.taskListId !== undefined &&
    body.taskListId !== null &&
    (!targetTaskList || targetTaskList.projectId !== targetProjectId)
  )
    return { data: null, error: getError('projects/task-list-not-found') }

  const targetCycle =
    body.cycleId === undefined || body.cycleId === null
      ? null
      : await workStructure.resolveCycleById(tenant.id, body.cycleId)
  if (
    body.cycleId !== undefined &&
    body.cycleId !== null &&
    (!targetCycle ||
      (targetCycle.teamId && targetCycle.teamId !== targetTeamId) ||
      (!targetCycle.teamId &&
        targetTeamId &&
        (await workStructure.isTeamCycleEnabled(tenant.id, targetTeamId))) ||
      (targetCycle.projectId && targetCycle.projectId !== targetProjectId))
  )
    return { data: null, error: getError('projects/cycle-not-found') }

  const targetRelease =
    body.releaseId === undefined || body.releaseId === null
      ? null
      : await releases.resolveReleaseById(tenant.id, body.releaseId)
  if (body.releaseId !== undefined && body.releaseId !== null) {
    if (!targetRelease)
      return { data: null, error: getError('projects/release-not-found') }
    if (targetRelease.projectId && targetRelease.projectId !== targetProjectId)
      return {
        data: null,
        error: getError('projects/release-project-mismatch'),
      }
  }

  const targetIntroducedInRelease =
    body.introducedInReleaseId === undefined ||
    body.introducedInReleaseId === null
      ? null
      : await releases.resolveReleaseById(tenant.id, body.introducedInReleaseId)
  if (
    body.introducedInReleaseId !== undefined &&
    body.introducedInReleaseId !== null &&
    !targetIntroducedInRelease
  ) {
    return { data: null, error: getError('projects/release-not-found') }
  }

  if (body.customFields !== undefined || body.typeKey !== undefined) {
    const validation = await workStructure.validateIssueCustomFieldValues(
      tenant.id,
      effectiveType.id,
      body.customFields ?? [],
      existing.id
    )
    if (validation.error) return { data: null, error: validation.error }
  }

  const updateFieldValues = await issueCustomFieldLayoutValues(
    organizationId,
    body.customFields ?? []
  )
  if (updateFieldValues.error)
    return { data: null, error: updateFieldValues.error }
  const layoutEnrichment = await repository.getBatchEnrichment([existing.id])
  const storedValues = await workStructure.listCustomFieldValuesForTenant(
    tenant.id,
    existing.id
  )
  const storedCustomFields: layouts.LayoutFieldInput = {}
  for (const value of storedValues)
    storedCustomFields[`cf:${value.fieldKey}`] = value.value
  const layoutExisting: layouts.LayoutFieldInput = {
    title: existing.title,
    description: existing.description,
    state: existing.status,
    priority: existing.priority,
    assignee: existing.assigneeUserId,
    dueDate: unixOrNull(existing.dueDate),
    startDate: unixOrNull(existing.plannedStartDate),
    estimate: existing.estimate,
    labels:
      layoutEnrichment.get(existing.id)?.labels?.map((label) => label.id) ?? [],
    goal: existing.goalId,
    taskList: existing.taskListId ?? null,
    ...storedCustomFields,
  }
  const layoutIncoming: layouts.LayoutFieldInput = {
    ...issueLayoutIncoming(body),
    ...updateFieldValues.values,
  }
  const updateLayoutCheck = await layouts.enforceLayoutRules({
    organizationId,
    entity: 'work-item',
    workItemTypeId: effectiveType.id,
    existing: layoutExisting,
    incoming: layoutIncoming,
  })
  if (updateLayoutCheck.error)
    return { data: null, error: updateLayoutCheck.error }

  const statusChanged =
    body.status !== undefined && body.status !== existing.status
  if (statusChanged) {
    const transitionCheck = await workflows.checkTransition({
      tenantId: tenant.id,
      workItemTypeId: effectiveType.id,
      fromStateKey: existing.status,
      toStateKey: body.status as string,
      fieldValues: { ...layoutExisting, ...layoutIncoming },
      comment: body.comment ?? null,
      permissions: context?.permissions,
    })
    if (transitionCheck.error)
      return { data: null, error: transitionCheck.error }
  }

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  let startedAt: bigint | null | undefined
  let completedAt: bigint | null | undefined
  let canceledAt: bigint | null | undefined

  const existingState = statusChanged
    ? await workStructure.resolveWorkflowStateByKey(
        tenant.id,
        existing.status,
        existing.teamId
      )
    : null

  if (statusChanged && targetStatus) {
    const lifecycle = issueLifecycle(targetStatus.category, timestamp, {
      category: existingState?.category,
      completedAt: existing.completedAt,
      canceledAt: existing.canceledAt,
    })
    completedAt = lifecycle.completedAt
    canceledAt = lifecycle.canceledAt
    if (targetStatus.category === 'started' && existing.startedAt == null)
      startedAt = timestamp
  }

  const eventsToWrite: Array<{
    type: string
    fromValue: string | null
    toValue: string | null
    metadata?: Prisma.InputJsonValue
  }> = []

  for (const [field, type] of [
    ['title', 'title-changed'],
    ['description', 'description-changed'],
    ['dueDate', 'due-date-changed'],
  ] as const) {
    if (
      body[field] !== undefined &&
      String(body[field] ?? '') !== String(existing[field] ?? '')
    ) {
      eventsToWrite.push({
        type,
        fromValue:
          field === 'description'
            ? null
            : existing[field] == null
              ? null
              : String(existing[field]),
        toValue:
          field === 'description'
            ? null
            : body[field] == null
              ? null
              : String(body[field]),
      })
    }
  }
  if (newProjectId !== undefined && newProjectId !== existing.projectId) {
    // Existing project-specific structure cannot follow an Issue to another scope.
    if (body.taskListId === undefined) body = { ...body, taskListId: null }
    if (body.cycleId === undefined) body = { ...body, cycleId: null }
    if (body.releaseId === undefined) body = { ...body, releaseId: null }
  }
  if (teamChanged && body.cycleId === undefined && existing.cycleId) {
    const oldCycle = await workStructure.resolveCycleById(
      tenant.id,
      existing.cycleId
    )
    if (
      oldCycle &&
      ((oldCycle.teamId && oldCycle.teamId !== targetTeamId) ||
        (!oldCycle.teamId &&
          targetTeamId &&
          (await workStructure.isTeamCycleEnabled(tenant.id, targetTeamId))))
    )
      body = { ...body, cycleId: null }
  }

  if (body.status !== undefined && body.status !== existing.status) {
    eventsToWrite.push({
      type: 'status-changed',
      fromValue: existing.status,
      toValue: body.status,
      ...(context?.confirmAutomaticClose
        ? { metadata: { reason: 'team-inactivity' } }
        : {}),
    })
    if (
      targetStatus?.category === 'completed' &&
      existingState?.category !== 'completed'
    ) {
      eventsToWrite.push({
        type: 'closed',
        fromValue: existing.status,
        toValue: body.status,
      })
    }
    if (
      (existingState?.category === 'completed' ||
        existingState?.category === 'canceled') &&
      targetStatus?.category !== 'completed' &&
      targetStatus?.category !== 'canceled'
    ) {
      eventsToWrite.push({
        type: 'reopened',
        fromValue: existing.status,
        toValue: body.status,
      })
    }
  }

  if (body.priority !== undefined && body.priority !== existing.priority) {
    eventsToWrite.push({
      type: 'priority-changed',
      fromValue: existing.priority,
      toValue: body.priority,
    })
  }

  if (
    body.workKind !== undefined &&
    body.workKind !== (existing.workKind ?? null)
  ) {
    eventsToWrite.push({
      type: 'work-kind-changed',
      fromValue: existing.workKind ?? null,
      toValue: body.workKind,
    })
  }

  let automaticAssigneeUserId: string | null = null
  if (
    body.assigneeUserId !== undefined &&
    body.assigneeUserId !== existing.assigneeUserId
  ) {
    eventsToWrite.push(
      body.assigneeUserId === null
        ? {
            type: 'unassigned',
            fromValue: existing.assigneeUserId ?? null,
            toValue: null,
          }
        : {
            type: 'assigned',
            fromValue: existing.assigneeUserId ?? null,
            toValue: body.assigneeUserId,
          }
    )
  } else if (
    body.assigneeUserId === undefined &&
    existing.assigneeUserId === null
  ) {
    const statusMove: AutomaticAssigneeStatusMove | null =
      statusChanged && targetStatus
        ? {
            changed: true,
            fromKey: existing.status,
            fromCategory: existingState?.category ?? null,
            toKey: targetStatus.key,
            toCategory: targetStatus.category,
          }
        : null
    const baseAutoContext = { ...context, organizationId }
    const reason = automaticAssigneeReason(statusMove, baseAutoContext)
    if (reason) {
      const sessionId = resolveActingSessionId(body, baseAutoContext)
      let runId = context?.autoAssign?.runId ?? context?.runId ?? null
      let runCreatorUserId =
        context?.autoAssign?.runCreatorUserId !== undefined
          ? context.autoAssign.runCreatorUserId
          : context?.runCreatorUserId
      if (runCreatorUserId === undefined && sessionId) {
        const runInfo = await repository.findExecutionRunContext(
          organizationId,
          sessionId,
          transaction?.transactionClient
        )
        if (runInfo) {
          runId = runId ?? runInfo.runId
          runCreatorUserId = runInfo.createdByUserId
        } else {
          runCreatorUserId = null
        }
      }
      automaticAssigneeUserId = await resolveAutomaticAssignee({
        existing: { ...existing, projectId: targetProjectId },
        body,
        context: {
          ...baseAutoContext,
          ...(sessionId ? { sessionId } : {}),
          ...(runId ? { runId } : {}),
          ...(runCreatorUserId !== undefined ? { runCreatorUserId } : {}),
        },
        status: statusMove,
        resolvers: {
          findExecutionRun: (orgId, execId) =>
            repository.findExecutionRunContext(
              orgId,
              execId,
              transaction?.transactionClient
            ),
          isProjectSettingEnabled: (orgId, projectId) =>
            repository.isAutoAssignAgentWorkEnabled(orgId, projectId),
        },
      })
      if (automaticAssigneeUserId) {
        eventsToWrite.push({
          type: 'assigned',
          fromValue: null,
          toValue: automaticAssigneeUserId,
          metadata: buildAutomaticAssigneeMetadata({
            reason,
            sessionId,
            runId,
          }),
        })
      }
    }
  }

  const effectiveAssigneeUserId =
    body.assigneeUserId !== undefined
      ? body.assigneeUserId
      : (automaticAssigneeUserId ?? existing.assigneeUserId)

  if (newProjectId !== undefined && newProjectId !== existing.projectId) {
    eventsToWrite.push({
      type: 'project-changed',
      fromValue: existing.projectId,
      toValue: newProjectId,
    })
  }

  if (teamChanged && body.teamId) {
    eventsToWrite.push({
      type: 'issue.team_changed',
      fromValue: existing.teamId ?? null,
      toValue: body.teamId,
      metadata: {
        fromTeamId: existing.teamId ?? null,
        toTeamId: body.teamId,
        statusBefore: existing.status,
        statusAfter: body.status ?? existing.status,
        workflowStateIdBefore: existing.workflowStateId,
        workflowStateIdAfter: targetStatus?.id ?? existing.workflowStateId,
        workflowStateMapping: stateMappingRule,
        cycleBefore: existing.cycleId ?? null,
        cycleAfter:
          body.cycleId === undefined
            ? (existing.cycleId ?? null)
            : body.cycleId,
        removedLabels: [],
        assigneeBefore: existing.assigneeUserId,
        assigneeAfter: effectiveAssigneeUserId,
        projectBefore: existing.projectId,
        projectAfter: targetProjectId,
      },
    })
  }

  if (
    body.goalId !== undefined &&
    (existing.goalId ?? null) !== (targetGoal?.id ?? null)
  ) {
    eventsToWrite.push({
      type: 'goal-changed',
      fromValue: existing.goalId ?? null,
      toValue: targetGoal?.id ?? null,
    })
  }

  if (
    body.taskListId !== undefined &&
    (existing.taskListId ?? null) !== (targetTaskList?.id ?? null)
  ) {
    eventsToWrite.push({
      type: 'task-list-changed',
      fromValue: existing.taskListId ?? null,
      toValue: targetTaskList?.id ?? null,
    })
  }

  if (
    body.cycleId !== undefined &&
    (existing.cycleId ?? null) !== (targetCycle?.id ?? null)
  ) {
    eventsToWrite.push({
      type: 'cycle-changed',
      fromValue: existing.cycleId ?? null,
      toValue: targetCycle?.id ?? null,
    })
  }

  if (
    body.releaseId !== undefined &&
    (existing.releaseId ?? null) !== (targetRelease?.id ?? null)
  ) {
    eventsToWrite.push({
      type: 'release-changed',
      fromValue: existing.releaseId ?? null,
      toValue: targetRelease?.id ?? null,
    })
  }

  if (
    body.introducedInReleaseId !== undefined &&
    (existing.introducedInReleaseId ?? null) !==
      (targetIntroducedInRelease?.id ?? null)
  ) {
    eventsToWrite.push({
      type: 'introduced-in-release-changed',
      fromValue: existing.introducedInReleaseId ?? null,
      toValue: targetIntroducedInRelease?.id ?? null,
    })
  }

  if (resolvedLabelIds !== undefined) {
    const existingLabelIds = existing.labels
      ? existing.labels.map((issueLabel) => issueLabel.label.id)
      : []
    const currentSet = new Set(existingLabelIds)
    const nextSet = new Set(resolvedLabelIds)

    for (const id of resolvedLabelIds) {
      if (!currentSet.has(id))
        eventsToWrite.push({ type: 'labeled', fromValue: null, toValue: id })
    }
    for (const id of existingLabelIds) {
      if (!nextSet.has(id))
        eventsToWrite.push({ type: 'unlabeled', fromValue: id, toValue: null })
    }
  }

  // Preserve attribution for the bounded legacy adapter's additional fields,
  // without introducing advanced management UI or large value snapshots.
  const otherFields = [
    'summary',
    'typeKey',
    'parentIssueId',
    'estimate',
    'plannedStartDate',
    'plannedFinishDate',
    'plannedDurationMinutes',
    'percentComplete',
    'position',
  ] as const
  const changedProperties: string[] = otherFields.filter(
    (field) =>
      body[field] !== undefined &&
      String(body[field] ?? '') !== String(existing[field] ?? '')
  )
  if (
    body.customFields?.some(
      (input) =>
        JSON.stringify(
          storedValues.find((value) => value.fieldId === input.fieldId)
            ?.value ?? null
        ) !== JSON.stringify(input.value)
    )
  )
    changedProperties.push('customFields')
  if (changedProperties.length)
    eventsToWrite.push({
      type: 'properties-changed',
      fromValue: null,
      toValue: changedProperties.join(', '),
    })

  const updateParams: repository.UpdateIssueParams = { updatedAt: timestamp }
  if (newProjectId !== undefined) updateParams.projectId = newProjectId
  if (teamChanged && body.teamId) updateParams.teamId = body.teamId
  if (body.title !== undefined) updateParams.title = body.title.trim()
  if (body.summary !== undefined)
    updateParams.summary = body.summary?.trim() || null
  if (body.description !== undefined) {
    updateParams.description = body.description
    // A local description edit makes the text local again.
    updateParams.descriptionProvenance = null
  }
  if (body.status !== undefined) updateParams.status = body.status
  if (targetStatus) updateParams.workflowStateId = targetStatus.id
  if (body.typeKey !== undefined) {
    updateParams.typeKey = body.typeKey
    updateParams.workItemTypeId = targetType?.id ?? null
  }
  if (body.workKind !== undefined) updateParams.workKind = body.workKind
  if (body.goalId !== undefined) updateParams.goalId = targetGoal?.id ?? null
  if (body.taskListId !== undefined)
    updateParams.taskListId = targetTaskList?.id ?? null
  if (body.cycleId !== undefined) updateParams.cycleId = targetCycle?.id ?? null
  if (body.releaseId !== undefined)
    updateParams.releaseId = targetRelease?.id ?? null
  if (body.introducedInReleaseId !== undefined)
    updateParams.introducedInReleaseId = targetIntroducedInRelease?.id ?? null
  if (body.priority !== undefined) updateParams.priority = body.priority
  if (body.assigneeUserId !== undefined)
    updateParams.assigneeUserId = body.assigneeUserId
  else if (automaticAssigneeUserId !== null)
    updateParams.assigneeUserId = automaticAssigneeUserId
  if (body.creatorUserId !== undefined)
    updateParams.creatorUserId = body.creatorUserId
  if (body.parentIssueId !== undefined)
    updateParams.parentIssueId = body.parentIssueId
  if (body.estimate !== undefined) updateParams.estimate = body.estimate
  if (body.dueDate !== undefined)
    updateParams.dueDate = nullableToDbUnixSeconds(body.dueDate)
  if (body.plannedStartDate !== undefined)
    updateParams.plannedStartDate = nullableToDbUnixSeconds(
      body.plannedStartDate
    )
  if (body.plannedFinishDate !== undefined)
    updateParams.plannedFinishDate = nullableToDbUnixSeconds(
      body.plannedFinishDate
    )
  if (body.plannedDurationMinutes !== undefined)
    updateParams.plannedDurationMinutes = body.plannedDurationMinutes
  if (body.percentComplete !== undefined)
    updateParams.percentComplete = body.percentComplete
  if (body.position !== undefined) updateParams.position = body.position
  if (startedAt !== undefined) updateParams.startedAt = startedAt
  if (completedAt !== undefined) updateParams.completedAt = completedAt
  if (canceledAt !== undefined) updateParams.canceledAt = canceledAt

  const isAutoAssignOnlyNoOp =
    Boolean(context?.autoAssign) &&
    automaticAssigneeUserId === null &&
    eventsToWrite.length === 0 &&
    resolvedLabelIds === undefined &&
    body.customFields === undefined &&
    Object.keys(body).every(
      (key) =>
        key === 'actor' ||
        key === 'actorUserId' ||
        key === 'expectedRevision' ||
        (body as Record<string, unknown>)[key] === undefined
    )
  if (isAutoAssignOnlyNoOp) {
    const enrichment = await repository.getBatchEnrichment([existing.id])
    const details = enrichment.get(existing.id)
    const structure = await workStructure.getIssueStructure(tenant.id, existing)
    const linkSummary = (await summarizeLinks(tenant.id, [existing.id])).get(
      existing.id
    )
    return {
      data: {
        ...serializeIssue(existing, {
          projectKey: targetProjectKey,
          labels: details?.labels,
          commentCount: details?.commentCount ?? 0,
          subIssueCount: details?.subIssueCount ?? 0,
          blocked: linkSummary?.blocked ?? false,
          relationCount: linkSummary?.relationCount ?? 0,
          dependencyCount: linkSummary?.dependencyCount ?? 0,
          ...structure,
        }),
        ...writing.fields,
      },
      error: null,
    }
  }

  let updatedRow: IssueRow
  const updatedMentionedUserIds =
    body.description !== undefined && body.description !== null
      ? collaboration.mentionedUserIds(
          body.description,
          body.actorUserId ?? null
        )
      : []

  let dependencyScheduleWarning = false
  let dependencyOrderWarning: DependencyOrderWarning | null = null
  try {
    const transact = transaction
      ? <T>(callback: (tx: repository.TransactionRepo) => Promise<T>) =>
          callback(transaction)
      : repository.transaction
    updatedRow = await transact(async (tx) => {
      if (targetGoal) {
        const liveGoal = await workStructure.lockLiveGoal(
          tx.transactionClient,
          tenant.id,
          targetGoal.id,
          { projectId: targetProjectId }
        )
        if (!liveGoal)
          throw new IssueMutationError(getError('projects/goal-not-found'))
      }
      if (!transaction) {
        const locked = await tx.retrieveIssueForUpdate(tenant.id, existing.id)
        if (!locked || locked.deletedAt !== null)
          throw new IssueMutationError(getError('projects/issue-not-found'))
        if (
          body.expectedRevision !== undefined &&
          locked.revision !== body.expectedRevision
        )
          throw new IssueMutationError(
            getError('projects/issue-revision-conflict', {
              param: 'expectedRevision',
              description: `Expected revision ${body.expectedRevision} but the current revision is ${locked.revision ?? 0}.`,
              details: {
                expectedRevision: body.expectedRevision,
                currentRevision: locked.revision ?? 0,
              },
            })
          )
        if (!sameIssueRevision(existing, locked)) throw new RetryIssueMutation()
        if (
          context?.confirmAutomaticClose &&
          !(await context.confirmAutomaticClose(tx.transactionClient))
        )
          throw new IssueMutationError(
            getError('projects/issue-auto-close-ineligible')
          )
        const precondition = await context?.beforeLockedMutation?.(
          tx.transactionClient,
          locked
        )
        if (precondition) throw new IssueMutationError(precondition)
      }
      // Team-owned Issues must stay on a Project that the Team is attached to.
      if (
        validateTeamAssociation &&
        targetTeamId &&
        (!targetProjectId ||
          !(await tx.teamIsActiveOnProject(targetProjectId, targetTeamId)))
      )
        throw new IssueMutationError(getError('projects/team-not-in-project'))
      const orderTransition =
        statusChanged &&
        targetStatus &&
        !context?.skipDependencyOrder &&
        !context?.confirmAutomaticClose
          ? dependencyOrderTransition(
              existingState?.category,
              targetStatus.category
            )
          : null
      if (orderTransition) {
        const checks = await repository.readDependencyOrderChecks(
          tx.transactionClient,
          { tenantId: tenant.id, issueId: existing.id }
        )
        const warning = checks
          ? await evaluateDependencyOrder(
              tenant.id,
              orderTransition,
              checks.edges
            )
          : null
        if (warning && checks?.policy === 'block')
          throw new IssueMutationError(
            getError('projects/issue-dependency-order-blocked', {
              details: { dependencyWarning: warning },
            })
          )
        if (warning && body.dependencyOrder === 'ask')
          throw new IssueMutationError(
            getError('projects/issue-dependency-order-unconfirmed', {
              details: { dependencyWarning: warning },
            })
          )
        dependencyOrderWarning = warning
      }
      if (
        targetProjectId &&
        targetProjectId === existing.projectId &&
        !teamChanged &&
        (changedProperties.includes('plannedStartDate') ||
          changedProperties.includes('plannedFinishDate'))
      ) {
        const checks = await repository.readDependencyDateChecks(
          tx.transactionClient,
          {
            tenantId: tenant.id,
            projectId: targetProjectId,
            issueId: existing.id,
            teamId: targetTeamId ?? null,
          }
        )
        if (checks) {
          const dates = {
            plannedStartDate:
              updateParams.plannedStartDate === undefined
                ? existing.plannedStartDate
                : updateParams.plannedStartDate,
            plannedFinishDate:
              updateParams.plannedFinishDate === undefined
                ? existing.plannedFinishDate
                : updateParams.plannedFinishDate,
          }
          const conflict = checks.edges.some((edge) =>
            worsensDependencyDates(
              edge,
              edge,
              edge.predecessorIssueId === existing.id
                ? { ...edge, predecessor: dates }
                : { ...edge, successor: dates }
            )
          )
          if (conflict && checks.mode === 'strict')
            throw new IssueMutationError(
              getError('projects/issue-dependency-date-conflict')
            )
          dependencyScheduleWarning = conflict
        }
      }
      const txUpdateParams: repository.UpdateIssueParams = { ...updateParams }
      const txEvents = [...eventsToWrite]
      let movedToIdentifier: string | null = null
      if (
        newProjectId !== undefined &&
        newProjectId !== existing.projectId &&
        newProjectId !== null
      ) {
        const lastDash = existing.identifier.lastIndexOf('-')
        const currentPrefix =
          lastDash > 0 ? existing.identifier.slice(0, lastDash) : ''
        const targetPrefix = targetProjectKey ?? null
        if (!targetTeamId && targetPrefix && targetPrefix === currentPrefix) {
          // Moving into a project that already shares the exact same key prefix
          // keeps the existing identifier and syncs the project's counter.
        } else {
          const movedAllocation = await tx.allocateIssueNumber(
            newProjectId,
            targetTeamId ?? undefined
          )
          if (!movedAllocation) {
            throw new IssueMutationError(
              targetTeamId
                ? getError('projects/team-not-in-project')
                : getError('projects/project-not-found')
            )
          }
          const nextIdentifier = `${movedAllocation.key}-${movedAllocation.number}`
          if (nextIdentifier !== existing.identifier) {
            // Preserve the old identifier as an alias BEFORE updating the Issue
            // row so the PostgreSQL immutability trigger verifies alias safety.
            await tx.recordIdentifierAlias(
              tenant.id,
              existing.id,
              existing.identifier,
              timestamp
            )
            movedToIdentifier = nextIdentifier
            txUpdateParams.number = movedAllocation.number
            txUpdateParams.identifier = nextIdentifier
            txEvents.push({
              type: 'identifier-changed',
              fromValue: existing.identifier,
              toValue: nextIdentifier,
            })
          }
        }
      }
      const issue = await tx.updateIssue(existing.id, txUpdateParams)
      if (movedToIdentifier) {
        await tx.recordIdentifierAlias(
          tenant.id,
          existing.id,
          movedToIdentifier,
          timestamp
        )
      }
      if (
        newProjectId !== undefined &&
        newProjectId !== existing.projectId &&
        newProjectId !== null
      ) {
        await tx.syncProjectIssueNumber(tenant.id, newProjectId)
      }

      if (resolvedLabelIds !== undefined)
        await tx.setLabels(existing.tenantId, existing.id, resolvedLabelIds)

      for (const event of txEvents) {
        await tx.createEvent({
          id: generateId('issueEvent'),
          tenantId: tenant.id,
          issueId: existing.id,
          ...eventActor(actor),
          type: event.type,
          fromValue: event.fromValue,
          toValue: event.toValue,
          ...(event.metadata ? { metadata: event.metadata } : {}),
          createdAt: timestamp,
        })
      }

      const updatedFields = Object.keys(body).filter(
        (field) => field !== 'expectedRevision' && field !== 'dependencyOrder'
      )
      if (
        automaticAssigneeUserId !== null &&
        !updatedFields.includes('assigneeUserId')
      ) {
        updatedFields.push('assigneeUserId')
      }

      const eventProperty: Record<string, string> = {
        'status-changed': 'state',
        'priority-changed': 'priority',
        'work-kind-changed': 'workKind',
        assigned: 'assignee',
        unassigned: 'assignee',
        'project-changed': 'project',
        'issue.team_changed': 'team',
        'goal-changed': 'goal',
        'task-list-changed': 'taskList',
        'cycle-changed': 'cycle',
        'release-changed': 'release',
        'introduced-in-release-changed': 'introducedInRelease',
        labeled: 'labels',
        unlabeled: 'labels',
        'title-changed': 'title',
        'description-changed': 'description',
        'due-date-changed': 'dueDate',
      }
      const properties = new Set(changedProperties)
      for (const entry of txEvents) {
        const property = eventProperty[entry.type]
        if (property) properties.add(property)
      }
      for (const field of body.customFields ?? []) {
        const before = storedValues.find(
          (value) => value.fieldId === field.fieldId
        )
        if (
          JSON.stringify(before?.value ?? null) !== JSON.stringify(field.value)
        )
          properties.add(`cf:${field.fieldId}`)
      }
      if (properties.size)
        await automation.appendOutboxEvent(tx.transactionClient, {
          tenantId: tenant.id,
          type: 'work-item.property-changed',
          subjectType: 'work-item',
          subjectId: existing.id,
          payload: {
            organizationId,
            projectId: targetProjectId,
            changedProperties: [...properties],
          },
          causationDepth: context?.causationDepth ?? 0,
        })

      await automation.appendOutboxEvent(tx.transactionClient, {
        tenantId: tenant.id,
        type: 'work-item.updated',
        subjectType: 'work-item',
        subjectId: existing.id,
        payload: {
          organizationId,
          projectId: targetProjectId,
          updatedFields,
        },
        causationDepth: context?.causationDepth ?? 0,
      })

      if (statusChanged) {
        await automation.appendOutboxEvent(tx.transactionClient, {
          tenantId: tenant.id,
          type: 'work-item.state-changed',
          subjectType: 'work-item',
          subjectId: existing.id,
          payload: {
            organizationId,
            projectId: targetProjectId,
            fromStatus: existing.status,
            toStatus: body.status,
          },
          causationDepth: context?.causationDepth ?? 0,
        })
      }

      if (body.customFields !== undefined) {
        const customFields = await workStructure.setCustomFieldValuesForTenant(
          tenant.id,
          issue.id,
          body.customFields,
          body.actorUserId,
          tx.transactionClient
        )
        if (customFields.error) throw new IssueMutationError(customFields.error)
      }

      if (body.typeKey !== undefined)
        await workStructure.pruneCustomFieldValuesForWorkItemType(
          tenant.id,
          issue.id,
          effectiveType.id,
          tx.transactionClient
        )

      const assignedFollowUserId =
        body.assigneeUserId !== undefined
          ? body.assigneeUserId
          : automaticAssigneeUserId

      await collaboration.ensureFollows(tx.transactionClient, tenant.id, [
        ...(assignedFollowUserId !== null
          ? [
              {
                subjectType: 'work-item',
                subjectId: issue.id,
                userId: assignedFollowUserId,
              },
            ]
          : []),
        ...updatedMentionedUserIds.map((userId) => ({
          subjectType: 'work-item',
          subjectId: issue.id,
          userId,
        })),
      ])

      return issue
    })
  } catch (error) {
    if (transaction) throw error
    if (error instanceof RetryIssueMutation) {
      if (retry < 64)
        return update(
          organizationId,
          issueRef,
          body,
          context,
          undefined,
          retry + 1
        )
      return { data: null, error: getError('projects/issue-update-conflict') }
    }
    if (error instanceof IssueMutationError)
      return { data: null, error: error.projectsError }
    throw error
  }

  await collaboration.notifyMentionedUsers({
    tenantId: tenant.id,
    userIds: updatedMentionedUserIds,
    subjectType: 'work-item',
    subjectId: updatedRow.id,
    title: `You were mentioned in ${updatedRow.identifier}`,
  })

  if (!transaction) {
    const nextGoalId =
      body.goalId !== undefined
        ? (targetGoal?.id ?? null)
        : (existing.goalId ?? null)
    const goalChanged = (existing.goalId ?? null) !== nextGoalId
    if (statusChanged || goalChanged) {
      const affectedGoals: Array<string | null | undefined> = []
      if (goalChanged) affectedGoals.push(existing.goalId, nextGoalId)
      else if (statusChanged) affectedGoals.push(nextGoalId)
      await cascadeGoalsSafely(tenant.id, organizationId, affectedGoals)
    }
  }

  if (!transaction && statusChanged && isClosedCategory(targetStatus?.category))
    await settleHandoffs(tenant.id, [updatedRow.id])

  // Closing never ends a session (PROJ-107), so the answer names what runs on
  // and which Runs had nothing left to do.
  const closing =
    !transaction && statusChanged && isClosedCategory(targetStatus?.category)
      ? {
          ...(await runningSessionsSafely(tenant.id, updatedRow.id)),
          ...(await closeRunsSafely(organizationId, [updatedRow.id])),
        }
      : {}

  const enrichment = await repository.getBatchEnrichment([updatedRow.id])
  const details = enrichment.get(updatedRow.id)
  const structure = await workStructure.getIssueStructure(tenant.id, updatedRow)
  const linkSummary = (await summarizeLinks(tenant.id, [updatedRow.id])).get(
    updatedRow.id
  )

  return {
    data: {
      ...serializeIssue(updatedRow, {
        projectKey: targetProjectKey,
        labels: details?.labels,
        commentCount: details?.commentCount ?? 0,
        subIssueCount: details?.subIssueCount ?? 0,
        blocked: linkSummary?.blocked ?? false,
        relationCount: linkSummary?.relationCount ?? 0,
        dependencyCount: linkSummary?.dependencyCount ?? 0,
        ...structure,
      }),
      ...writing.fields,
      ...closing,
      ...(dependencyScheduleWarning
        ? { scheduleWarning: 'dependency-date-conflict' as const }
        : {}),
      ...(dependencyOrderWarning
        ? { dependencyWarning: dependencyOrderWarning }
        : {}),
    },
    error: null,
  }
}

function isClosedCategory(category: string | undefined): boolean {
  return category === 'completed' || category === 'canceled'
}

/** The write already committed, so a failed lookup only leaves the list out. */
async function runningSessionsSafely(
  tenantId: string,
  issueId: string
): Promise<Pick<SerializedIssue, 'runningSessions'>> {
  try {
    const rows = await repository.listRunningSessions(tenantId, issueId)
    if (!rows.length) return {}
    return {
      runningSessions: rows.map((row) => ({
        executionId: row.id,
        runId: row.runId,
        role: row.role,
        title: row.sessionTitle,
      })),
    }
  } catch (error) {
    getLogger('delivery-workflow').warn(
      { issueId, err: error },
      'issues.running_sessions_lookup_failed'
    )
    return {}
  }
}

/** Handoffs to cloud agents follow their Issues; call it after the commit. */
async function settleHandoffs(
  tenantId: string | undefined,
  issueIds: string[]
): Promise<void> {
  const { settleHandoffsSafely } = await import('../work-handoffs/index.js')
  await settleHandoffsSafely({ tenantId, issueIds })
}

/** Never fails the Issue change: the close logs what it could not do. */
async function closeRunsSafely(
  organizationId: string,
  issueIds: readonly string[]
): Promise<Pick<SerializedIssue, 'closedRuns'>> {
  try {
    const { closeRunsForIssuesSafely } =
      await import('../delivery/delivery.run-auto-close.js')
    const closedRuns = await closeRunsForIssuesSafely(organizationId, issueIds)
    return closedRuns.length ? { closedRuns } : {}
  } catch (error) {
    getLogger('delivery-workflow').warn(
      { issueIds, err: error },
      'issues.run_auto_close_failed'
    )
    return {}
  }
}

async function cascadeGoalsSafely(
  tenantId: string,
  organizationId: string,
  goalIds: Iterable<string | null | undefined>
): Promise<void> {
  const unique = new Set<string>()
  for (const id of goalIds) {
    if (id) unique.add(id)
  }
  if (unique.size === 0) return
  const { cascadeGoalStatusSafely } =
    await import('../delivery/delivery.status-cascade.js')
  for (const goalId of unique) {
    await cascadeGoalStatusSafely(tenantId, goalId, { organizationId })
  }
}

class BulkIssueAbort extends Error {
  constructor(readonly projectsError: ProjectsError) {
    super(projectsError.message)
  }
}

/** Locks all selected rows before writing, then reuses the single-Issue mutation path. */
export async function bulkUpdate(
  organizationId: string,
  input: BulkUpdateIssuesBody,
  context?: IssueMutationContext
): Promise<ServiceResult<{ object: 'list'; data: SerializedIssue[] }>> {
  const parsed = bulkUpdateIssuesBodySchema.safeParse(input)
  if (!parsed.success)
    return { data: null, error: getError('projects/bulk-issue-update-invalid') }
  const body = parsed.data
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }

  const statusSet = body.issueIds.filter((issueId) =>
    (body.operationsByIssue?.[issueId] ?? body.operations).some(
      (operation) => operation.type === 'set-status'
    )
  )
  const affectedGoalIds = new Set<string>()
  try {
    await repository.transaction(async (tx) => {
      // Every claim lock before the first row lock, the order a worker launch
      // takes them, and in id order so two bulk calls cannot cross.
      if (context?.sessionId && statusSet.length) {
        const targets = await tx.transactionClient.issue.findMany({
          where: {
            tenantId: resolved.tenant.id,
            OR: statusSet.map((ref) =>
              ref.startsWith('iss_')
                ? { id: ref }
                : { identifier: ref.toUpperCase() }
            ),
          },
          select: { id: true },
        })
        const claims = await import('../issue-claims/index.js')
        for (const id of targets.map((target) => target.id).sort())
          await claims.lockIssueClaim(
            tx.transactionClient,
            resolved.tenant.id,
            id
          )
      }
      const locked = new Map<string, IssueRow>()
      for (const issueId of [...body.issueIds].sort()) {
        const issue = await tx.retrieveIssueForUpdate(
          resolved.tenant.id,
          issueId
        )
        if (!issue || issue.deletedAt !== null)
          throw new BulkIssueAbort(getError('projects/issue-not-found'))
        if (
          context?.authorizeBulkIssue &&
          !(await context.authorizeBulkIssue(issue))
        )
          throw new BulkIssueAbort(getError('projects/issue-not-found'))
        locked.set(issueId, issue)
      }

      const conflicts = body.issueIds.flatMap((issueId) => {
        const expectedRevision = body.expectedRevisions?.[issueId]
        const currentRevision = locked.get(issueId)!.revision ?? 0
        return expectedRevision !== undefined &&
          expectedRevision !== currentRevision
          ? [{ issueId, expectedRevision, currentRevision }]
          : []
      })
      if (conflicts.length)
        throw new BulkIssueAbort(
          getError('projects/issue-revision-conflict', {
            details: { conflicts },
          })
        )

      const failures: Array<{
        issueId: string
        code: string
        message: string
      }> = []
      for (const issueId of body.issueIds) {
        const issue = locked.get(issueId)!
        const patch: UpdateIssueBody = {}
        const labelIds = new Set(
          issue.labels?.map(({ label }) => label.id) ?? []
        )
        let labelsChanged = false
        let archive = false
        for (const operation of body.operationsByIssue?.[issueId] ??
          body.operations) {
          switch (operation.type) {
            case 'set-status':
              patch.status = operation.value
              break
            case 'set-priority':
              patch.priority = operation.value
              break
            case 'set-assignee':
              patch.assigneeUserId = operation.userId
              break
            case 'set-project':
              patch.projectId = operation.projectId
              break
            case 'set-cycle':
              patch.cycleId = operation.cycleId
              break
            case 'set-goal':
              patch.goalId = operation.goalId
              break
            case 'set-estimate':
              patch.estimate = operation.estimate
              break
            case 'set-due-date':
              patch.dueDate = operation.dueDate
              break
            case 'set-parent':
              patch.parentIssueId = operation.parentIssueId
              break
            case 'add-label':
              labelIds.delete(operation.labelId)
              labelIds.add(operation.labelId)
              labelsChanged = true
              break
            case 'remove-label':
              labelIds.delete(operation.labelId)
              labelsChanged = true
              break
            case 'archive':
              archive = true
              break
          }
        }
        if (labelsChanged) patch.labelIds = [...labelIds]
        if (Object.keys(patch).length) {
          const result = await update(
            organizationId,
            issueId,
            {
              ...patch,
              expectedRevision: body.expectedRevisions?.[issueId],
            },
            context,
            tx
          )
          if (result.error)
            failures.push({
              issueId,
              code: result.error.code,
              message: result.error.message,
            })
          else {
            const beforeGoalId = issue.goalId ?? null
            const afterGoalId =
              patch.goalId === undefined ? beforeGoalId : patch.goalId
            if (beforeGoalId !== afterGoalId) {
              if (beforeGoalId) affectedGoalIds.add(beforeGoalId)
              if (afterGoalId) affectedGoalIds.add(afterGoalId)
            } else if (
              beforeGoalId &&
              ((patch.status !== undefined && patch.status !== issue.status) ||
                (patch.projectId !== undefined &&
                  patch.projectId !== issue.projectId))
            ) {
              affectedGoalIds.add(beforeGoalId)
            }
          }
        }
        if (
          archive &&
          !failures.some((failure) => failure.issueId === issueId)
        ) {
          const result = await setArchived(
            organizationId,
            issueId,
            true,
            context ?? {},
            tx
          )
          if (result.error)
            failures.push({
              issueId,
              code: result.error.code,
              message: result.error.message,
            })
        }
      }
      if (failures.length)
        throw new BulkIssueAbort({
          ...getError('projects/bulk-issue-update-invalid', {
            details: { failures },
          }),
          message: failures
            .map(({ issueId, message }) => `${issueId}: ${message}`)
            .join('; '),
        })
    })
  } catch (error) {
    if (error instanceof BulkIssueAbort)
      return { data: null, error: error.projectsError }
    throw error
  }

  await cascadeGoalsSafely(resolved.tenant.id, organizationId, affectedGoalIds)
  if (statusSet.length) await settleHandoffs(resolved.tenant.id, statusSet)

  const data: SerializedIssue[] = []
  for (const issueId of body.issueIds) {
    const result = await retrieve(organizationId, issueId)
    if (result.error) return { data: null, error: result.error }
    const moved = statusSet.includes(issueId)
    data.push(
      moved && isClosedCategory(result.data.state?.category)
        ? {
            ...result.data,
            ...(await runningSessionsSafely(resolved.tenant.id, issueId)),
            // After every row committed, so a shared Run sees them all closed.
            ...(await closeRunsSafely(organizationId, [result.data.id])),
          }
        : result.data
    )
  }
  return { data: { object: 'list', data }, error: null }
}

export async function transitionForDelivery(
  organizationId: string,
  issueRef: string,
  category: 'started' | 'completed',
  transaction: repository.TransactionRepo,
  actorUserId?: string | null,
  actor?: IssueActor,
  autoAssign?: IssueAutoAssignContext
): Promise<ServiceResult<SerializedIssue>> {
  const current = await transaction.transactionClient.issue.findFirst({
    where: { id: issueRef, tenant: { organizationId } },
    include: { project: { select: { key: true } } },
  })
  if (!current)
    return { data: null, error: getError('projects/issue-not-found') }
  if (current.creatorActorId === UNPLANNED_ACTOR_ID)
    return { data: serializeIssue(current as IssueRow), error: null }
  const sessionId =
    autoAssign?.sessionId ??
    (actor?.type === 'agent' ? (actor.id ?? undefined) : undefined)
  const mutationCtx: IssueMutationContext =
    autoAssign || actor?.type === 'agent'
      ? {
          skipDependencyOrder: true,
          ...(actor ? { actor } : {}),
          ...(sessionId ? { sessionId } : {}),
          ...(autoAssign?.runId ? { runId: autoAssign.runId } : {}),
          ...(autoAssign?.runCreatorUserId !== undefined
            ? { runCreatorUserId: autoAssign.runCreatorUserId }
            : {}),
          ...(autoAssign ? { autoAssign } : {}),
        }
      : { skipDependencyOrder: true }
  const states = current.teamId
    ? await workStructure.listWorkflowStates(organizationId, current.teamId)
    : await workStructure.listWorkflowStates(organizationId)
  if (states.error) return { data: null, error: states.error }
  const skipCategories =
    category === 'completed' ? ['completed', 'canceled'] : [category]
  if (
    states.data.some(
      (state) =>
        state.key === current.status && skipCategories.includes(state.category)
    )
  ) {
    if (
      autoAssign &&
      category === 'started' &&
      current.assigneeUserId === null
    ) {
      return updateWithoutOutbound(
        organizationId,
        issueRef,
        { actorUserId, ...(actor ? { actor } : {}) },
        mutationCtx,
        transaction,
        0,
        false
      )
    }
    return { data: serializeIssue(current as IssueRow), error: null }
  }
  let candidates = states.data.filter(
    (state) => state.category === category && !state.archivedAt
  )
  let fellBackToOrgStates = false
  if (current.teamId && candidates.length === 0) {
    const orgStates = await workStructure.listWorkflowStates(organizationId)
    if (orgStates.error) return { data: null, error: orgStates.error }
    if (
      orgStates.data.some(
        (state) =>
          state.key === current.status &&
          skipCategories.includes(state.category)
      )
    ) {
      if (
        autoAssign &&
        category === 'started' &&
        current.assigneeUserId === null
      ) {
        return updateWithoutOutbound(
          organizationId,
          issueRef,
          { actorUserId, ...(actor ? { actor } : {}) },
          mutationCtx,
          transaction,
          0,
          true
        )
      }
      return { data: serializeIssue(current as IssueRow), error: null }
    }
    candidates = orgStates.data.filter(
      (state) => state.category === category && !state.archivedAt
    )
    fellBackToOrgStates = true
  }
  const policy = current.projectId
    ? await transaction.transactionClient.projectDevelopmentPolicy.findFirst({
        where: { projectId: current.projectId },
      })
    : null
  const preferredId =
    category === 'started' ? policy?.startedStateId : policy?.completedStateId
  const preferred = candidates.find((state) => state.id === preferredId)
  if (preferredId && !preferred)
    getLogger('delivery-workflow').warn(
      { projectId: current.projectId, category, preferredId },
      'delivery.workflow_state_preference_missing'
    )
  const target =
    preferred ??
    [...candidates].sort(
      (a, b) => a.position - b.position || a.id.localeCompare(b.id)
    )[0]
  if (!target)
    return {
      data: null,
      error: getError('projects/delivery-workflow-state-missing', {
        description: `Configure an active ${category} workflow state for Delivery.`,
      }),
    }
  if (!preferred && candidates.length > 1)
    getLogger('delivery-workflow').warn(
      {
        projectId: current.projectId,
        category,
        selectedStateId: target.id,
        candidateStateIds: candidates.map((state) => state.id),
        resolution: 'lowest-position-fallback',
      },
      'delivery.workflow_state_ambiguous'
    )
  return updateWithoutOutbound(
    organizationId,
    issueRef,
    { status: target.key, actorUserId, ...(actor ? { actor } : {}) },
    mutationCtx,
    transaction,
    0,
    fellBackToOrgStates
  )
}

export type DeliveryAdvanceTarget = 'in-progress' | 'in-review' | 'done'

export type DeliveryAdvanceResult =
  | { moved: true; from: string; to: string }
  | { moved: false; reason: 'not-found' | 'not-forward' | 'no-state' | 'error' }

/**
 * Moves an Issue forward along To do -> In progress -> In review -> Done as
 * delegated work advances. Never moves an Issue backwards, never touches a
 * canceled or already-completed Issue, and records the actor in Issue history.
 */
export async function advanceForDelivery(
  organizationId: string,
  issueRef: string,
  target: DeliveryAdvanceTarget,
  transaction: repository.TransactionRepo,
  actor: IssueActor,
  autoAssign?: IssueAutoAssignContext
): Promise<DeliveryAdvanceResult> {
  const current = await transaction.transactionClient.issue.findFirst({
    where: { id: issueRef, tenant: { organizationId }, deletedAt: null },
    select: { id: true, status: true, teamId: true },
  })
  if (!current) return { moved: false, reason: 'not-found' }
  const states = current.teamId
    ? await workStructure.listWorkflowStates(organizationId, current.teamId)
    : await workStructure.listWorkflowStates(organizationId)
  if (states.error) return { moved: false, reason: 'error' }
  let known = states.data.find((state) => state.key === current.status)
  if (!known && current.teamId) {
    const orgStates = await workStructure.listWorkflowStates(organizationId)
    if (!orgStates.error)
      known = orgStates.data.find((state) => state.key === current.status)
  }
  if (!known) return { moved: false, reason: 'no-state' }
  if (known.category === 'canceled' || known.category === 'completed')
    return { moved: false, reason: 'not-forward' }
  const inReview = known.key === 'in-review'
  const started = known.category === 'started'
  if (target === 'in-progress' && (started || inReview))
    return { moved: false, reason: 'not-forward' }
  if (target === 'in-review' && inReview)
    return { moved: false, reason: 'not-forward' }
  let result: ServiceResult<SerializedIssue>
  if (target === 'in-review') {
    const candidates = states.data.filter(
      (state) =>
        state.key === 'in-review' &&
        state.category === 'started' &&
        !state.archivedAt
    )
    const review = candidates[0]
    if (!review) return { moved: false, reason: 'no-state' }
    const reviewCtx: IssueMutationContext =
      autoAssign || actor.type === 'agent'
        ? {
            skipDependencyOrder: true,
            actor,
            ...(actor.type === 'agent' && actor.id
              ? { sessionId: actor.id }
              : {}),
            ...(autoAssign ? { autoAssign } : {}),
          }
        : { skipDependencyOrder: true }
    result = await updateWithoutOutbound(
      organizationId,
      current.id,
      { status: review.key, actor },
      reviewCtx,
      transaction
    )
  } else {
    result = await transitionForDelivery(
      organizationId,
      current.id,
      target === 'done' ? 'completed' : 'started',
      transaction,
      null,
      actor,
      autoAssign
    )
  }
  if (result.error) return { moved: false, reason: 'error' }
  if (result.data.status === current.status)
    return { moved: false, reason: 'not-forward' }
  return { moved: true, from: current.status, to: result.data.status }
}

export type ClaimMove = {
  /** The Issue moved to a started state; undefined when it was already started or closed. */
  moved: boolean
  previousStatus: string | null
  previousStateId: string | null
  startedStatus: string | null
}

const CLAIM_STATE_KEYS = ['in-progress', 'claim-in-progress'] as const

/**
 * Moves a claimed Issue to its workflow's started state. A workflow without
 * any started state gets an `In progress` one first, so claims work in every
 * project. The move itself is the delivery advance, so history, ordering and
 * the "never move backwards" rule stay in one place.
 */
export async function moveForClaim(
  organizationId: string,
  issueRef: string,
  transaction: repository.TransactionRepo,
  actor: IssueActor
): Promise<ClaimMove> {
  const client = transaction.transactionClient
  const issue = await client.issue.findFirst({
    where: { id: issueRef, tenant: { organizationId }, deletedAt: null },
    select: {
      tenantId: true,
      status: true,
      workflowStateId: true,
      teamId: true,
      creatorActorId: true,
      assigneeUserId: true,
    },
  })
  const none: ClaimMove = {
    moved: false,
    previousStatus: null,
    previousStateId: null,
    startedStatus: null,
  }
  if (!issue || issue.creatorActorId === UNPLANNED_ACTOR_ID) return none
  const hasStarted = await client.workflowState.findFirst({
    where: {
      tenantId: issue.tenantId,
      category: 'started',
      archivedAt: null,
      OR: [{ teamId: issue.teamId }, { teamId: null }],
    },
    select: { id: true },
  })
  if (!hasStarted) {
    const taken = await client.workflowState.findMany({
      where: {
        tenantId: issue.tenantId,
        teamId: issue.teamId,
        key: { in: [...CLAIM_STATE_KEYS] },
      },
      select: { key: true },
    })
    const key = CLAIM_STATE_KEYS.find(
      (candidate) => !taken.some((state) => state.key === candidate)
    )
    if (!key) return none
    const last = await client.workflowState.findFirst({
      where: { tenantId: issue.tenantId, teamId: issue.teamId },
      orderBy: { position: 'desc' },
      select: { position: true },
    })
    const timestamp = BigInt(Math.floor(Date.now() / 1000))
    await client.workflowState.create({
      data: {
        id: generateId('workflowState'),
        tenantId: issue.tenantId,
        teamId: issue.teamId,
        key,
        name: 'In progress',
        category: 'started',
        color: '#2563eb',
        isDefault: false,
        position: (last?.position ?? 0) + 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
  }
  const sessionAutoAssign: IssueAutoAssignContext = {
    reason: 'session-started',
    sessionId: actor.type === 'agent' ? (actor.id ?? null) : null,
  }
  const advanced = await advanceForDelivery(
    organizationId,
    issueRef,
    'in-progress',
    transaction,
    actor,
    sessionAutoAssign
  )
  if (!advanced.moved) {
    if (issue.assigneeUserId === null) {
      await updateWithoutOutbound(
        organizationId,
        issueRef,
        { actor },
        {
          actor,
          sessionId: sessionAutoAssign.sessionId,
          autoAssign: sessionAutoAssign,
        },
        transaction
      )
    }
    return none
  }
  return {
    moved: true,
    previousStatus: issue.status,
    previousStateId: issue.workflowStateId,
    startedStatus: advanced.to,
  }
}

/**
 * Puts an Issue back where it was before a lapsed claim moved it. Only while
 * the Issue still sits in the state the claim set: a report, a person or
 * another claim that moved it since owns the status now.
 */
export async function restoreAfterLapsedClaim(
  organizationId: string,
  issueRef: string,
  expected: { startedStatus: string; previousStatus: string },
  transaction: repository.TransactionRepo,
  actor: IssueActor
): Promise<boolean> {
  const current = await transaction.transactionClient.issue.findFirst({
    where: { id: issueRef, tenant: { organizationId }, deletedAt: null },
    select: { status: true },
  })
  if (!current || current.status !== expected.startedStatus) return false
  const result = await updateWithoutOutbound(
    organizationId,
    issueRef,
    { status: expected.previousStatus, actor },
    { skipDependencyOrder: true },
    transaction
  )
  return result.error === null
}

/** Opens its own transaction; failures never block the caller's work. */
export async function advanceForDeliverySafely(
  organizationId: string,
  issueRefs: readonly string[],
  target: DeliveryAdvanceTarget,
  actor: IssueActor
): Promise<DeliveryAdvanceResult[]> {
  const results: DeliveryAdvanceResult[] = []
  for (const issueRef of new Set(issueRefs)) {
    try {
      results.push(
        await repository.transaction((tx) =>
          advanceForDelivery(organizationId, issueRef, target, tx, actor)
        )
      )
    } catch (error) {
      getLogger('delivery-workflow').warn(
        { issueRef, target, err: error },
        'delivery.issue_advance_failed'
      )
      results.push({ moved: false, reason: 'error' })
    }
  }
  // An Issue already Done is looked at again, which repairs a missed handoff.
  if (target === 'done' && issueRefs.length)
    await settleHandoffs(undefined, [...new Set(issueRefs)])
  return results
}

export async function listDueSoon(
  organizationId: string,
  fromSeconds: number,
  toSeconds: number
): Promise<
  ServiceResult<
    Array<{
      id: string
      projectId: string | null
      status: string
      dueDate: number | null
    }>
  >
> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const rows = await repository.listIssuesDueBetween(
    tenantResolution.tenant.id,
    toDbUnixSeconds(fromSeconds),
    toDbUnixSeconds(toSeconds)
  )
  return {
    data: rows.map((row) => ({
      id: row.id,
      projectId: row.projectId,
      status: row.status,
      dueDate: row.dueDate === null ? null : Number(row.dueDate),
    })),
    error: null,
  }
}

export async function remove(
  organizationId: string,
  issueRef: string,
  context?: IssueMutationContext
): Promise<ServiceResult<SerializedIssueTombstone>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const actor = mutationActor(context, null)
  const authorization =
    context?.organizationId && context.organizationId !== organizationId
      ? getError('projects/forbidden')
      : await authorizeIssueMutation({
          organizationId,
          actor,
          permissions: context?.permissions,
          action: 'delete',
        })
  if (authorization) return { data: null, error: authorization }
  const existing = issueRef.startsWith('iss_')
    ? await repository.retrieve(tenant.id, issueRef)
    : await repository.retrieveByIdentifier(tenant.id, issueRef.toUpperCase())
  if (!existing || existing.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }

  const removed = await repository.deleteIssueWithActivity(
    tenant.id,
    existing.id,
    toDbUnixSeconds(nowUnixSeconds()),
    process.env.DELETION_MODE === 'hard',
    eventActor(actor)
  )
  if (!removed)
    return { data: null, error: getError('projects/issue-not-found') }

  if (existing.goalId) {
    await cascadeGoalsSafely(tenant.id, organizationId, [existing.goalId])
  }

  return {
    data: { object: 'projects.issue', id: existing.id, deleted: true },
    error: null,
  }
}

export async function listEvents(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedIssueEvent[]>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const existing = issueRef.startsWith('iss_')
    ? await repository.retrieve(tenant.id, issueRef)
    : await repository.retrieveByIdentifier(tenant.id, issueRef.toUpperCase())
  if (!existing || existing.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }

  const rows = await repository.listEvents(tenant.id, existing.id)
  return { data: rows.map(serializeIssueEvent), error: null }
}

export async function listVisibleIssues(
  organizationId: string,
  projectIdOrKey: string,
  query: { limit?: number; starting_after?: string }
): Promise<ServiceResult<{ items: IssueRow[]; hasMore: boolean }>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenant = tenantResolution.tenant

  const projectResolution = await resolveProject(tenant, projectIdOrKey)
  if (projectResolution.error !== null)
    return { data: null, error: projectResolution.error }

  const limit = Math.min(Math.max(query.limit ?? 25, 1), 100)
  const rows = await repository.listVisibleIssues(
    tenant.id,
    projectResolution.project!.id,
    { limit, startingAfter: query.starting_after }
  )
  const hasMore = rows.length > limit
  return {
    data: { items: hasMore ? rows.slice(0, limit) : rows, hasMore },
    error: null,
  }
}

export async function retrieveVisibleIssue(
  organizationId: string,
  projectId: string,
  issueRef: string
): Promise<ServiceResult<IssueRow>> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }

  const row = await resolveIssue(tenantResolution.tenant.id, issueRef)
  if (
    !row ||
    row.deletedAt !== null ||
    row.projectId !== projectId ||
    !row.clientVisible
  )
    return { data: null, error: getError('projects/issue-not-found') }
  return { data: row, error: null }
}

export async function setIssueVisibility(
  organizationId: string,
  issueRef: string,
  clientVisible: boolean,
  context?: IssueMutationContext
): Promise<
  ServiceResult<{ object: string; id: string; clientVisible: boolean }>
> {
  const tenantResolution = await resolveTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }

  const actor = mutationActor(context, null)
  const authorization =
    context?.organizationId && context.organizationId !== organizationId
      ? getError('projects/forbidden')
      : await authorizeIssueMutation({
          organizationId,
          actor,
          permissions: context?.permissions,
          action: 'visibility',
        })
  if (authorization) return { data: null, error: authorization }
  const existing = await resolveIssue(tenantResolution.tenant.id, issueRef)
  if (!existing || existing.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }

  const updated = await repository.setIssueVisibility(
    tenantResolution.tenant.id,
    existing.id,
    clientVisible,
    toDbUnixSeconds(nowUnixSeconds()),
    eventActor(actor)
  )
  if (!updated)
    return { data: null, error: getError('projects/issue-not-found') }
  return {
    data: {
      object: 'projects.issue',
      id: updated.id,
      clientVisible: updated.clientVisible,
    },
    error: null,
  }
}

/** Explicit commands are the API/MCP/automation boundary for core properties. */
export const createIssue = create
export const getIssueByIdentifier = retrieve
export const listIssues = list
export function updateIssue(
  organizationId: string,
  issueRef: string,
  fields: Pick<UpdateIssueBody, 'title' | 'description'>,
  context: IssueMutationContext
) {
  return update(organizationId, issueRef, fields, context)
}
export function changeIssueStatus(
  organizationId: string,
  issueRef: string,
  status: string,
  context: IssueMutationContext
) {
  return update(organizationId, issueRef, { status }, context)
}
export function changeIssuePriority(
  organizationId: string,
  issueRef: string,
  priority: UpdateIssueBody['priority'],
  context: IssueMutationContext
) {
  return update(organizationId, issueRef, { priority }, context)
}
export function assignIssue(
  organizationId: string,
  issueRef: string,
  assigneeUserId: string | null,
  context: IssueMutationContext
) {
  return update(organizationId, issueRef, { assigneeUserId }, context)
}
export function moveIssueToProject(
  organizationId: string,
  issueRef: string,
  projectId: string | null,
  context: IssueMutationContext
) {
  return update(organizationId, issueRef, { projectId }, context)
}
export function setIssueDueDate(
  organizationId: string,
  issueRef: string,
  dueDate: number | null,
  context: IssueMutationContext
) {
  return update(organizationId, issueRef, { dueDate }, context)
}

/** Shared archive write for caller-authorized manual and opt-in retention flows.
 * The caller holds the Issue row lock and has already validated its eligibility. */
export async function applyIssueArchive(
  tx: repository.TransactionRepo,
  issue: Pick<IssueRow, 'id' | 'tenantId' | 'archivedAt' | 'deletedAt'>,
  archived: boolean,
  actor: IssueActor,
  now: number,
  reason?: 'team-retention'
): Promise<boolean> {
  if (issue.deletedAt !== null || (issue.archivedAt != null) === archived)
    return false
  const timestamp = toDbUnixSeconds(now)
  await tx.updateIssue(issue.id, {
    archivedAt: archived ? timestamp : null,
    updatedAt: timestamp,
  })
  await tx.createEvent({
    id: generateId('issueEvent'),
    tenantId: issue.tenantId,
    issueId: issue.id,
    ...eventActor(actor),
    type: archived ? 'archived' : 'restored',
    ...(reason ? { metadata: { reason } } : {}),
    createdAt: timestamp,
  })
  return true
}

async function setArchived(
  organizationId: string,
  issueRef: string,
  archived: boolean,
  context: IssueMutationContext,
  transaction?: repository.TransactionRepo
): Promise<ServiceResult<SerializedIssue>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const actor = mutationActor(context, null)
  const authorization =
    context.organizationId && context.organizationId !== organizationId
      ? getError('projects/forbidden')
      : await authorizeIssueMutation({
          organizationId,
          actor,
          permissions: context.permissions,
          action: 'edit',
        })
  if (authorization) return { data: null, error: authorization }
  const transact = transaction
    ? <T>(callback: (tx: repository.TransactionRepo) => Promise<T>) =>
        callback(transaction)
    : repository.transaction
  const error = await transact(async (tx) => {
    const issue = await tx.retrieveIssueForUpdate(resolved.tenant.id, issueRef)
    if (!issue || issue.deletedAt !== null)
      return getError('projects/issue-not-found')
    await applyIssueArchive(tx, issue, archived, actor, nowUnixSeconds())
    return null
  })
  if (error) return { data: null, error }
  return transaction
    ? {
        data: serializeIssue(
          (await transaction.retrieveIssueForUpdate(
            resolved.tenant.id,
            issueRef
          ))!
        ),
        error: null,
      }
    : retrieve(organizationId, issueRef)
}
export function archiveIssue(
  organizationId: string,
  issueRef: string,
  context: IssueMutationContext
) {
  return setArchived(organizationId, issueRef, true, context)
}
export function restoreIssue(
  organizationId: string,
  issueRef: string,
  context: IssueMutationContext
) {
  return setArchived(organizationId, issueRef, false, context)
}

export async function listIssueActivity(
  organizationId: string,
  issueRef: string,
  query: {
    limit?: number
    starting_after?: string
    kind?: ActivityFilter
    actor?: string
  } = {},
  names: NameAccess = NO_NAME_ACCESS
): Promise<ServiceResult<{ items: SerializedIssueEvent[]; hasMore: boolean }>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const issue = await resolveIssue(resolved.tenant.id, issueRef)
  if (!issue || issue.deletedAt !== null)
    return { data: null, error: getError('projects/issue-not-found') }
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 100)
  // Either filter asks for history: newest first, with comments and names.
  // Without them the list stays the oldest-first event log integrations read.
  const history = Boolean(query.kind ?? query.actor)
  const rows = history
    ? await repository.listHistory(resolved.tenant.id, issue.id, {
        kind: query.kind ?? 'all',
        actor: query.actor,
        limit,
        startingAfter: query.starting_after,
      })
    : await repository.listEvents(resolved.tenant.id, issue.id, {
        starting_after: query.starting_after,
        limit,
      })
  const items = rows.slice(0, limit).map((row) => {
    const event = serializeIssueEvent(row)
    // An agent's event keeps the person it worked for, so history can say who
    // launched it. The event log itself never presents them as the actor.
    return history && row.actorType === 'agent' && row.actorUserId
      ? {
          ...event,
          metadata: {
            ...event.metadata,
            launchedByUserId: row.actorUserId,
          },
        }
      : event
  })
  return {
    data: {
      items: history
        ? await withRecordNames(
            resolved.tenant.id,
            items,
            { from: 'fromValue', to: 'toValue' },
            names
          )
        : items,
      hasMore: rows.length > limit,
    },
    error: null,
  }
}

/** Internal import adapter: participates in the caller's transaction, including new Projects. */
export async function createIssueInTransaction(
  tx: repository.IssueTransactionClient,
  params: Omit<repository.CreateIssueParams, 'number' | 'identifier'>,
  actor: IssueActor
): Promise<IssueRow> {
  const state = await tx.workflowState.findFirst({
    where: {
      id: params.workflowStateId ?? '',
      tenantId: params.tenantId,
      archivedAt: null,
    },
  })
  if (!state || state.key !== params.status || !params.title.trim())
    throw new IssueMutationError(getError('projects/invalid-request'))
  if (
    params.projectId &&
    !(await tx.project.findFirst({
      where: { id: params.projectId, tenantId: params.tenantId },
    }))
  )
    throw new IssueMutationError(getError('projects/project-not-found'))
  if (params.goalId) {
    const liveGoal = await workStructure.lockLiveGoal(
      tx,
      params.tenantId,
      params.goalId,
      { projectId: params.projectId ?? null }
    )
    if (!liveGoal)
      throw new IssueMutationError(getError('projects/goal-not-found'))
  }
  const repo = repository.createIssueTransaction(tx)
  const allocation = params.projectId
    ? await repo.allocateIssueNumber(
        params.projectId,
        params.teamId ?? undefined
      )
    : await repo.allocateWorkspaceIssueNumber(
        params.tenantId,
        params.teamId ?? undefined
      )
  if (!allocation)
    throw new IssueMutationError(getError('projects/team-not-in-project'))
  const issue = await repo.createIssue({
    ...params,
    creatorUserId: actor.type === 'user' ? (actor.id ?? null) : null,
    creatorActorType: actor.type,
    creatorActorId: actor.id ?? null,
    ...issueLifecycle(state.category, params.createdAt),
    startedAt: state.category === 'started' ? params.createdAt : null,
    ...(allocation.teamId ? { teamId: allocation.teamId } : {}),
    number: allocation.number,
    identifier: `${allocation.key}-${allocation.number}`,
  })
  await repo.createEvent({
    id: generateId('issueEvent'),
    tenantId: params.tenantId,
    issueId: issue.id,
    ...eventActor(actor),
    type: 'created',
    toValue: issue.identifier,
    createdAt: params.createdAt,
  })
  return issue
}

export async function createSubIssues(
  organizationId: string,
  issueRef: string,
  input: { titles: string[] },
  context?: IssueMutationContext
): Promise<ServiceResult<SerializedIssue[]>> {
  const parsed = createSubIssuesBodySchema.safeParse(input)
  if (!parsed.success)
    return { data: null, error: getError('projects/invalid-request') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const parent = await resolveIssue(resolved.tenant.id, issueRef)
  if (!parent || parent.deletedAt != null || parent.archivedAt != null)
    return { data: null, error: getError('projects/issue-parent-not-found') }
  const actor = mutationActor(context, null)
  const authorization =
    context?.organizationId && context.organizationId !== organizationId
      ? getError('projects/forbidden')
      : await authorizeIssueMutation({
          organizationId,
          actor,
          permissions: context?.permissions,
          action: 'create',
        })
  if (authorization) return { data: null, error: authorization }
  const writingChecks = parsed.data.titles.map((title) =>
    validateRecordWriting('issue', { title })
  )
  const writingError = writingChecks.find((check) => check.error)?.error
  if (writingError) return { data: null, error: writingError }
  const childTypeResult = await resolveChildWorkItemType(
    organizationId,
    resolved.tenant.id,
    parent.typeKey
  )
  if (childTypeResult.error) return { data: null, error: childTypeResult.error }
  const childType = childTypeResult.type
  const parentError = await validateParentHierarchy(
    resolved.tenant.id,
    parent.id,
    childType.hierarchyLevel,
    parent.teamId
  )
  if (parentError) return { data: null, error: parentError }
  const state = await workStructure.resolveDefaultWorkflowState(
    resolved.tenant.id
  )
  if (!state)
    return { data: null, error: getError('projects/workflow-state-not-found') }
  const cycle = parent.cycleId
    ? await workStructure.resolveCycleById(resolved.tenant.id, parent.cycleId)
    : null
  const now = nowUnixSeconds()
  const activeCycleId =
    cycle &&
    !cycle.completedAt &&
    Number(cycle.startsAt) <= now &&
    Number(cycle.endsAt) >= now
      ? cycle.id
      : null
  const timestamp = toDbUnixSeconds(now)
  const createdIds: string[] = []
  try {
    await repository.transaction(async (tx) => {
      const scope = await repository.listIssueOrderScope(
        resolved.tenant.id,
        parent.projectId,
        parent.id,
        null,
        tx.transactionClient
      )
      let position = scope.at(-1)?.position ?? 0
      for (const title of parsed.data.titles) {
        position += 1024
        const created = await createIssueInTransaction(
          tx.transactionClient,
          {
            id: generateId('issue'),
            tenantId: resolved.tenant.id,
            projectId: parent.projectId,
            teamId: parent.teamId,
            title,
            description: null,
            status: state.key,
            workflowStateId: state.id,
            typeKey: childType.key,
            workItemTypeId: childType.id,
            cycleId: activeCycleId,
            priority: parent.priority,
            parentIssueId: parent.id,
            position,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
          actor
        )
        createdIds.push(created.id)
      }
    })
  } catch (error) {
    if (error instanceof IssueMutationError)
      return { data: null, error: error.projectsError }
    throw error
  }
  const items: SerializedIssue[] = []
  for (const [index, id] of createdIds.entries()) {
    const result = await retrieve(organizationId, id)
    if (result.error) return { data: null, error: result.error }
    items.push({ ...result.data, ...writingChecks[index]?.fields })
  }
  return { data: items, error: null }
}

class ReorderAbort extends Error {
  constructor(readonly projectsError: ProjectsError) {
    super(projectsError.message)
  }
}

function sameIssueOrderScope(
  issue: Pick<IssueRow, 'projectId' | 'parentIssueId'>,
  target: Pick<IssueRow, 'projectId' | 'parentIssueId'>
) {
  return (
    issue.projectId === target.projectId &&
    (issue.parentIssueId ?? null) === (target.parentIssueId ?? null)
  )
}

export async function reorder(
  organizationId: string,
  issueRef: string,
  body: ReorderIssueBody,
  context?: IssueMutationContext
): Promise<ServiceResult<{ issue: SerializedIssue; renumbered: boolean }>> {
  const parsed = reorderIssueBodySchema.safeParse(body)
  if (!parsed.success)
    return { data: null, error: getError('projects/issue-reorder-invalid') }
  const resolved = await resolveTenant(organizationId)
  if (resolved.error) return { data: null, error: resolved.error }
  const tenant = resolved.tenant
  const existing = await resolveIssue(tenant.id, issueRef)
  if (!existing || existing.deletedAt !== null || existing.archivedAt != null)
    return { data: null, error: getError('projects/issue-not-found') }

  const actor = mutationActor(context, null)
  const authorization =
    context?.organizationId && context.organizationId !== organizationId
      ? getError('projects/forbidden')
      : await authorizeIssueMutation({
          organizationId,
          actor,
          permissions: context?.permissions,
          action: 'edit',
        })
  if (authorization) return { data: null, error: authorization }

  const before = parsed.data.beforeIssueRef
    ? await resolveIssue(tenant.id, parsed.data.beforeIssueRef)
    : null
  const after = parsed.data.afterIssueRef
    ? await resolveIssue(tenant.id, parsed.data.afterIssueRef)
    : null
  if (
    (parsed.data.beforeIssueRef && !before) ||
    (parsed.data.afterIssueRef && !after)
  )
    return { data: null, error: getError('projects/issue-reorder-invalid') }
  for (const neighbour of [before, after]) {
    if (
      neighbour &&
      (neighbour.id === existing.id ||
        neighbour.deletedAt !== null ||
        neighbour.archivedAt != null ||
        !sameIssueOrderScope(neighbour, existing))
    )
      return { data: null, error: getError('projects/issue-reorder-invalid') }
  }
  if (before && after && before.id === after.id)
    return { data: null, error: getError('projects/issue-reorder-invalid') }

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  let renumbered = false
  try {
    await repository.transaction(async (tx) => {
      const lockedTarget = await tx.retrieveIssueForUpdate(
        tenant.id,
        existing.id
      )
      if (
        !lockedTarget ||
        lockedTarget.deletedAt !== null ||
        lockedTarget.archivedAt != null
      )
        throw new ReorderAbort(getError('projects/issue-not-found'))

      const initialScope = await repository.listIssueOrderScope(
        tenant.id,
        lockedTarget.projectId,
        lockedTarget.parentIssueId,
        lockedTarget.id,
        tx.transactionClient
      )
      for (const sibling of [...initialScope].sort((a, b) =>
        a.id.localeCompare(b.id)
      ))
        await tx.retrieveIssueForUpdate(tenant.id, sibling.id)
      const scope = await repository.listIssueOrderScope(
        tenant.id,
        lockedTarget.projectId,
        lockedTarget.parentIssueId,
        lockedTarget.id,
        tx.transactionClient
      )

      let index: number
      if (before && after) {
        const afterIndex = scope.findIndex((row) => row.id === after.id)
        const beforeIndex = scope.findIndex((row) => row.id === before.id)
        if (afterIndex < 0 || beforeIndex !== afterIndex + 1)
          throw new ReorderAbort(getError('projects/issue-reorder-invalid'))
        index = beforeIndex
      } else if (after) {
        const afterIndex = scope.findIndex((row) => row.id === after.id)
        if (afterIndex < 0)
          throw new ReorderAbort(getError('projects/issue-reorder-invalid'))
        index = afterIndex + 1
      } else if (before) {
        const beforeIndex = scope.findIndex((row) => row.id === before.id)
        if (beforeIndex < 0)
          throw new ReorderAbort(getError('projects/issue-reorder-invalid'))
        index = beforeIndex
      } else {
        throw new ReorderAbort(getError('projects/issue-reorder-invalid'))
      }

      const previous = scope[index - 1]
      const next = scope[index]
      let position: number
      if (!previous && !next) {
        position = 1024
      } else if (!previous) {
        position = (next?.position ?? 0) - 1024
      } else if (!next) {
        position = previous.position + 1024
      } else if (next.position - previous.position > 1) {
        position =
          previous.position +
          Math.floor((next.position - previous.position) / 2)
      } else {
        renumbered = true
        const ordered = [...scope]
        ordered.splice(index, 0, {
          id: lockedTarget.id,
          identifier: lockedTarget.identifier,
          position: lockedTarget.position,
        })
        position = (index + 1) * 1024
        for (let order = 0; order < ordered.length; order += 1) {
          const row = ordered[order]!
          if (row.id === lockedTarget.id) continue
          const nextPosition = (order + 1) * 1024
          if (row.position !== nextPosition)
            await tx.updateIssue(row.id, {
              position: nextPosition,
              updatedAt: timestamp,
            })
        }
      }

      await tx.updateIssue(lockedTarget.id, {
        position,
        updatedAt: timestamp,
      })
      await tx.createEvent({
        id: generateId('issueEvent'),
        tenantId: tenant.id,
        issueId: lockedTarget.id,
        ...eventActor(actor),
        type: 'properties-changed',
        fromValue: null,
        toValue: 'position',
        metadata: {
          position,
          beforeIssueId: before?.id ?? null,
          afterIssueId: after?.id ?? null,
          renumbered,
        },
        createdAt: timestamp,
      })
    })
  } catch (error) {
    if (error instanceof ReorderAbort)
      return { data: null, error: error.projectsError }
    throw error
  }

  const result = await retrieve(organizationId, existing.id)
  if (result.error) return { data: null, error: result.error }
  if (!result.data)
    return { data: null, error: getError('projects/issue-not-found') }
  return {
    data: { issue: result.data, renumbered },
    error: null,
  }
}

/** Existing cycle/task-list adapters reuse validation, row locking and transactional history. */
export async function assignIssueStructure(
  tenantId: string,
  issueIds: string[],
  fields: Pick<UpdateIssueBody, 'cycleId' | 'taskListId' | 'goalId'>,
  actorUserId: string | null,
  expected: { projectId?: string | null; cycleId?: string }
): Promise<{ error: ProjectsError | null }> {
  const organizationId = await tenants.resolveOrganizationId(tenantId)
  if (!organizationId) return { error: getError('projects/tenant-not-found') }
  const actor = mutationActor(undefined, actorUserId)
  const authorization = await authorizeIssueMutation({
    organizationId,
    actor,
    action: 'edit',
  })
  if (authorization) return { error: authorization }
  const affectedGoalIds = new Set<string>()
  try {
    await repository.transaction(async (tx) => {
      // Lock the target Goal before locking any Issue so lock order matches
      // deleteGoal (Goal -> Issues by ascending ID) and prevents deadlocks.
      const lockedGoal = fields.goalId
        ? await workStructure.lockLiveGoal(
            tx.transactionClient,
            tenantId,
            fields.goalId,
            { projectId: expected.projectId }
          )
        : null
      if (fields.goalId && !lockedGoal)
        throw new IssueMutationError(getError('projects/goal-not-found'))
      // Stable lock order prevents deadlocks between overlapping batches.
      for (const id of [...new Set(issueIds)].sort()) {
        const issue = await tx.retrieveIssueForUpdate(tenantId, id)
        if (
          !issue ||
          issue.deletedAt !== null ||
          (expected.cycleId && issue.cycleId !== expected.cycleId)
        )
          throw new IssueMutationError(getError('projects/issue-not-found'))
        if (expected.projectId && issue.projectId !== expected.projectId)
          throw new IssueMutationError(getError('projects/invalid-request'))
        const params: repository.UpdateIssueParams = {
          updatedAt: toDbUnixSeconds(nowUnixSeconds()),
        }
        const events: Array<{
          type: string
          fromValue: string | null
          toValue: string | null
        }> = []
        for (const field of ['cycleId', 'taskListId', 'goalId'] as const) {
          const value = fields[field]
          if (value === undefined || value === (issue[field] ?? null)) continue
          if (value) {
            if (field === 'cycleId') {
              const cycle = await tx.transactionClient.cycle.findFirst({
                where: { tenantId, id: value, deletedAt: null },
              })
              if (
                !cycle ||
                (cycle.teamId && cycle.teamId !== issue.teamId) ||
                (!cycle.teamId &&
                  issue.teamId &&
                  (
                    await tx.transactionClient.teamCycleSettings.findUnique({
                      where: {
                        tenantId_teamId: { tenantId, teamId: issue.teamId },
                      },
                      select: { enabled: true },
                    })
                  )?.enabled) ||
                (cycle.projectId && cycle.projectId !== issue.projectId)
              )
                throw new IssueMutationError(
                  getError('projects/cycle-not-found')
                )
            } else if (field === 'taskListId') {
              if (
                !(await tx.transactionClient.taskList.findFirst({
                  where: {
                    tenantId,
                    id: value,
                    projectId: issue.projectId ?? '',
                    deletedAt: null,
                  },
                }))
              )
                throw new IssueMutationError(
                  getError('projects/task-list-not-found')
                )
            } else if (!lockedGoal || lockedGoal.projectId !== issue.projectId)
              throw new IssueMutationError(getError('projects/goal-not-found'))
          }
          if (field === 'goalId') {
            if (issue.goalId) affectedGoalIds.add(issue.goalId)
            if (value) affectedGoalIds.add(value)
          }
          params[field] = value
          events.push({
            type:
              field === 'cycleId'
                ? 'cycle-changed'
                : field === 'taskListId'
                  ? 'task-list-changed'
                  : 'goal-changed',
            fromValue: issue[field] ?? null,
            toValue: value,
          })
        }
        if (events.length) {
          await tx.updateIssue(id, params)
          for (const event of events)
            await tx.createEvent({
              id: generateId('issueEvent'),
              tenantId,
              issueId: id,
              ...eventActor(actor),
              ...event,
              createdAt: params.updatedAt,
            })
          await automation.appendOutboxEvent(tx.transactionClient, {
            tenantId,
            type: 'work-item.property-changed',
            subjectType: 'work-item',
            subjectId: id,
            payload: {
              organizationId,
              projectId: issue.projectId,
              changedProperties: events.map(({ type }) =>
                type === 'cycle-changed'
                  ? 'cycle'
                  : type === 'task-list-changed'
                    ? 'taskList'
                    : 'goal'
              ),
            },
            causationDepth: 0,
          })
          await automation.appendOutboxEvent(tx.transactionClient, {
            tenantId,
            type: 'work-item.updated',
            subjectType: 'work-item',
            subjectId: id,
            payload: {
              organizationId,
              projectId: issue.projectId,
              updatedFields: Object.keys(fields),
            },
            causationDepth: 0,
          })
        }
      }
    })

    await cascadeGoalsSafely(tenantId, organizationId, affectedGoalIds)
    return { error: null }
  } catch (error) {
    if (error instanceof IssueMutationError)
      return { error: error.projectsError }
    throw error
  }
}

export async function backfillIssueTypeReferences(
  tx: Prisma.TransactionClient,
  tenantId: string
) {
  return repository.backfillIssueTypeReferences(tx, tenantId)
}

/** Other domains may append Issue history only through this transactional adapter. */
export function recordIssueActivity(
  tx: Prisma.TransactionClient,
  event: repository.CreateEventParams
) {
  return repository.createIssueTransaction(tx).createEvent(event)
}

/** Detach every Issue from a Release being deleted, inside the caller's transaction. */
export function clearIssueRelease(
  ...args: Parameters<typeof repository.clearIssueRelease>
) {
  return repository.clearIssueRelease(...args)
}

export function restoreImportedHistory(
  ...args: Parameters<typeof repository.restoreImportedHistory>
) {
  return repository.restoreImportedHistory(...args)
}

export function reassignWorkflowState(
  ...args: Parameters<typeof repository.reassignWorkflowState>
) {
  return repository.reassignWorkflowState(...args)
}

export function applyWorkflowStateMove(
  ...args: Parameters<typeof repository.applyWorkflowStateMove>
) {
  return repository.applyWorkflowStateMove(...args)
}

export function removeLabelsForGroupKeepLatest(
  ...args: Parameters<typeof repository.removeLabelsForGroupKeepLatest>
) {
  return repository.removeLabelsForGroupKeepLatest(...args)
}

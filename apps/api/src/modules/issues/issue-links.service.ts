import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'
import { retrieveProjectRecord } from '../projects/projects.lookup.js'
import * as tenants from '../tenants/index.js'
import * as workStructure from '../work-structure/index.js'
import { dependencyDateBound } from './issue-dependency-dates.js'
import {
  dependencyReleased,
  type SatisfactionEvidence,
} from './issue-dependency-satisfaction.js'
import { issueLifecycle } from './issue-lifecycle.js'
import * as issuesRepository from './issues.repository.js'
import * as repository from './issue-links.repository.js'
import type { DependencyWithPredecessor } from './issue-links.repository.js'
import type { IssueActor } from './issue-authorization.js'
import type {
  CreateIssueDependencyBody,
  CreateIssueRelationBody,
  MarkDuplicateBody,
  UpdateIssueDependencyBody,
} from './issue-links.schemas.js'
import {
  serializeIssueDependency,
  serializeIssueRelation,
  type IssueDependencyView,
  type ScheduleConstraint,
  type ScheduleSuggestion,
  type SerializedIssueDependency,
  type SerializedIssueRelation,
} from './issue-links.serializers.js'
import type { IssueRow } from './issues.serializers.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type SerializedIssueRelationTombstone = {
  object: 'issue-relation'
  id: string
  deleted: true
}

export type SerializedIssueDependencyTombstone = {
  object: 'issue-dependency'
  id: string
  deleted: true
}

export type LinkSummary = {
  blocked: boolean
  relationCount: number
  dependencyCount: number
}

const DEPENDENCY_TRAVERSAL_LIMIT = 1000
const TERMINAL_STATUSES = new Set(['done', 'canceled'])

function linkActor(actor: IssueActor | undefined, actorUserId?: string | null) {
  const resolved =
    actor ??
    (actorUserId
      ? { type: 'user' as const, id: actorUserId }
      : { type: 'system' as const })
  return {
    actorType: resolved.type,
    actorId: resolved.id ?? null,
    actorUserId: resolved.type === 'user' ? (resolved.id ?? null) : null,
  }
}

async function resolveLinkIssue(
  tenantId: string,
  id: string,
  anchor: IssueRow
): Promise<IssueRow | null> {
  return id === anchor.id ? anchor : issuesRepository.retrieve(tenantId, id)
}

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

async function resolveAnchorIssue(
  tenantId: string,
  issueRef: string
): Promise<IssueRow | null> {
  const row = issueRef.startsWith('iss_')
    ? await issuesRepository.retrieve(tenantId, issueRef)
    : await issuesRepository.retrieveByIdentifier(
        tenantId,
        issueRef.toUpperCase()
      )
  if (!row || row.deletedAt !== null) return null
  return row
}

/**
 * Lists every dependency touching any of the given issues.
 *
 * Template capture snapshots a whole project's dependency graph in one
 * query instead of walking each issue, so cloning preserves the graph shape.
 */
export async function listDependenciesForIssueIds(
  tenantId: string,
  issueIds: string[]
) {
  return repository.listDependenciesForIssues(tenantId, issueIds)
}

export async function listRelations(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedIssueRelation[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const anchor = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!anchor)
    return { data: null, error: getError('projects/issue-not-found') }
  const rows = await repository.listRelations(resolved.tenant.id, anchor.id)
  return { data: rows.map(serializeIssueRelation), error: null }
}

export async function createRelation(
  organizationId: string,
  issueRef: string,
  body: CreateIssueRelationBody,
  actor?: IssueActor
): Promise<ServiceResult<SerializedIssueRelation>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const source = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!source)
    return { data: null, error: getError('projects/issue-not-found') }
  const target = await resolveAnchorIssue(
    resolved.tenant.id,
    body.targetIssueId
  )
  if (!target)
    return { data: null, error: getError('projects/issue-not-found') }
  if (target.id === source.id)
    return { data: null, error: getError('projects/issue-self-link') }

  const duplicate = await repository.findUnorderedRelation(
    resolved.tenant.id,
    source.id,
    target.id,
    body.type
  )
  if (duplicate)
    return { data: null, error: getError('projects/issue-relation-exists') }

  const [sourceIssueId, targetIssueId] =
    source.id < target.id ? [source.id, target.id] : [target.id, source.id]
  const eventTarget = targetIssueId === source.id ? source : target
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await issuesRepository.transaction(async (tx) => {
    const created = await repository.createRelation(
      {
        id: generateId('issueRelation'),
        tenantId: resolved.tenant.id,
        sourceIssueId,
        targetIssueId,
        type: body.type,
        directed: false,
        createdBy: body.actorUserId ?? null,
        createdAt: timestamp,
      },
      tx.transactionClient
    )
    await tx.createEvent({
      id: generateId('issueEvent'),
      tenantId: resolved.tenant.id,
      issueId: sourceIssueId,
      ...linkActor(actor, body.actorUserId),
      type: 'relation-added',
      fromValue: null,
      toValue: eventTarget.identifier,
      metadata: {
        linkId: created.id,
        type: body.type,
        targetIssueId,
      },
      createdAt: timestamp,
    })
    return created
  })
  return { data: serializeIssueRelation(row), error: null }
}

export type SerializedMarkDuplicate = {
  relation: SerializedIssueRelation
  duplicate: {
    id: string
    identifier: string
    status: string
    revision: number
  }
  canonical: { id: string; identifier: string }
  statusChanged: boolean
  canceledStateKey: string | null
}

class MarkDuplicateAbort extends Error {
  constructor(readonly projectsError: ProjectsError) {
    super(projectsError.message)
  }
}

/**
 * Marks a duplicate without deleting it.
 *
 * The relation is directed (source = duplicate, target = canonical). Legacy
 * `duplicates` rows stay undirected and are never rewritten by this action.
 */
export async function markDuplicate(
  organizationId: string,
  issueRef: string,
  body: MarkDuplicateBody,
  actor?: IssueActor
): Promise<ServiceResult<SerializedMarkDuplicate>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const tenantId = resolved.tenant.id
  const duplicate = await resolveAnchorIssue(tenantId, issueRef)
  if (!duplicate || duplicate.archivedAt != null)
    return { data: null, error: getError('projects/issue-not-found') }
  const canonical = await resolveAnchorIssue(tenantId, body.canonicalIssueRef)
  if (!canonical || canonical.archivedAt != null)
    return { data: null, error: getError('projects/issue-not-found') }
  if (duplicate.id === canonical.id)
    return { data: null, error: getError('projects/issue-self-link') }

  const existing = await repository.findUnorderedRelation(
    tenantId,
    duplicate.id,
    canonical.id,
    'duplicates'
  )
  if (existing)
    return { data: null, error: getError('projects/issue-relation-exists') }
  if (
    await repository.findDirectedRelationFrom(
      tenantId,
      canonical.id,
      'duplicates'
    )
  )
    return { data: null, error: getError('projects/issue-duplicate-invalid') }

  const states = await workStructure.listWorkflowStates(organizationId)
  if (states.error) return { data: null, error: states.error }
  const canceledState =
    states.data
      .filter(
        (state) => state.category === 'canceled' && state.archivedAt === null
      )
      .sort(
        (a, b) => a.position - b.position || a.key.localeCompare(b.key)
      )[0] ?? null

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  try {
    const result = await issuesRepository.transaction(async (tx) => {
      // Lock both rows in id order so opposite concurrent marks can't deadlock.
      const lockedRows = new Map<string, IssueRow | null>()
      for (const id of [duplicate.id, canonical.id].sort())
        lockedRows.set(id, await tx.retrieveIssueForUpdate(tenantId, id))
      const lockedDuplicate = lockedRows.get(duplicate.id) ?? null
      const lockedCanonical = lockedRows.get(canonical.id) ?? null
      if (
        !lockedDuplicate ||
        lockedDuplicate.deletedAt !== null ||
        lockedDuplicate.archivedAt != null
      )
        throw new MarkDuplicateAbort(getError('projects/issue-not-found'))
      if (
        body.expectedRevision !== undefined &&
        (lockedDuplicate.revision ?? 0) !== body.expectedRevision
      )
        throw new MarkDuplicateAbort(
          getError('projects/issue-revision-conflict', {
            param: 'expectedRevision',
            details: {
              expectedRevision: body.expectedRevision,
              currentRevision: lockedDuplicate.revision ?? 0,
            },
          })
        )
      if (
        !lockedCanonical ||
        lockedCanonical.deletedAt !== null ||
        lockedCanonical.archivedAt != null
      )
        throw new MarkDuplicateAbort(getError('projects/issue-not-found'))

      const currentRelation = await repository.findUnorderedRelation(
        tenantId,
        lockedDuplicate.id,
        lockedCanonical.id,
        'duplicates',
        tx.transactionClient
      )
      if (currentRelation)
        throw new MarkDuplicateAbort(getError('projects/issue-relation-exists'))
      const canonicalDuplicate = await repository.findDirectedRelationFrom(
        tenantId,
        lockedCanonical.id,
        'duplicates',
        tx.transactionClient
      )
      if (canonicalDuplicate)
        throw new MarkDuplicateAbort(
          getError('projects/issue-duplicate-invalid')
        )
      // A duplicate points at exactly one canonical issue.
      if (
        await repository.findDirectedRelationFrom(
          tenantId,
          lockedDuplicate.id,
          'duplicates',
          tx.transactionClient
        )
      )
        throw new MarkDuplicateAbort(
          getError('projects/issue-duplicate-invalid')
        )

      const relation = await repository.createRelation(
        {
          id: generateId('issueRelation'),
          tenantId,
          sourceIssueId: lockedDuplicate.id,
          targetIssueId: lockedCanonical.id,
          type: 'duplicates',
          directed: true,
          createdBy:
            body.actorUserId ??
            (actor?.type === 'user' ? (actor.id ?? null) : null),
          createdAt: timestamp,
        },
        tx.transactionClient
      )

      const statusChanged =
        canceledState !== null && lockedDuplicate.status !== canceledState.key
      let updated = lockedDuplicate
      if (statusChanged && canceledState) {
        const currentState = await workStructure.resolveWorkflowStateByKey(
          tenantId,
          lockedDuplicate.status,
          lockedDuplicate.teamId
        )
        const lifecycle = issueLifecycle(canceledState.category, timestamp, {
          category: currentState?.category,
          completedAt: lockedDuplicate.completedAt,
          canceledAt: lockedDuplicate.canceledAt,
        })
        updated = await tx.updateIssue(lockedDuplicate.id, {
          status: canceledState.key,
          workflowStateId: canceledState.id,
          completedAt: lifecycle.completedAt,
          canceledAt: lifecycle.canceledAt,
          updatedAt: timestamp,
        })
        await tx.createEvent({
          id: generateId('issueEvent'),
          tenantId,
          issueId: lockedDuplicate.id,
          ...linkActor(actor),
          type: 'status-changed',
          fromValue: lockedDuplicate.status,
          toValue: canceledState.key,
          createdAt: timestamp,
        })
        await automation.appendOutboxEvent(tx.transactionClient, {
          tenantId,
          type: 'work-item.state-changed',
          subjectType: 'work-item',
          subjectId: lockedDuplicate.id,
          payload: {
            organizationId,
            projectId: lockedDuplicate.projectId,
            fromStatus: lockedDuplicate.status,
            toStatus: canceledState.key,
          },
          causationDepth: 0,
        })
      }

      const metadata = {
        relationId: relation.id,
        duplicateIssueId: lockedDuplicate.id,
        canonicalIssueId: lockedCanonical.id,
        statusChanged,
        previousStatus: lockedDuplicate.status,
        status: updated.status,
        canceledStateKey: canceledState?.key ?? null,
      }
      await tx.createEvent({
        id: generateId('issueEvent'),
        tenantId,
        issueId: lockedDuplicate.id,
        ...linkActor(actor),
        type: 'duplicate-marked',
        fromValue: null,
        toValue: lockedCanonical.identifier,
        metadata,
        createdAt: timestamp,
      })
      await tx.createEvent({
        id: generateId('issueEvent'),
        tenantId,
        issueId: lockedCanonical.id,
        ...linkActor(actor),
        type: 'duplicate-marked',
        fromValue: null,
        toValue: lockedDuplicate.identifier,
        metadata,
        createdAt: timestamp,
      })

      return {
        relation,
        updated,
        statusChanged,
        canceledStateKey: canceledState?.key ?? null,
      }
    })

    // Marking a duplicate cancels it, so its Runs may have nothing left to do.
    if (result.statusChanged) {
      const { closeRunsForIssuesSafely } =
        await import('../delivery/delivery.run-auto-close.js')
      await closeRunsForIssuesSafely(organizationId, [result.updated.id])
    }

    return {
      data: {
        relation: serializeIssueRelation(result.relation),
        duplicate: {
          id: result.updated.id,
          identifier: result.updated.identifier,
          status: result.updated.status,
          revision: result.updated.revision ?? 0,
        },
        canonical: {
          id: canonical.id,
          identifier: canonical.identifier,
        },
        statusChanged: result.statusChanged,
        canceledStateKey: result.canceledStateKey,
      },
      error: null,
    }
  } catch (error) {
    if (error instanceof MarkDuplicateAbort)
      return { data: null, error: error.projectsError }
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    )
      return { data: null, error: getError('projects/issue-relation-exists') }
    throw error
  }
}

export async function removeRelation(
  organizationId: string,
  issueRef: string,
  id: string,
  actor?: IssueActor
): Promise<ServiceResult<SerializedIssueRelationTombstone>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const anchor = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!anchor)
    return { data: null, error: getError('projects/issue-not-found') }
  const link = await repository.findRelation(resolved.tenant.id, id)
  if (
    !link ||
    (link.sourceIssueId !== anchor.id && link.targetIssueId !== anchor.id)
  )
    return { data: null, error: getError('projects/issue-relation-not-found') }
  const target = await resolveLinkIssue(
    resolved.tenant.id,
    link.targetIssueId,
    anchor
  )
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  await issuesRepository.transaction(async (tx) => {
    await repository.deleteRelation(link.id, tx.transactionClient)
    await tx.createEvent({
      id: generateId('issueEvent'),
      tenantId: resolved.tenant.id,
      issueId: link.sourceIssueId,
      ...linkActor(actor),
      type: 'relation-removed',
      // The other issue may be soft-deleted; never block link removal on it.
      fromValue: target?.identifier ?? link.targetIssueId,
      toValue: null,
      metadata: {
        linkId: link.id,
        type: link.type,
        targetIssueId: link.targetIssueId,
      },
      createdAt: timestamp,
    })
  })
  return {
    data: { object: 'issue-relation', id: link.id, deleted: true as const },
    error: null,
  }
}

export async function listDependencies(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<IssueDependencyView>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const anchor = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!anchor)
    return { data: null, error: getError('projects/issue-not-found') }
  const [predecessors, successors] = await Promise.all([
    repository.listPredecessorLinks(resolved.tenant.id, anchor.id),
    repository.listSuccessorLinks(resolved.tenant.id, anchor.id),
  ])
  return {
    data: {
      predecessors: predecessors.map(serializeIssueDependency),
      successors: successors.map(serializeIssueDependency),
    },
    error: null,
  }
}

async function wouldCreateCycle(
  tenantId: string,
  predecessorIssueId: string,
  successorIssueId: string
): Promise<boolean> {
  if (predecessorIssueId === successorIssueId) return true
  const visited = new Set<string>([successorIssueId])
  let frontier: string[] = [successorIssueId]
  for (
    let depth = 0;
    depth < DEPENDENCY_TRAVERSAL_LIMIT && frontier.length > 0;
    depth += 1
  ) {
    const next = await repository.listSuccessorIds(tenantId, frontier)
    const unseen = next.filter((id) => !visited.has(id))
    if (unseen.includes(predecessorIssueId)) return true
    for (const id of unseen) visited.add(id)
    frontier = unseen
  }
  return false
}

export async function createDependency(
  organizationId: string,
  issueRef: string,
  body: CreateIssueDependencyBody,
  actor?: IssueActor
): Promise<ServiceResult<SerializedIssueDependency>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const anchor = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!anchor)
    return { data: null, error: getError('projects/issue-not-found') }
  const [predecessor, successor] = await Promise.all([
    resolveAnchorIssue(resolved.tenant.id, body.predecessorIssueId),
    resolveAnchorIssue(resolved.tenant.id, body.successorIssueId),
  ])
  if (!predecessor || !successor)
    return { data: null, error: getError('projects/issue-not-found') }
  if (predecessor.id === successor.id)
    return { data: null, error: getError('projects/issue-self-link') }
  if (anchor.id !== predecessor.id && anchor.id !== successor.id)
    return { data: null, error: getError('projects/invalid-request') }

  const duplicate = await repository.findDependencyBetween(
    resolved.tenant.id,
    predecessor.id,
    successor.id
  )
  if (duplicate)
    return { data: null, error: getError('projects/issue-dependency-exists') }

  if (await wouldCreateCycle(resolved.tenant.id, predecessor.id, successor.id))
    return { data: null, error: getError('projects/issue-dependency-cycle') }

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const type = body.type ?? 'finish-to-start'
  const lagMinutes = body.lagMinutes ?? 0
  // A dependency without an explicit rule takes its successor's project default
  // once, at creation; later changes to the default never rewrite it.
  let satisfiedWhen = body.satisfiedWhen
  if (satisfiedWhen === undefined) {
    const project = successor.projectId
      ? await retrieveProjectRecord(resolved.tenant.id, successor.projectId)
      : null
    const fallback = project?.defaultDependencySatisfiedWhen
    satisfiedWhen =
      fallback === 'merged' ||
      fallback === 'deployed' ||
      fallback === 'accepted'
        ? fallback
        : 'completed'
  }
  const row = await issuesRepository.transaction(async (tx) => {
    const created = await repository.createDependency(
      {
        id: generateId('issueDependency'),
        tenantId: resolved.tenant.id,
        predecessorIssueId: predecessor.id,
        successorIssueId: successor.id,
        type,
        lagMinutes,
        satisfiedWhen,
        createdBy: body.actorUserId ?? null,
        createdAt: timestamp,
      },
      tx.transactionClient
    )
    await tx.createEvent({
      id: generateId('issueEvent'),
      tenantId: resolved.tenant.id,
      issueId: predecessor.id,
      ...linkActor(actor, body.actorUserId),
      type: 'dependency-added',
      fromValue: null,
      toValue: successor.identifier,
      metadata: {
        linkId: created.id,
        type,
        lagMinutes,
        satisfiedWhen,
        predecessorIssueId: predecessor.id,
        successorIssueId: successor.id,
      },
      createdAt: timestamp,
    })
    return created
  })
  return { data: serializeIssueDependency(row), error: null }
}

export async function updateDependency(
  organizationId: string,
  issueRef: string,
  id: string,
  body: UpdateIssueDependencyBody,
  actor?: IssueActor
): Promise<ServiceResult<SerializedIssueDependency>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const anchor = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!anchor)
    return { data: null, error: getError('projects/issue-not-found') }
  const link = await repository.findDependency(resolved.tenant.id, id)
  if (
    !link ||
    (link.predecessorIssueId !== anchor.id &&
      link.successorIssueId !== anchor.id)
  )
    return {
      data: null,
      error: getError('projects/issue-dependency-not-found'),
    }

  if (
    await wouldCreateCycle(
      resolved.tenant.id,
      link.predecessorIssueId,
      link.successorIssueId
    )
  )
    return { data: null, error: getError('projects/issue-dependency-cycle') }

  const successor = await resolveLinkIssue(
    resolved.tenant.id,
    link.successorIssueId,
    anchor
  )

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await issuesRepository.transaction(async (tx) => {
    const updated = await repository.updateDependency(
      link.id,
      {
        ...(body.type !== undefined ? { type: body.type } : {}),
        ...(body.lagMinutes !== undefined
          ? { lagMinutes: body.lagMinutes }
          : {}),
        ...(body.satisfiedWhen !== undefined
          ? { satisfiedWhen: body.satisfiedWhen }
          : {}),
      },
      tx.transactionClient
    )
    await tx.createEvent({
      id: generateId('issueEvent'),
      tenantId: resolved.tenant.id,
      issueId: link.predecessorIssueId,
      ...linkActor(actor),
      type: 'dependency-updated',
      fromValue: null,
      toValue: successor?.identifier ?? link.successorIssueId,
      metadata: {
        linkId: updated.id,
        type: updated.type,
        lagMinutes: updated.lagMinutes,
        satisfiedWhen: updated.satisfiedWhen,
        predecessorIssueId: updated.predecessorIssueId,
        successorIssueId: updated.successorIssueId,
      },
      createdAt: timestamp,
    })
    return updated
  })
  return { data: serializeIssueDependency(row), error: null }
}

export async function removeDependency(
  organizationId: string,
  issueRef: string,
  id: string,
  actor?: IssueActor
): Promise<ServiceResult<SerializedIssueDependencyTombstone>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const anchor = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!anchor)
    return { data: null, error: getError('projects/issue-not-found') }
  const link = await repository.findDependency(resolved.tenant.id, id)
  if (
    !link ||
    (link.predecessorIssueId !== anchor.id &&
      link.successorIssueId !== anchor.id)
  )
    return {
      data: null,
      error: getError('projects/issue-dependency-not-found'),
    }
  const successor = await resolveLinkIssue(
    resolved.tenant.id,
    link.successorIssueId,
    anchor
  )
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  await issuesRepository.transaction(async (tx) => {
    await repository.deleteDependency(link.id, tx.transactionClient)
    await tx.createEvent({
      id: generateId('issueEvent'),
      tenantId: resolved.tenant.id,
      issueId: link.predecessorIssueId,
      ...linkActor(actor),
      type: 'dependency-removed',
      fromValue: successor?.identifier ?? link.successorIssueId,
      toValue: null,
      metadata: {
        linkId: link.id,
        type: link.type,
        lagMinutes: link.lagMinutes,
        predecessorIssueId: link.predecessorIssueId,
        successorIssueId: link.successorIssueId,
      },
      createdAt: timestamp,
    })
  })
  return {
    data: { object: 'issue-dependency', id: link.id, deleted: true as const },
    error: null,
  }
}

type SuccessorPlan = {
  plannedStartDate?: bigint | number | null
  plannedFinishDate?: bigint | number | null
  plannedDurationMinutes?: number | null
}

function toConstraint(link: DependencyWithPredecessor): ScheduleConstraint {
  return {
    issueId: link.predecessor.id,
    identifier: link.predecessor.identifier,
    type: link.type,
    lagMinutes: link.lagMinutes,
  }
}

function nullablePlanDate(
  value: bigint | number | null | undefined
): number | null {
  return value === null || value === undefined ? null : Number(value)
}

function computeScheduleSuggestion(
  successor: SuccessorPlan,
  links: DependencyWithPredecessor[]
): ScheduleSuggestion {
  const startBounds: Array<{
    bound: number
    link: DependencyWithPredecessor
  }> = []
  const finishBounds: Array<{
    bound: number
    link: DependencyWithPredecessor
  }> = []
  for (const link of links) {
    const computed = dependencyDateBound(link, link.predecessor)
    if (!computed) continue
    if (computed.kind === 'start')
      startBounds.push({ bound: computed.bound, link })
    else finishBounds.push({ bound: computed.bound, link })
  }

  const plannedStart = nullablePlanDate(successor.plannedStartDate)
  const plannedFinish = nullablePlanDate(successor.plannedFinishDate)
  const durationSeconds =
    successor.plannedDurationMinutes === null ||
    successor.plannedDurationMinutes === undefined
      ? null
      : successor.plannedDurationMinutes * 60

  if (durationSeconds !== null) {
    const effective = [
      ...startBounds,
      ...finishBounds.map((entry) => ({
        bound: entry.bound - durationSeconds,
        link: entry.link,
      })),
    ]
    const maximum =
      effective.length > 0
        ? Math.max(...effective.map((entry) => entry.bound))
        : null
    const earliestStart = maximum ?? plannedStart
    return {
      earliestStart,
      earliestFinish:
        earliestStart === null ? null : earliestStart + durationSeconds,
      constrainedBy:
        maximum === null
          ? []
          : effective
              .filter((entry) => entry.bound === maximum)
              .map((entry) => toConstraint(entry.link)),
    }
  }

  const maximumStart =
    startBounds.length > 0
      ? Math.max(...startBounds.map((entry) => entry.bound))
      : null
  const maximumFinish =
    finishBounds.length > 0
      ? Math.max(...finishBounds.map((entry) => entry.bound))
      : null
  return {
    earliestStart: maximumStart ?? plannedStart,
    earliestFinish: maximumFinish ?? plannedFinish,
    constrainedBy: [
      ...(maximumStart === null
        ? []
        : startBounds
            .filter((entry) => entry.bound === maximumStart)
            .map((entry) => toConstraint(entry.link))),
      ...(maximumFinish === null
        ? []
        : finishBounds
            .filter((entry) => entry.bound === maximumFinish)
            .map((entry) => toConstraint(entry.link))),
    ],
  }
}

export async function suggestSchedule(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<ScheduleSuggestion>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const successor = await resolveAnchorIssue(resolved.tenant.id, issueRef)
  if (!successor)
    return { data: null, error: getError('projects/issue-not-found') }
  const links = await repository.listSuccessorDependencies(
    resolved.tenant.id,
    successor.id
  )
  return { data: computeScheduleSuggestion(successor, links), error: null }
}

export async function summarizeLinks(
  tenantId: string,
  issueIds: string[]
): Promise<Map<string, LinkSummary>> {
  const summaries = new Map<string, LinkSummary>(
    issueIds.map((id) => [
      id,
      { blocked: false, relationCount: 0, dependencyCount: 0 },
    ])
  )
  if (issueIds.length === 0) return summaries

  const [relations, dependencies] = await Promise.all([
    repository.listRelationsForIssues(tenantId, issueIds),
    repository.listDependenciesForIssues(tenantId, issueIds),
  ])

  for (const relation of relations) {
    for (const id of [relation.sourceIssueId, relation.targetIssueId]) {
      const summary = summaries.get(id)
      if (summary) summary.relationCount += 1
    }
  }
  for (const dependency of dependencies) {
    for (const id of [
      dependency.predecessorIssueId,
      dependency.successorIssueId,
    ]) {
      const summary = summaries.get(id)
      if (summary) summary.dependencyCount += 1
    }
  }

  const predecessorIds = new Set<string>()
  for (const dependency of dependencies) {
    if (summaries.has(dependency.successorIssueId))
      predecessorIds.add(dependency.predecessorIssueId)
  }
  const statuses = await repository.listIssueStatuses(tenantId, [
    ...predecessorIds,
  ])

  const stateCache = new Map<
    string,
    { completed: boolean; canceled: boolean }
  >()
  const stateOf = async (status: string) => {
    const cached = stateCache.get(status)
    if (cached !== undefined) return cached
    let completed = TERMINAL_STATUSES.has(status)
    let canceled = status === 'canceled'
    if (!completed) {
      const state = await workStructure.resolveWorkflowStateByKey(
        tenantId,
        status
      )
      completed =
        state?.category === 'completed' || state?.category === 'canceled'
      canceled = state?.category === 'canceled'
    }
    const resolved = { completed, canceled }
    stateCache.set(status, resolved)
    return resolved
  }

  // Evidence is only read for dependencies that wait on something other than
  // the predecessor being done, and only for predecessors that are not canceled.
  const evidenceIds = new Set<string>()
  for (const dependency of dependencies) {
    if (dependency.satisfiedWhen === 'completed') continue
    if (!summaries.has(dependency.successorIssueId)) continue
    const status = statuses.get(dependency.predecessorIssueId)
    if (status === undefined || (await stateOf(status)).canceled) continue
    evidenceIds.add(dependency.predecessorIssueId)
  }
  const evidence =
    evidenceIds.size === 0
      ? new Map<string, SatisfactionEvidence>()
      : await repository.listSatisfactionEvidence(tenantId, [...evidenceIds])

  for (const dependency of dependencies) {
    const summary = summaries.get(dependency.successorIssueId)
    if (!summary) continue
    const status = statuses.get(dependency.predecessorIssueId)
    if (status === undefined) continue
    const released = dependencyReleased(
      dependency.satisfiedWhen,
      await stateOf(status),
      evidence.get(dependency.predecessorIssueId)
    )
    if (!released) summary.blocked = true
  }

  return summaries
}

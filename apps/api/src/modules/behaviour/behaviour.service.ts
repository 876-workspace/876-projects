import type {
  BehaviourChange,
  BehaviourChangeInput,
  BehaviourChangePatch,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  DEFAULT_PAGE,
  MAX_PAGE,
  isPerson,
  pageOf,
  recordKnowledgeEvent,
  requirePerson,
  resolveEntity,
  resolveProjectScope,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'

type ChangeRow = Prisma.BehaviourChangeGetPayload<object>

export function serializeBehaviourChange(row: ChangeRow): BehaviourChange {
  return {
    object: 'projects.behaviour-change',
    id: row.id,
    projectId: row.projectId,
    entityId: row.entityId,
    statementId: row.statementId,
    category: row.category as BehaviourChange['category'],
    summary: row.summary,
    before: row.before,
    after: row.after,
    risk: row.risk as BehaviourChange['risk'],
    pullRequest: row.pullRequest,
    commit: row.commit,
    issueId: row.issueId,
    needsReview: row.needsReview,
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt === null ? null : Number(row.reviewedAt),
    surprised: row.surprised,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

async function links(
  scope: { tenantId: string; projectId: string },
  input: { entity?: string | null; statement?: string | null; issueId?: string | null }
) {
  const entity = input.entity
    ? await resolveEntity(prisma, { ...scope, projectKey: '' }, input.entity)
    : null
  if (input.entity && !entity)
    return { error: getError('projects/software-entity-not-found') }
  const statement = input.statement
    ? await prisma.softwareStatement.findFirst({
        where: { id: input.statement, ...scope },
        select: { id: true, entityId: true },
      })
    : null
  if (input.statement && !statement)
    return { error: getError('projects/software-statement-not-found') }
  if (input.issueId) {
    const issue = await prisma.issue.findFirst({
      where: {
        id: input.issueId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
      select: { id: true },
    })
    if (!issue) return { error: getError('projects/issue-not-found') }
  }
  return {
    entityId: entity?.id ?? statement?.entityId ?? null,
    statementId: statement?.id ?? null,
  }
}

export async function createBehaviourChange(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: BehaviourChangeInput
): Promise<ServiceResult<BehaviourChange>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const found = await links(scope, input)
  if ('error' in found && found.error) return { data: null, error: found.error }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.behaviourChange.create({
      data: {
        id: generateId('behaviourChange'),
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        entityId: 'entityId' in found ? found.entityId : null,
        statementId: 'statementId' in found ? found.statementId : null,
        category: input.category,
        summary: input.summary,
        before: input.before ?? null,
        after: input.after ?? null,
        risk: input.risk ?? 'low',
        pullRequest: input.pullRequest ?? null,
        commit: input.commit ?? null,
        issueId: input.issueId ?? null,
        needsReview: input.needsReview ?? false,
        createdByUserId: actor.userId,
        createdByExecutionId: actor.executionId,
        createdAt: at,
        updatedAt: at,
      },
    })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'behaviour-change',
      entityId: created.id,
      eventType: 'behaviour_change.created',
      at,
      metadata: { category: created.category, risk: created.risk },
    })
    return created
  })
  return { data: serializeBehaviourChange(row), error: null }
}

export async function updateBehaviourChange(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  changeId: string,
  patch: BehaviourChangePatch
): Promise<ServiceResult<BehaviourChange>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  if (patch.reviewed !== undefined || patch.surprised !== undefined) {
    const refusal = requirePerson(actor)
    if (refusal) return { data: null, error: refusal }
  }
  const current = await prisma.behaviourChange.findFirst({
    where: { id: changeId, tenantId: scope.tenantId, projectId: scope.projectId },
  })
  if (!current)
    return { data: null, error: getError('projects/behaviour-change-not-found') }
  const found = await links(scope, patch)
  if ('error' in found && found.error) return { data: null, error: found.error }
  const nextEntityId =
    patch.entity !== undefined && 'entityId' in found
      ? found.entityId
      : current.entityId
  const nextStatementId =
    patch.statement !== undefined && 'statementId' in found
      ? found.statementId
      : current.statementId
  const contentChanged =
    (patch.category !== undefined && patch.category !== current.category) ||
    (patch.summary !== undefined && patch.summary !== current.summary) ||
    (patch.before !== undefined && patch.before !== current.before) ||
    (patch.after !== undefined && patch.after !== current.after) ||
    (patch.risk !== undefined && patch.risk !== current.risk) ||
    (patch.pullRequest !== undefined &&
      patch.pullRequest !== current.pullRequest) ||
    (patch.commit !== undefined && patch.commit !== current.commit) ||
    (patch.issueId !== undefined && patch.issueId !== current.issueId) ||
    nextEntityId !== current.entityId ||
    nextStatementId !== current.statementId
  // Once a person reviews a behaviour change, only a person may alter its substance (D02).
  if (current.reviewedAt !== null && contentChanged) {
    const refusal = requirePerson(actor)
    if (refusal) return { data: null, error: refusal }
  }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.behaviourChange.update({
      where: { id: current.id },
      data: {
        ...(patch.category !== undefined ? { category: patch.category } : {}),
        ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
        ...(patch.before !== undefined ? { before: patch.before } : {}),
        ...(patch.after !== undefined ? { after: patch.after } : {}),
        ...(patch.risk !== undefined ? { risk: patch.risk } : {}),
        ...(patch.pullRequest !== undefined
          ? { pullRequest: patch.pullRequest }
          : {}),
        ...(patch.commit !== undefined ? { commit: patch.commit } : {}),
        ...(patch.issueId !== undefined ? { issueId: patch.issueId } : {}),
        ...(patch.needsReview !== undefined
          ? { needsReview: patch.needsReview }
          : {}),
        ...(patch.entity !== undefined && 'entityId' in found
          ? { entityId: found.entityId }
          : {}),
        ...(patch.statement !== undefined && 'statementId' in found
          ? { statementId: found.statementId }
          : {}),
        // Altering a reviewed change invalidates the earlier review unless re-reviewed in the same patch.
        ...(contentChanged &&
        current.reviewedAt !== null &&
        patch.reviewed === undefined
          ? {
              reviewedByUserId: null,
              reviewedAt: null,
              ...(patch.needsReview === undefined ? { needsReview: true } : {}),
            }
          : {}),
        ...(patch.reviewed !== undefined
          ? patch.reviewed && isPerson(actor)
            ? { reviewedByUserId: actor.userId, reviewedAt: at, needsReview: false }
            : { reviewedByUserId: null, reviewedAt: null }
          : {}),
        ...(patch.surprised !== undefined ? { surprised: patch.surprised } : {}),
        updatedAt: at,
      },
    })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'behaviour-change',
      entityId: updated.id,
      eventType:
        patch.reviewed !== undefined
          ? 'behaviour_change.reviewed'
          : 'behaviour_change.updated',
      at,
      metadata: { surprised: updated.surprised },
    })
    return updated
  })
  return { data: serializeBehaviourChange(row), error: null }
}

export async function getBehaviourChange(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  changeId: string
): Promise<ServiceResult<BehaviourChange>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await prisma.behaviourChange.findFirst({
    where: {
      id: changeId,
      tenantId: resolved.scope.tenantId,
      projectId: resolved.scope.projectId,
    },
  })
  return row
    ? { data: serializeBehaviourChange(row), error: null }
    : { data: null, error: getError('projects/behaviour-change-not-found') }
}

export async function listBehaviourChanges(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  filters: {
    entity?: string
    category?: string
    needsReview?: boolean
    limit?: number
    after?: string
  }
) {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = filters.entity
    ? await resolveEntity(prisma, scope, filters.entity)
    : null
  if (filters.entity && !entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const limit = Math.min(filters.limit ?? DEFAULT_PAGE, MAX_PAGE)
  if (
    filters.after &&
    !(await prisma.behaviourChange.findFirst({
      where: {
        id: filters.after,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
      select: { id: true },
    }))
  ) {
    return {
      data: pageOf<BehaviourChange>(
        [],
        limit,
        `/projects/${scope.projectId}/behaviour-changes`
      ),
      error: null,
    }
  }
  const rows = await prisma.behaviourChange.findMany({
    where: {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      ...(entity ? { entityId: entity.id } : {}),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.needsReview !== undefined
        ? { needsReview: filters.needsReview }
        : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(rows, limit, `/projects/${scope.projectId}/behaviour-changes`)
  return {
    data: { ...page, data: page.data.map(serializeBehaviourChange) },
    error: null,
  }
}

/** Bounded behaviour changes attached to a set of Issues inside one project. */
export async function listBehaviourChangesForIssues(
  tenantId: string,
  projectId: string,
  issueIds: readonly string[],
  limit = 100
): Promise<BehaviourChange[]> {
  if (issueIds.length === 0) return []
  const rows = await prisma.behaviourChange.findMany({
    where: {
      tenantId,
      projectId,
      issueId: { in: [...new Set(issueIds)] },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: limit,
  })
  return rows.map(serializeBehaviourChange)
}

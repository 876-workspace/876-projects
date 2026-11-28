import type {
  BehaviourCategory,
  BehaviourChange,
  BehaviourChangeCheckInput,
  BehaviourChangeCheckResult,
  BehaviourChangeDraft,
  BehaviourChangeInput,
  BehaviourChangePatch,
  BehaviourChangeSurpriseInput,
  BehaviourChangeSurpriseResult,
  KnowledgeRisk,
  SoftwareStatement,
} from '@876/projects/contracts'
import {
  behaviourChangeCheckResultSchema,
  behaviourChangeSurpriseResultSchema,
  normalizeRepositoryPath,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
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
import { serializeStatements } from '../software/knowledge.statements.js'
import {
  comparePlannedAndRecordedChanges,
  parseBehaviourChangeSection,
} from './behaviour.plan-parser.js'
import {
  enforceBehaviourRiskOnCreate,
  enforceBehaviourRiskOnUpdate,
  evaluateBehaviourRiskFloor,
  maxRisk,
  parseRisk,
  type RiskEntitySnapshot,
  type RiskStatementSnapshot,
} from './behaviour.risk.js'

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

async function loadRiskContext(
  scope: { tenantId: string; projectId: string },
  entityId: string | null,
  statementId: string | null
): Promise<{
  entity: RiskEntitySnapshot | null
  entityPaths: string[]
  statement: RiskStatementSnapshot | null
  entityHighestStatementRisk: KnowledgeRisk | null
  entityHasPermissionOrCustomerStatement: boolean
}> {
  const [entityRow, statementRow, bindingLinks, entityStatements] =
    await Promise.all([
      entityId
        ? prisma.softwareEntity?.findFirst?.({
            where: {
              id: entityId,
              tenantId: scope.tenantId,
              projectId: scope.projectId,
            },
            select: {
              key: true,
              slug: true,
              name: true,
              kind: true,
              profile: true,
              summary: true,
              clientVisible: true,
              attributes: true,
            },
          }) ?? null
        : null,
      statementId
        ? prisma.softwareStatement?.findFirst?.({
            where: {
              id: statementId,
              tenantId: scope.tenantId,
              projectId: scope.projectId,
            },
            select: {
              risk: true,
              kind: true,
              scope: true,
              title: true,
              statement: true,
            },
          }) ?? null
        : null,
      entityId
        ? prisma.softwareBindingLink?.findMany?.({
            where: {
              tenantId: scope.tenantId,
              projectId: scope.projectId,
              ownerType: 'software-entity',
              ownerId: entityId,
            },
            include: { binding: { select: { locator: true } } },
            take: 100,
          }) ?? []
        : [],
      entityId && !statementId
        ? prisma.softwareStatement?.findMany?.({
            where: {
              tenantId: scope.tenantId,
              projectId: scope.projectId,
              entityId,
              archivedAt: null,
            },
            select: { risk: true, kind: true, scope: true },
            take: 100,
          }) ?? []
        : [],
    ])

  const entityPaths = (bindingLinks ?? [])
    .map((link) => link?.binding?.locator)
    .filter((locator): locator is string => typeof locator === 'string')

  let entityHighestStatementRisk: KnowledgeRisk | null = null
  let entityHasPermissionOrCustomerStatement = false
  for (const row of entityStatements ?? []) {
    if (!row) continue
    entityHighestStatementRisk = maxRisk(
      entityHighestStatementRisk,
      parseRisk(row.risk)
    )
    if (row.kind === 'permission' || row.scope === 'customer') {
      entityHasPermissionOrCustomerStatement = true
    }
  }

  return {
    entity: entityRow ?? null,
    entityPaths,
    statement: statementRow ?? null,
    entityHighestStatementRisk,
    entityHasPermissionOrCustomerStatement,
  }
}

async function links(
  scope: { tenantId: string; projectId: string },
  input: {
    entity?: string | null
    statement?: string | null
    issueId?: string | null
  }
) {
  const entity = input.entity
    ? await resolveEntity(prisma, { ...scope, projectKey: '' }, input.entity)
    : null
  if (input.entity && !entity)
    return { error: getError('projects/software-entity-not-found') }
  const statement = input.statement
    ? await prisma.softwareStatement.findFirst({
        where: {
          id: input.statement,
          ...scope,
          archivedAt: null,
          ...(entity ? { entityId: entity.id } : {}),
        },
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
  const entityId = 'entityId' in found ? found.entityId : null
  const statementId = 'statementId' in found ? found.statementId : null

  const riskContext = await loadRiskContext(scope, entityId, statementId)
  const floor = evaluateBehaviourRiskFloor({
    ...riskContext,
    category: input.category,
    summary: input.summary,
    before: input.before ?? null,
    after: input.after ?? null,
  })
  const enforced = enforceBehaviourRiskOnCreate(
    floor,
    input.risk,
    input.needsReview
  )

  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.behaviourChange.create({
      data: {
        id: generateId('behaviourChange'),
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        entityId,
        statementId,
        category: input.category,
        summary: input.summary,
        before: input.before ?? null,
        after: input.after ?? null,
        risk: enforced.risk,
        pullRequest: input.pullRequest ?? null,
        commit: input.commit ?? null,
        issueId: input.issueId ?? null,
        needsReview: enforced.needsReview,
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
      metadata: {
        category: created.category,
        risk: created.risk,
        needsReview: created.needsReview,
        alwaysForReviewReasons:
          floor.reasons.length > 0 ? floor.reasons.join(',') : null,
      },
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
    where: {
      id: changeId,
      tenantId: scope.tenantId,
      projectId: scope.projectId,
    },
  })
  if (!current)
    return { data: null, error: getError('projects/behaviour-change-not-found') }
  const found = await links(scope, patch)
  if ('error' in found && found.error) return { data: null, error: found.error }
  if (
    patch.entity === undefined &&
    patch.statement &&
    current.entityId &&
    'entityId' in found &&
    found.entityId &&
    found.entityId !== current.entityId
  ) {
    return {
      data: null,
      error: getError('projects/software-statement-not-found'),
    }
  }
  const nextEntityId =
    patch.entity !== undefined && 'entityId' in found
      ? found.entityId
      : patch.statement && 'entityId' in found && !current.entityId
        ? found.entityId
        : current.entityId
  const nextStatementId =
    patch.statement !== undefined && 'statementId' in found
      ? found.statementId
      : current.statementId
  const nextCategory = (patch.category ?? current.category) as BehaviourCategory
  const nextSummary = patch.summary ?? current.summary
  const nextBefore = patch.before !== undefined ? patch.before : current.before
  const nextAfter = patch.after !== undefined ? patch.after : current.after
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
  // No-op PATCH changes nothing and never re-flags an already-reviewed change.
  if (
    !contentChanged &&
    patch.needsReview === undefined &&
    patch.reviewed === undefined &&
    patch.surprised === undefined
  ) {
    return { data: serializeBehaviourChange(current), error: null }
  }
  // Once a person reviews a behaviour change, only a person may alter it (D02).
  if (
    current.reviewedAt !== null &&
    (contentChanged || patch.needsReview !== undefined)
  ) {
    const refusal = requirePerson(actor)
    if (refusal) return { data: null, error: refusal }
  }

  const riskContext = await loadRiskContext(
    scope,
    nextEntityId,
    nextStatementId
  )
  const floor = evaluateBehaviourRiskFloor({
    ...riskContext,
    category: nextCategory,
    summary: nextSummary,
    before: nextBefore,
    after: nextAfter,
  })
  const enforced = enforceBehaviourRiskOnUpdate({
    isPerson: isPerson(actor),
    currentRisk: parseRisk(current.risk),
    currentNeedsReview: current.needsReview,
    floor,
    requestedRisk: patch.risk,
    requestedNeedsReview: patch.needsReview,
    reviewed: patch.reviewed,
  })

  const invalidateReview =
    contentChanged && current.reviewedAt !== null && patch.reviewed === undefined
  const finalNeedsReview =
    patch.reviewed === true && isPerson(actor)
      ? false
      : invalidateReview
        ? patch.needsReview === undefined
          ? true
          : enforced.needsReview
        : enforced.needsReview

  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const updated = await tx.behaviourChange.update({
      where: { id: current.id },
      data: {
        ...(patch.category !== undefined ? { category: patch.category } : {}),
        ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
        ...(patch.before !== undefined ? { before: patch.before } : {}),
        ...(patch.after !== undefined ? { after: patch.after } : {}),
        ...(enforced.risk !== current.risk || patch.risk !== undefined
          ? { risk: enforced.risk }
          : {}),
        ...(patch.pullRequest !== undefined
          ? { pullRequest: patch.pullRequest }
          : {}),
        ...(patch.commit !== undefined ? { commit: patch.commit } : {}),
        ...(patch.issueId !== undefined ? { issueId: patch.issueId } : {}),
        ...(finalNeedsReview !== current.needsReview ||
        patch.needsReview !== undefined ||
        invalidateReview ||
        patch.reviewed !== undefined
          ? { needsReview: finalNeedsReview }
          : {}),
        ...(nextEntityId !== current.entityId
          ? { entityId: nextEntityId }
          : {}),
        ...(patch.statement !== undefined && 'statementId' in found
          ? { statementId: found.statementId }
          : {}),
        ...(invalidateReview
          ? {
              reviewedByUserId: null,
              reviewedAt: null,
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
      metadata: {
        surprised: updated.surprised,
        risk: updated.risk,
        needsReview: updated.needsReview,
      },
    })
    return updated
  })
  return { data: serializeBehaviourChange(row), error: null }
}

/**
 * Item 4: "This surprised me" files an Issue in the owning Project and lowers
 * the linked statement back to `undecided` (with a revision snapshot and a
 * question + recommended answer so it surfaces in Needs you). Person-only (D02).
 */
export async function markBehaviourChangeSurprised(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  changeId: string,
  input: BehaviourChangeSurpriseInput = {}
): Promise<ServiceResult<BehaviourChangeSurpriseResult>> {
  const personError = requirePerson(actor)
  if (personError || !isPerson(actor))
    return {
      data: null,
      error: personError ?? getError('projects/knowledge-person-required'),
    }
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const current = await prisma.behaviourChange.findFirst({
    where: {
      id: changeId,
      tenantId: scope.tenantId,
      projectId: scope.projectId,
    },
  })
  if (!current)
    return { data: null, error: getError('projects/behaviour-change-not-found') }

  const issueTitle = (
    input.title?.trim() || `Unexpected behaviour change: ${current.summary}`
  ).slice(0, 300)
  const descriptionParts = [
    `Flagged from daily review as surprising.`,
    `Summary: ${current.summary}`,
    current.before ? `Before: ${current.before}` : null,
    current.after ? `After: ${current.after}` : null,
    current.pullRequest ? `Pull request: ${current.pullRequest}` : null,
    current.commit ? `Commit: ${current.commit}` : null,
    input.note?.trim() ? `Owner note: ${input.note.trim()}` : null,
  ].filter(Boolean)

  const createdIssue = await issues.create(organizationId, {
    projectId: scope.projectId,
    title: issueTitle,
    description: descriptionParts.join('\n\n'),
    creatorUserId: actor.userId,
  })
  if (createdIssue.error || !createdIssue.data) {
    return {
      data: null,
      error: createdIssue.error ?? getError('projects/internal-error'),
    }
  }
  const filedIssue = createdIssue.data
  const at = toDbUnixSeconds(nowUnixSeconds())

  const { updatedChange, updatedStatementRow } = await prisma.$transaction(
    async (tx) => {
      const changeRow = await tx.behaviourChange.update({
        where: { id: current.id },
        data: {
          surprised: true,
          reviewedByUserId: actor.userId,
          reviewedAt: at,
          needsReview: false,
          issueId: current.issueId ?? filedIssue.id,
          updatedAt: at,
        },
      })

      let stmtRow: Prisma.SoftwareStatementGetPayload<object> | null = null
      if (current.statementId) {
        const statement = await tx.softwareStatement.findFirst({
          where: {
            id: current.statementId,
            tenantId: scope.tenantId,
            projectId: scope.projectId,
            archivedAt: null,
          },
        })
        if (statement) {
          const nextQuestion =
            statement.question?.trim() ||
            `Unexpected change: ${current.summary}`.slice(0, 500)
          const nextRecommended =
            statement.recommendedAnswer?.trim() ||
            current.before?.trim() ||
            statement.statement
          await tx.softwareStatementRevision.create({
            data: {
              id: generateId('softwareStatementRevision'),
              tenantId: scope.tenantId,
              statementId: statement.id,
              revision: statement.revision,
              content: {
                key: statement.key,
                kind: statement.kind,
                title: statement.title,
                statement: statement.statement,
                why: statement.why,
                scope: statement.scope,
                intent: statement.intent,
                observed: statement.observed,
                observedText: statement.observedText,
                observedCommit: statement.observedCommit,
                risk: statement.risk,
                question: statement.question,
                recommendedAnswer: statement.recommendedAnswer,
                answeredByUserId: statement.answeredByUserId,
                answeredAt:
                  statement.answeredAt === null
                    ? null
                    : Number(statement.answeredAt),
                reviewedByUserId: statement.reviewedByUserId,
                reviewedAt:
                  statement.reviewedAt === null
                    ? null
                    : Number(statement.reviewedAt),
                decisionId: statement.decisionId,
                issueId: statement.issueId,
              },
              note: `Lowered to undecided after surprising change (${filedIssue.identifier}).`,
              createdByUserId: actor.userId,
              createdByExecutionId: null,
              createdAt: at,
            },
          })
          stmtRow = await tx.softwareStatement.update({
            where: { id: statement.id },
            data: {
              intent: 'undecided',
              reviewedByUserId: null,
              reviewedAt: null,
              question: nextQuestion,
              recommendedAnswer: nextRecommended,
              issueId: filedIssue.id,
              revision: statement.revision + 1,
              updatedAt: at,
            },
          })
          await recordKnowledgeEvent(tx, {
            tenantId: scope.tenantId,
            projectId: scope.projectId,
            actor,
            entityType: 'software-statement',
            entityId: stmtRow.id,
            eventType: 'software_statement.lowered_undecided',
            at,
            metadata: {
              behaviourChangeId: changeRow.id,
              filedIssueId: filedIssue.id,
              previousIntent: statement.intent,
            },
          })
        }
      }

      await recordKnowledgeEvent(tx, {
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        actor,
        entityType: 'behaviour-change',
        entityId: changeRow.id,
        eventType: 'behaviour_change.surprised',
        at,
        metadata: {
          filedIssueId: filedIssue.id,
          filedIssueIdentifier: filedIssue.identifier,
          statementId: stmtRow?.id ?? null,
        },
      })

      return { updatedChange: changeRow, updatedStatementRow: stmtRow }
    }
  )

  const serializedStatement: SoftwareStatement | null = updatedStatementRow
    ? ((await serializeStatements(scope.tenantId, [updatedStatementRow]))[0] ??
      null)
    : null

  return {
    data: behaviourChangeSurpriseResultSchema.parse({
      object: 'projects.behaviour-change-surprise',
      change: serializeBehaviourChange(updatedChange),
      issue: {
        id: filedIssue.id,
        identifier: filedIssue.identifier,
        title: filedIssue.title,
      },
      statement: serializedStatement,
    }),
    error: null,
  }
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
  const page = pageOf(
    rows,
    limit,
    `/projects/${scope.projectId}/behaviour-changes`
  )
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

export function pathMatchesBindingLocator(
  changedPath: string,
  locator: string
): boolean {
  const normalizedPath = changedPath.replace(/^\/+|\/+$/g, '')
  const normalizedLocator = locator.replace(/^\/+|\/+$/g, '')
  if (!normalizedPath || !normalizedLocator) return false
  return (
    normalizedPath === normalizedLocator ||
    normalizedPath.startsWith(`${normalizedLocator}/`) ||
    normalizedLocator.startsWith(`${normalizedPath}/`)
  )
}

export async function findBoundEntitiesForPaths(
  tenantId: string,
  projectId: string,
  paths: readonly string[],
  repositoryId?: string
): Promise<
  Array<{
    id: string
    key: string
    slug: string | null
    name: string
    kind: string
    profile: string
    summary: string | null
    clientVisible: boolean
    attributes: unknown
    matchedPaths: string[]
    bindingPaths: string[]
  }>
> {
  const normalizedPaths = [
    ...new Set(
      paths
        .map((path) => {
          try {
            return normalizeRepositoryPath(path)
          } catch {
            return path.replace(/\\/g, '/').replace(/^\.\//, '').trim()
          }
        })
        .filter(Boolean)
    ),
  ]
  if (normalizedPaths.length === 0) return []

  const links =
    (await prisma.softwareBindingLink?.findMany?.({
      where: {
        tenantId,
        projectId,
        ownerType: 'software-entity',
        ...(repositoryId
          ? { binding: { repositoryId } }
          : {}),
      },
      include: { binding: { select: { locator: true, kind: true } } },
      take: 1000,
    })) ?? []

  const entityPathMatches = new Map<string, Set<string>>()
  const entityAllPaths = new Map<string, Set<string>>()
  for (const link of links) {
    const locator = link.binding?.locator
    if (!locator) continue
    const all = entityAllPaths.get(link.ownerId) ?? new Set<string>()
    all.add(locator)
    entityAllPaths.set(link.ownerId, all)
    for (const changedPath of normalizedPaths) {
      if (pathMatchesBindingLocator(changedPath, locator)) {
        const set = entityPathMatches.get(link.ownerId) ?? new Set<string>()
        set.add(changedPath)
        entityPathMatches.set(link.ownerId, set)
      }
    }
  }
  if (entityPathMatches.size === 0) return []

  const entityRows =
    (await prisma.softwareEntity?.findMany?.({
      where: {
        tenantId,
        projectId,
        id: { in: [...entityPathMatches.keys()] },
        archivedAt: null,
      },
      select: {
        id: true,
        key: true,
        slug: true,
        name: true,
        kind: true,
        profile: true,
        summary: true,
        clientVisible: true,
        attributes: true,
      },
      orderBy: [{ key: 'asc' }, { id: 'asc' }],
    })) ?? []

  return entityRows.map((row) => ({
    ...row,
    matchedPaths: [...(entityPathMatches.get(row.id) ?? [])],
    bindingPaths: [...(entityAllPaths.get(row.id) ?? [])],
  }))
}

async function resolvePlanMarkdownForRun(
  tenantId: string,
  projectId: string,
  runId: string
): Promise<string | null> {
  const run = await prisma.run?.findFirst?.({
    where: { tenantId, projectId, id: runId },
    select: {
      planId: true,
      planRevisionId: true,
      briefs: {
        select: { bodyMarkdown: true },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  })
  if (!run) return null
  const briefBody = run.briefs?.[0]?.bodyMarkdown ?? null
  if (briefBody && parseBehaviourChangeSection(briefBody) !== null) {
    return briefBody
  }
  if (run.planId && run.planRevisionId) {
    const rev = await prisma.planRevision?.findFirst?.({
      where: { tenantId, planId: run.planId, id: run.planRevisionId },
      select: { bodyMarkdown: true },
    })
    if (rev?.bodyMarkdown) return rev.bodyMarkdown
  }
  return briefBody
}

/**
 * Item 1 & Item 0 check: inspects changed paths against bound entities,
 * checks whether behaviour changes or an internal-only note were recorded,
 * drafts plain-language candidate behaviour changes with server-computed risk
 * floors, and compares recorded changes against the plan/Brief's
 * "Behaviour change" list. Never blocks a merge.
 */
export async function checkBehaviourChanges(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: BehaviourChangeCheckInput
): Promise<ServiceResult<BehaviourChangeCheckResult>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope

  let paths = [...(input.paths ?? [])]
  let issueId = input.issueId ?? null
  let verifiedRunId: string | null = null
  if (input.runId) {
    // Verify the Run belongs to this project before reading its repository
    // changes or plan/Brief text, so a foreign or private project's Run can
    // never be queried through another project's route.
    const run = await prisma.run?.findFirst?.({
      where: {
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        id: input.runId,
      },
      select: { id: true, issueId: true },
    })
    if (!run) return { data: null, error: getError('projects/run-not-found') }
    verifiedRunId = run.id
    if (!issueId) issueId = run.issueId
    if (paths.length === 0) {
      const repoChanges =
        (await prisma.repositoryChange?.findMany?.({
          where: {
            tenantId: scope.tenantId,
            runId: verifiedRunId,
            invalidatedAt: null,
          },
          include: { changedPaths: { select: { path: true } } },
        })) ?? []
      paths = repoChanges.flatMap((change) =>
        change.changedPaths.map((item) => item.path)
      )
    }
  }

  const touchedEntities = await findBoundEntitiesForPaths(
    scope.tenantId,
    scope.projectId,
    paths,
    input.repositoryId
  )

  const touchedIds = touchedEntities.map((entity) => entity.id)
  const [statements, recordedRows, planMarkdown] = await Promise.all([
    touchedIds.length > 0
      ? prisma.softwareStatement?.findMany?.({
          where: {
            tenantId: scope.tenantId,
            projectId: scope.projectId,
            entityId: { in: touchedIds },
            archivedAt: null,
          },
          select: {
            id: true,
            entityId: true,
            intent: true,
            risk: true,
            kind: true,
            scope: true,
            title: true,
            statement: true,
          },
        }) ?? []
      : [],
    issueId || input.pullRequest
      ? prisma.behaviourChange?.findMany?.({
          where: {
            tenantId: scope.tenantId,
            projectId: scope.projectId,
            OR: [
              ...(issueId ? [{ issueId }] : []),
              ...(input.pullRequest ? [{ pullRequest: input.pullRequest }] : []),
            ],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: 100,
        }) ?? []
      : [],
    input.planMarkdown !== undefined
      ? Promise.resolve(input.planMarkdown)
      : verifiedRunId
        ? resolvePlanMarkdownForRun(
            scope.tenantId,
            scope.projectId,
            verifiedRunId
          )
        : Promise.resolve(null),
  ])

  const recordedChanges = (recordedRows ?? []).map(serializeBehaviourChange)
  const entityMetaById = new Map<string, { key: string; name: string }>(
    touchedEntities.map((entity) => [
      entity.id,
      { key: entity.key, name: entity.name },
    ])
  )
  const missingRecordedEntityIds = [
    ...new Set(
      recordedChanges
        .map((change) => change.entityId)
        .filter(
          (id): id is string => id !== null && !entityMetaById.has(id)
        )
    ),
  ]
  if (missingRecordedEntityIds.length > 0) {
    const extraEntities =
      (await prisma.softwareEntity?.findMany?.({
        where: {
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          id: { in: missingRecordedEntityIds },
        },
        select: { id: true, key: true, name: true },
      })) ?? []
    for (const entity of extraEntities) {
      entityMetaById.set(entity.id, { key: entity.key, name: entity.name })
    }
  }
  const statementsByEntity = new Map<string, typeof statements>()
  for (const stmt of statements ?? []) {
    const list = statementsByEntity.get(stmt.entityId) ?? []
    list.push(stmt)
    statementsByEntity.set(stmt.entityId, list)
  }

  const drafts: BehaviourChangeDraft[] = []
  const summaryText = input.reportSummary?.trim() || null
  for (const entity of touchedEntities) {
    const alreadyRecorded = recordedChanges.some(
      (change) => change.entityId === entity.id
    )
    if (alreadyRecorded) continue
    const entityStmts = statementsByEntity.get(entity.id) ?? []
    let highestRisk: KnowledgeRisk | null = null
    let hasPermOrCustomer = false
    for (const stmt of entityStmts) {
      highestRisk = maxRisk(highestRisk, parseRisk(stmt.risk))
      if (stmt.kind === 'permission' || stmt.scope === 'customer') {
        hasPermOrCustomer = true
      }
    }
    const draftSummary = summaryText
      ? `${entity.name}: ${summaryText.slice(0, 240)}`
      : `${entity.name} behaviour changed (${entity.matchedPaths.slice(0, 3).join(', ')})`
    const draftAfter = summaryText ? summaryText.slice(0, 500) : null
    const floor = evaluateBehaviourRiskFloor({
      entity,
      entityPaths: [...entity.bindingPaths, ...entity.matchedPaths],
      entityHighestStatementRisk: highestRisk,
      entityHasPermissionOrCustomerStatement: hasPermOrCustomer,
      category: 'changed',
      summary: draftSummary,
      after: draftAfter,
    })
    const enforced = enforceBehaviourRiskOnCreate(floor)
    drafts.push({
      entityId: entity.id,
      entityKey: entity.key,
      entityName: entity.name,
      category: 'changed',
      summary: draftSummary,
      before: null,
      after: draftAfter,
      risk: enforced.risk,
      needsReview: enforced.needsReview,
      alwaysForReviewReasons: floor.reasons,
    })
  }

  const plannedChanges = parseBehaviourChangeSection(planMarkdown) ?? []
  const comparison = comparePlannedAndRecordedChanges(
    plannedChanges,
    recordedChanges.map((change) => {
      const entity = change.entityId ? entityMetaById.get(change.entityId) : null
      return {
        id: change.id,
        entityId: change.entityId,
        entityKey: entity?.key ?? null,
        entityName: entity?.name ?? null,
        category: change.category,
        summary: change.summary,
      }
    })
  )

  const internalOnlyReason = input.noBehaviourChangeReason?.trim() || null
  const isInternalOnly = Boolean(
    input.declaredNoBehaviourChange || internalOnlyReason
  )

  let status: BehaviourChangeCheckResult['status']
  let message: string
  if (recordedChanges.length > 0) {
    status = 'recorded'
    message =
      comparison.unexpected.length > 0
        ? `${recordedChanges.length} behaviour change(s) recorded; ${comparison.unexpected.length} not listed in the plan.`
        : `${recordedChanges.length} behaviour change(s) recorded.`
  } else if (isInternalOnly) {
    status = 'internal-only'
    message = internalOnlyReason
      ? `Internal-only change declared: ${internalOnlyReason}`
      : 'Internal-only change declared; no user- or record-visible behaviour changed.'
  } else if (touchedEntities.length > 0) {
    status = 'needs-behaviour-change'
    message = `Paths under ${touchedEntities.map((e) => e.name).join(', ')} changed. Record behaviour changes or note why the work is internal-only.`
  } else {
    status = 'no-bound-entity'
    message = 'No bound software entity matched the changed paths.'
  }

  return {
    data: behaviourChangeCheckResultSchema.parse({
      object: 'projects.behaviour-change-check',
      status,
      blocksMerge: false,
      message,
      noBehaviourChangeReason: internalOnlyReason,
      touchedEntities: touchedEntities.map((entity) => ({
        id: entity.id,
        key: entity.key,
        name: entity.name,
        agreedRuleCount: (statementsByEntity.get(entity.id) ?? []).filter(
          (stmt) => stmt.intent === 'agreed'
        ).length,
      })),
      recordedChanges,
      drafts,
      plannedChanges,
      unexpectedChanges: comparison.unexpected,
    }),
    error: null,
  }
}

/**
 * Records an internal-only declaration on the shared activity log when a Run
 * completes with no user- or record-visible behaviour changes.
 */
export async function recordInternalOnlyBehaviourNote(params: {
  tenantId: string
  projectId: string
  runId: string
  issueId: string
  reason: string
  actor: KnowledgeActor
}): Promise<void> {
  const at = toDbUnixSeconds(nowUnixSeconds())
  await prisma.activityEvent?.create?.({
    data: {
      id: generateId('activityEvent'),
      tenantId: params.tenantId,
      actorType:
        params.actor.kind === 'person'
          ? 'user'
          : params.actor.kind === 'agent'
            ? 'agent'
            : 'system',
      actorId: params.actor.userId ?? params.actor.executionId,
      entityType: 'run',
      entityId: params.runId,
      eventType: 'behaviour_change.none_declared',
      metadata: {
        projectId: params.projectId,
        issueId: params.issueId,
        reason: params.reason.trim().slice(0, 1000),
      },
      createdAt: at,
    },
  })
}

/**
 * Non-blocking Run-completion check (Item 1): asks for a behaviour change or
 * internal-only note when paths under a bound entity changed and nothing was
 * recorded for this Run's Issue.
 */
export async function checkRunMissingBehaviourChangeNotice(params: {
  tenantId: string
  projectId: string
  runId: string
  issueId: string
  touchedEntityIds: readonly string[]
}): Promise<string | null> {
  try {
    let hasBoundEntity = params.touchedEntityIds.length > 0
    if (!hasBoundEntity && prisma.repositoryChange?.findMany) {
      const repoChanges = await prisma.repositoryChange.findMany({
        where: {
          tenantId: params.tenantId,
          runId: params.runId,
          invalidatedAt: null,
        },
        include: { changedPaths: { select: { path: true } } },
        take: 25,
      })
      const paths = repoChanges.flatMap((c) => c.changedPaths.map((p) => p.path))
      if (paths.length > 0) {
        const entities = await findBoundEntitiesForPaths(
          params.tenantId,
          params.projectId,
          paths
        )
        hasBoundEntity = entities.length > 0
      }
    }
    if (!hasBoundEntity) return null
    const existing = await prisma.behaviourChange?.count?.({
      where: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        issueId: params.issueId,
      },
    })
    if (existing && existing > 0) return null
    return 'Paths under a bound software entity changed, but no behaviour change or internal-only note was recorded for this Run.'
  } catch {
    return null
  }
}

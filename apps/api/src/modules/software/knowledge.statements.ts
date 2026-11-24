import type {
  SoftwareStatement,
  SoftwareStatementInput,
  SoftwareStatementPatch,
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
  isUniqueViolation,
  pageOf,
  recordKnowledgeEvent,
  requirePerson,
  resolveEntity,
  resolveProjectScope,
  type KnowledgeActor,
  type ProjectScope,
} from './knowledge.actor.js'

type StatementRow = Prisma.SoftwareStatementGetPayload<object>

/** Statuses of a Verification that prove behaviour. */
const PASSING = 'passed'
/** Binding freshness values that stop a proof from counting. */
const STALE_FRESHNESS = ['possibly-stale', 'needs-review', 'unavailable']

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'statement'

/**
 * Verified is derived, never stored: a passing Verification of this statement,
 * recorded after its last change, while no bound code is stale.
 */
export async function verifiedStatementIds(
  tenantId: string,
  rows: readonly Pick<StatementRow, 'id' | 'updatedAt'>[]
): Promise<Set<string>> {
  if (rows.length === 0) return new Set()
  const ids = rows.map((row) => row.id)
  const [proofs, stale] = await Promise.all([
    prisma.verification.findMany({
      where: {
        tenantId,
        subjectType: 'statement',
        subjectId: { in: ids },
        status: PASSING,
      },
      select: { subjectId: true, createdAt: true, verifiedAt: true },
    }),
    prisma.softwareBindingLink.findMany({
      where: {
        tenantId,
        ownerType: 'statement',
        ownerId: { in: ids },
        freshness: { in: STALE_FRESHNESS },
      },
      select: { ownerId: true },
    }),
  ])
  const blocked = new Set(stale.map((link) => link.ownerId))
  const changedAt = new Map(rows.map((row) => [row.id, row.updatedAt]))
  const verified = new Set<string>()
  for (const proof of proofs) {
    const id = proof.subjectId
    if (!id || blocked.has(id)) continue
    const at = proof.verifiedAt ?? proof.createdAt
    if (at >= (changedAt.get(id) ?? 0n)) verified.add(id)
  }
  return verified
}

export function serializeStatement(
  row: StatementRow,
  verified: boolean
): SoftwareStatement {
  return {
    object: 'projects.software-statement',
    id: row.id,
    projectId: row.projectId,
    entityId: row.entityId,
    key: row.key,
    kind: row.kind as SoftwareStatement['kind'],
    title: row.title,
    statement: row.statement,
    why: row.why,
    scope: row.scope as SoftwareStatement['scope'],
    intent: row.intent as SoftwareStatement['intent'],
    observed: row.observed as SoftwareStatement['observed'],
    observedText: row.observedText,
    observedCommit: row.observedCommit,
    risk: row.risk as SoftwareStatement['risk'],
    question: row.question,
    recommendedAnswer: row.recommendedAnswer,
    answeredByUserId: row.answeredByUserId,
    answeredAt: row.answeredAt === null ? null : Number(row.answeredAt),
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt === null ? null : Number(row.reviewedAt),
    decisionId: row.decisionId,
    issueId: row.issueId,
    revision: row.revision,
    facts: {
      agreed: row.intent as SoftwareStatement['intent'],
      observed: row.observed as SoftwareStatement['observed'],
      verified,
      reviewed: row.reviewedAt !== null,
    },
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

export async function serializeStatements(
  tenantId: string,
  rows: readonly StatementRow[]
): Promise<SoftwareStatement[]> {
  const verified = await verifiedStatementIds(tenantId, rows)
  return rows.map((row) => serializeStatement(row, verified.has(row.id)))
}

/** The content a revision keeps: everything a person reads, before the change. */
function revisionContent(row: StatementRow): Prisma.InputJsonObject {
  return {
    key: row.key,
    kind: row.kind,
    title: row.title,
    statement: row.statement,
    why: row.why,
    scope: row.scope,
    intent: row.intent,
    observed: row.observed,
    observedText: row.observedText,
    observedCommit: row.observedCommit,
    risk: row.risk,
    question: row.question,
    recommendedAnswer: row.recommendedAnswer,
    answeredByUserId: row.answeredByUserId,
    answeredAt: row.answeredAt === null ? null : Number(row.answeredAt),
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt === null ? null : Number(row.reviewedAt),
    decisionId: row.decisionId,
    issueId: row.issueId,
  }
}

const CONTENT_FIELDS = [
  'kind',
  'title',
  'statement',
  'why',
  'scope',
  'intent',
  'observed',
  'observedText',
  'observedCommit',
  'risk',
  'question',
  'recommendedAnswer',
  'decisionId',
  'issueId',
] as const

async function checkLinks(
  scope: ProjectScope,
  next: { issueId: string | null; decisionId: string | null }
) {
  if (next.issueId) {
    const issue = await prisma.issue.findFirst({
      where: { id: next.issueId, tenantId: scope.tenantId },
      select: { id: true },
    })
    if (!issue) return getError('projects/issue-not-found')
  }
  if (next.decisionId) {
    const decision = await prisma.decision.findFirst({
      where: { id: next.decisionId, tenantId: scope.tenantId },
      select: { id: true },
    })
    if (!decision) return getError('projects/decision-not-found')
  }
  return null
}

/** The rules of D02, shared by create and update. */
function checkRules(
  actor: KnowledgeActor,
  next: Pick<
    StatementRow,
    'intent' | 'observed' | 'issueId' | 'question' | 'recommendedAnswer'
  >,
  previousIntent: string | null
) {
  if (
    (next.intent === 'agreed' || next.intent === 'rejected') &&
    next.intent !== previousIntent
  ) {
    const refusal = requirePerson(actor)
    if (refusal) return refusal
  }
  if (next.observed === 'differs' && !next.issueId)
    return getError('projects/knowledge-issue-required', { param: 'issueId' })
  if (next.question && !next.recommendedAnswer?.trim())
    return getError('projects/knowledge-recommendation-required', {
      param: 'recommendedAnswer',
    })
  return null
}

export async function createStatement(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: SoftwareStatementInput
): Promise<ServiceResult<SoftwareStatement>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = await resolveEntity(prisma, scope, input.entity)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const intent = input.intent ?? 'undecided'
  const next = {
    intent,
    observed: input.observed ?? 'unknown',
    issueId: input.issueId ?? null,
    decisionId: input.decisionId ?? null,
    question: input.question ?? null,
    recommendedAnswer: input.recommendedAnswer ?? null,
  }
  const broken = checkRules(actor, next, null) ?? (await checkLinks(scope, next))
  if (broken) return { data: null, error: broken }
  const decided = intent === 'agreed' || intent === 'rejected'
  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.softwareStatement.create({
        data: {
          id: generateId('softwareStatement'),
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          entityId: entity.id,
          key: input.key ?? slug(input.title),
          kind: input.kind,
          title: input.title,
          statement: input.statement,
          why: input.why ?? null,
          scope: input.scope ?? 'organization',
          intent,
          observed: next.observed,
          observedText: input.observedText ?? null,
          observedCommit: input.observedCommit ?? null,
          risk: input.risk ?? 'low',
          question: next.question,
          recommendedAnswer: next.recommendedAnswer,
          answeredByUserId: decided && isPerson(actor) ? actor.userId : null,
          answeredAt: decided ? at : null,
          decisionId: next.decisionId,
          issueId: next.issueId,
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
        entityType: 'software-statement',
        entityId: created.id,
        eventType: 'software_statement.created',
        at,
        metadata: { entityId: entity.id, kind: created.kind, intent },
      })
      return created
    })
    return { data: (await serializeStatements(scope.tenantId, [row]))[0]!, error: null }
  } catch (error) {
    if (isUniqueViolation(error))
      return { data: null, error: getError('projects/knowledge-duplicate') }
    throw error
  }
}

export async function updateStatement(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  statementId: string,
  patch: SoftwareStatementPatch
): Promise<ServiceResult<SoftwareStatement>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const at = toDbUnixSeconds(nowUnixSeconds())
  const outcome = await prisma.$transaction(async (tx) => {
    const current = await tx.softwareStatement.findFirst({
      where: {
        id: statementId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
    })
    if (!current)
      return { error: getError('projects/software-statement-not-found') }
    if (current.revision !== patch.expectedRevision)
      return { error: getError('projects/knowledge-conflict') }
    const { expectedRevision: _expected, reviewed, note, ...fields } = patch
    void _expected
    const next: StatementRow = { ...current }
    for (const name of CONTENT_FIELDS) {
      const value = (fields as Record<string, unknown>)[name]
      if (value !== undefined)
        (next as Record<string, unknown>)[name] = value
    }
    const textChanged = (
      ['statement', 'title', 'kind', 'scope'] as const
    ).some((name) => next[name] !== current[name])
    // Once agreed or rejected, only a person changes its text or intent.
    if (
      (current.intent === 'agreed' || current.intent === 'rejected') &&
      (textChanged || next.intent !== current.intent)
    ) {
      const refusal = requirePerson(actor)
      if (refusal) return { error: refusal }
    }
    const broken =
      checkRules(actor, next, current.intent) ?? (await checkLinks(scope, next))
    if (broken) return { error: broken }
    const decidedNow =
      (next.intent === 'agreed' || next.intent === 'rejected') &&
      next.intent !== current.intent
    if (decidedNow && isPerson(actor)) {
      next.answeredByUserId = actor.userId
      next.answeredAt = at
    }
    // Changing the statement sends it back to unread; only a person marks it read again.
    if (next.statement !== current.statement) {
      next.reviewedByUserId = null
      next.reviewedAt = null
    }
    if (reviewed !== undefined) {
      const refusal = requirePerson(actor)
      if (refusal) return { error: refusal }
      next.reviewedByUserId = reviewed ? actor.userId : null
      next.reviewedAt = reviewed ? at : null
    }
    const changed =
      CONTENT_FIELDS.some((name) => next[name] !== current[name]) ||
      next.reviewedAt !== current.reviewedAt
    if (!changed) return { row: current }
    await tx.softwareStatementRevision.create({
      data: {
        id: generateId('softwareStatementRevision'),
        tenantId: scope.tenantId,
        statementId: current.id,
        revision: current.revision,
        content: revisionContent(current),
        note: note ?? null,
        createdByUserId: actor.userId,
        createdByExecutionId: actor.executionId,
        createdAt: at,
      },
    })
    const claimed = await tx.softwareStatement.updateMany({
      where: { id: current.id, revision: current.revision },
      data: {
        kind: next.kind,
        title: next.title,
        statement: next.statement,
        why: next.why,
        scope: next.scope,
        intent: next.intent,
        observed: next.observed,
        observedText: next.observedText,
        observedCommit: next.observedCommit,
        risk: next.risk,
        question: next.question,
        recommendedAnswer: next.recommendedAnswer,
        answeredByUserId: next.answeredByUserId,
        answeredAt: next.answeredAt,
        reviewedByUserId: next.reviewedByUserId,
        reviewedAt: next.reviewedAt,
        decisionId: next.decisionId,
        issueId: next.issueId,
        revision: current.revision + 1,
        updatedAt: at,
      },
    })
    if (claimed.count !== 1)
      return { error: getError('projects/knowledge-conflict') }
    const row = await tx.softwareStatement.findUniqueOrThrow({
      where: { id: current.id },
    })
    await recordKnowledgeEvent(tx, {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      actor,
      entityType: 'software-statement',
      entityId: row.id,
      eventType: decidedNow
        ? `software_statement.${next.intent}`
        : reviewed !== undefined
          ? 'software_statement.reviewed'
          : 'software_statement.updated',
      at,
      metadata: {
        revision: row.revision,
        intent: row.intent,
        observed: row.observed,
      },
    })
    return { row }
  })
  if ('error' in outcome && outcome.error)
    return { data: null, error: outcome.error }
  const row = (outcome as { row: StatementRow }).row
  return { data: (await serializeStatements(scope.tenantId, [row]))[0]!, error: null }
}

export async function getStatement(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  statementId: string
): Promise<ServiceResult<SoftwareStatement>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const row = await prisma.softwareStatement.findFirst({
    where: {
      id: statementId,
      tenantId: resolved.scope.tenantId,
      projectId: resolved.scope.projectId,
    },
  })
  if (!row)
    return { data: null, error: getError('projects/software-statement-not-found') }
  return {
    data: (await serializeStatements(resolved.scope.tenantId, [row]))[0]!,
    error: null,
  }
}

export async function statementHistory(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  statementId: string
) {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const statement = await prisma.softwareStatement.findFirst({
    where: { id: statementId, tenantId: scope.tenantId, projectId: scope.projectId },
    select: { id: true },
  })
  if (!statement)
    return { data: null, error: getError('projects/software-statement-not-found') }
  const revisions = await prisma.softwareStatementRevision.findMany({
    where: { tenantId: scope.tenantId, statementId },
    orderBy: { revision: 'desc' },
    take: 100,
  })
  return {
    data: revisions.map((row) => ({
      id: row.id,
      statementId: row.statementId,
      revision: row.revision,
      content: row.content as Record<string, unknown>,
      note: row.note,
      createdByUserId: row.createdByUserId,
      createdByExecutionId: row.createdByExecutionId,
      createdAt: Number(row.createdAt),
    })),
    error: null,
  }
}

export type StatementFilters = {
  entity?: string
  kind?: string
  intent?: string
  observed?: string
  q?: string
  limit?: number
  after?: string
}

export async function listStatements(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  filters: StatementFilters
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
  const rows = await prisma.softwareStatement.findMany({
    where: {
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      archivedAt: null,
      ...(entity ? { entityId: entity.id } : {}),
      ...(filters.kind ? { kind: filters.kind } : {}),
      ...(filters.intent ? { intent: filters.intent } : {}),
      ...(filters.observed ? { observed: filters.observed } : {}),
      ...(filters.q
        ? {
            OR: [
              { title: { contains: filters.q, mode: 'insensitive' as const } },
              {
                statement: { contains: filters.q, mode: 'insensitive' as const },
              },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(rows, limit, `/projects/${scope.projectId}/statements`)
  return {
    data: {
      ...page,
      data: await serializeStatements(scope.tenantId, page.data),
    },
    error: null,
  }
}

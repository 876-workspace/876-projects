import { createHash } from 'node:crypto'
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
/** Terminal results: the latest of these decides, a newer failure removes proof. */
const DECIDING = [PASSING, 'failed']
/** Binding freshness values that stop a proof from counting. */
const STALE_FRESHNESS = ['possibly-stale', 'needs-review', 'unavailable']

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'statement'

/**
 * Verified is derived, never stored: the latest Verification of this statement
 * passed (a newer failure removes it), recorded after its last change, while no bound code is stale.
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
        status: { in: DECIDING },
      },
      select: {
        subjectId: true,
        status: true,
        createdAt: true,
        verifiedAt: true,
      },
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
  // The latest result decides; on a tie a failure wins.
  const latest = new Map<string, { at: bigint; passed: boolean }>()
  for (const proof of proofs) {
    const id = proof.subjectId
    if (!id) continue
    const at = proof.verifiedAt ?? proof.createdAt
    const passed = proof.status === PASSING
    const current = latest.get(id)
    if (!current || at > current.at || (at === current.at && !passed))
      latest.set(id, { at, passed })
  }
  const verified = new Set<string>()
  for (const [id, result] of latest) {
    if (!result.passed || blocked.has(id)) continue
    if (result.at >= (changedAt.get(id) ?? 0n)) verified.add(id)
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
  actor: KnowledgeActor,
  next: { issueId: string | null; decisionId: string | null }
) {
  if (next.issueId) {
    const issue = await prisma.issue.findFirst({
      where: {
        id: next.issueId,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
      },
      select: { id: true },
    })
    if (!issue) return getError('projects/issue-not-found')
  }
  if (next.decisionId) {
    const decision = await prisma.decision.findFirst({
      where: {
        id: next.decisionId,
        tenantId: scope.tenantId,
        ...(actor.delegatedProjectId
          ? { projectId: scope.projectId }
          : { OR: [{ projectId: scope.projectId }, { projectId: null }] }),
      },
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
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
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
  const broken =
    checkRules(actor, next, null) ?? (await checkLinks(scope, actor, next))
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
    return {
      data: (await serializeStatements(scope.tenantId, [row]))[0]!,
      error: null,
    }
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
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    'write'
  )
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
      if (value !== undefined) (next as Record<string, unknown>)[name] = value
    }
    // Everything a person agreed to or read: changing any of it needs a person
    // once decided, and sends the statement back to unread. Observation fields
    // (observed, observedText, observedCommit) and the linked Issue (`issueId`,
    // the record of why it differs) stay open to agents.
    const textChanged = (
      ['statement', 'title', 'kind', 'scope', 'why'] as const
    ).some((name) => next[name] !== current[name])
    const decidedFieldChanged =
      textChanged ||
      (
        [
          'risk',
          'question',
          'recommendedAnswer',
          'decisionId',
        ] as const
      ).some((name) => next[name] !== current[name])
    // Once agreed or rejected, only a person changes its text or intent.
    if (
      (current.intent === 'agreed' || current.intent === 'rejected') &&
      (decidedFieldChanged || next.intent !== current.intent)
    ) {
      const refusal = requirePerson(actor)
      if (refusal) return { error: refusal }
    }
    const broken =
      checkRules(actor, next, current.intent) ??
      (await checkLinks(scope, actor, next))
    if (broken) return { error: broken }
    const decidedNow =
      (next.intent === 'agreed' || next.intent === 'rejected') &&
      next.intent !== current.intent
    if (decidedNow && isPerson(actor)) {
      next.answeredByUserId = actor.userId
      next.answeredAt = at
    }
    // Changing what was read sends it back to unread; only a person marks it read again.
    if (textChanged) {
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
    // Claim the revision before writing history so concurrent PATCHes fail with 409 conflict, never P2002.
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
  return {
    data: (await serializeStatements(scope.tenantId, [row]))[0]!,
    error: null,
  }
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
    return {
      data: null,
      error: getError('projects/software-statement-not-found'),
    }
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
    where: {
      id: statementId,
      tenantId: scope.tenantId,
      projectId: scope.projectId,
    },
    select: { id: true },
  })
  if (!statement)
    return {
      data: null,
      error: getError('projects/software-statement-not-found'),
    }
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
  if (
    filters.after &&
    !(await prisma.softwareStatement.findFirst({
      where: {
        id: filters.after,
        tenantId: scope.tenantId,
        projectId: scope.projectId,
        archivedAt: null,
      },
      select: { id: true },
    }))
  ) {
    return {
      data: pageOf<SoftwareStatement>(
        [],
        limit,
        `/projects/${scope.projectId}/statements`
      ),
      error: null,
    }
  }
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
                statement: {
                  contains: filters.q,
                  mode: 'insensitive' as const,
                },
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

const DEFAULT_RECOMMENDED_ANSWER = 'Confirm intended behaviour with the team.'

/** Removes rule facts and open questions now owned by SoftwareStatement (D15). */
export function stripBusinessRuleStatementFields(
  fields: Record<string, unknown>
): Record<string, unknown> {
  const {
    rule: _rule,
    status: _status,
    openQuestions: _openQuestions,
    ...rest
  } = fields
  void _rule
  void _status
  void _openQuestions
  return rest
}

/**
 * Projects an entity's statements back onto a business-rule page's structured
 * fields so SoftwareStatement is the single source of truth for rule text,
 * status and open questions (D15).
 */
export function renderBusinessRuleFieldsFromStatements(
  baseFields: Record<string, unknown>,
  statements: readonly SoftwareStatement[],
  unitKey?: string | null
): Record<string, unknown> {
  if (statements.length === 0) return baseFields
  // An entity can own many rule pages: a page renders only its own rule, the
  // statement `syncBusinessRulePageStatements` keyed from this page's unit key.
  // Open questions belong to the entity, so every page shows them.
  const ownKey = unitKey ? slug(unitKey.replace(/^business-rule:/, '')) : null
  const primary =
    (ownKey === null
      ? statements.find((row) => row.kind !== 'unknown')
      : statements.find(
          (row) => row.key === ownKey && row.kind !== 'unknown'
        )) ?? null
  // No statement of this page's own: keep the page's rule and status.
  const rest =
    ownKey !== null && !primary
      ? baseFields
      : stripBusinessRuleStatementFields(baseFields)
  const openQuestions = statements
    .filter(
      (row) =>
        row.question !== null &&
        row.question.trim().length > 0 &&
        !['agreed', 'rejected', 'retired'].includes(row.intent)
    )
    .map((row) => row.question!.trim())
  const status = primary
    ? primary.intent === 'agreed' || primary.intent === 'proposed'
      ? 'specified'
      : primary.intent === 'undecided' && primary.observed === 'matches'
        ? 'observed'
        : 'undefined'
    : undefined
  return {
    ...rest,
    ...(primary ? { rule: primary.statement, status } : {}),
    ...(openQuestions.length > 0 ? { openQuestions } : {}),
  }
}

/**
 * Moves a business-rule unit write's rule fact and open questions into
 * SoftwareStatement rows on the owning entity (D15). Never overwrites a
 * person-agreed or person-rejected statement (D02).
 */
export async function syncBusinessRulePageStatements(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    entityId: string
    unitKey: string
    title: string
    fields: Record<string, unknown>
    executionId?: string
    at: bigint
  }
): Promise<void> {
  const actor: KnowledgeActor = input.executionId
    ? {
        kind: 'agent',
        userId: null,
        executionId: input.executionId,
        delegatedProjectId: null,
      }
    : {
        kind: 'service',
        userId: null,
        executionId: null,
        delegatedProjectId: null,
      }
  const rule =
    typeof input.fields.rule === 'string' ? input.fields.rule.trim() : ''
  const rawStatus =
    typeof input.fields.status === 'string' ? input.fields.status : ''
  if (rule) {
    const ruleKey = slug(input.unitKey.replace(/^business-rule:/, ''))
    const desiredIntent = rawStatus === 'specified' ? 'proposed' : 'undecided'
    const desiredObserved = rawStatus === 'undefined' ? 'unknown' : 'matches'
    const desiredTitle = input.title.trim().slice(0, 160) || 'Business rule'
    const existing = await tx.softwareStatement.findUnique({
      where: {
        tenantId_entityId_key: {
          tenantId: input.tenantId,
          entityId: input.entityId,
          key: ruleKey,
        },
      },
    })
    if (!existing) {
      const created = await tx.softwareStatement.create({
        data: {
          id: generateId('softwareStatement'),
          tenantId: input.tenantId,
          projectId: input.projectId,
          entityId: input.entityId,
          key: ruleKey,
          kind: 'rule',
          title: desiredTitle,
          statement: rule,
          scope: 'organization',
          intent: desiredIntent,
          observed: desiredObserved,
          risk: 'low',
          createdByUserId: null,
          createdByExecutionId: actor.executionId,
          createdAt: input.at,
          updatedAt: input.at,
        },
      })
      await recordKnowledgeEvent(tx, {
        tenantId: input.tenantId,
        projectId: input.projectId,
        actor,
        entityType: 'software-statement',
        entityId: created.id,
        eventType: 'software_statement.created',
        at: input.at,
        metadata: {
          entityId: input.entityId,
          kind: created.kind,
          intent: created.intent,
        },
      })
    } else if (
      existing.intent !== 'agreed' &&
      existing.intent !== 'rejected' &&
      (existing.statement !== rule ||
        existing.title !== desiredTitle ||
        existing.intent !== desiredIntent ||
        existing.observed !== desiredObserved)
    ) {
      await tx.softwareStatementRevision.create({
        data: {
          id: generateId('softwareStatementRevision'),
          tenantId: input.tenantId,
          statementId: existing.id,
          revision: existing.revision,
          content: revisionContent(existing),
          note: `Synced from ${input.unitKey}`,
          createdByUserId: null,
          createdByExecutionId: actor.executionId,
          createdAt: input.at,
        },
      })
      const textChanged = existing.statement !== rule
      const updated = await tx.softwareStatement.update({
        where: { id: existing.id },
        data: {
          title: desiredTitle,
          statement: rule,
          intent: desiredIntent,
          observed:
            existing.observed === 'differs'
              ? existing.observed
              : desiredObserved,
          ...(textChanged ? { reviewedByUserId: null, reviewedAt: null } : {}),
          revision: existing.revision + 1,
          updatedAt: input.at,
        },
      })
      await recordKnowledgeEvent(tx, {
        tenantId: input.tenantId,
        projectId: input.projectId,
        actor,
        entityType: 'software-statement',
        entityId: updated.id,
        eventType: 'software_statement.updated',
        at: input.at,
        metadata: {
          revision: updated.revision,
          intent: updated.intent,
          observed: updated.observed,
        },
      })
    }
  }

  if (Array.isArray(input.fields.openQuestions)) {
    for (const raw of input.fields.openQuestions) {
      const question = typeof raw === 'string' ? raw.trim() : ''
      if (!question || question.toLowerCase() === 'none') continue
      const questionKey = `q-${createHash('sha256').update(question).digest('hex').slice(0, 12)}`
      const existing = await tx.softwareStatement.findUnique({
        where: {
          tenantId_entityId_key: {
            tenantId: input.tenantId,
            entityId: input.entityId,
            key: questionKey,
          },
        },
      })
      if (existing) continue
      const created = await tx.softwareStatement.create({
        data: {
          id: generateId('softwareStatement'),
          tenantId: input.tenantId,
          projectId: input.projectId,
          entityId: input.entityId,
          key: questionKey,
          kind: 'unknown',
          title: question.slice(0, 160),
          statement: question,
          scope: 'organization',
          intent: 'undecided',
          observed: 'unknown',
          risk: 'low',
          question,
          recommendedAnswer: DEFAULT_RECOMMENDED_ANSWER,
          createdByUserId: null,
          createdByExecutionId: actor.executionId,
          createdAt: input.at,
          updatedAt: input.at,
        },
      })
      await recordKnowledgeEvent(tx, {
        tenantId: input.tenantId,
        projectId: input.projectId,
        actor,
        entityType: 'software-statement',
        entityId: created.id,
        eventType: 'software_statement.created',
        at: input.at,
        metadata: {
          entityId: input.entityId,
          kind: created.kind,
          intent: created.intent,
        },
      })
    }
  }
}

/** Bounded serialized statements (with derived four facts) for a set of entities. */
export async function listEntityStatements(
  tenantId: string,
  projectId: string,
  entityIds: readonly string[],
  limit = 50
): Promise<SoftwareStatement[]> {
  if (entityIds.length === 0) return []
  const rows = await prisma.softwareStatement.findMany({
    where: {
      tenantId,
      projectId,
      entityId: { in: [...new Set(entityIds)] },
      archivedAt: null,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
  return serializeStatements(tenantId, rows)
}

/** Bounded undecided statements or open-question statements for a project or entity set. */
export function listUndecidedStatements(
  tenantId: string,
  projectId: string,
  options: { entityIds?: readonly string[]; limit?: number } = {}
) {
  if (options.entityIds && options.entityIds.length === 0)
    return Promise.resolve([])
  return prisma.softwareStatement.findMany({
    where: {
      tenantId,
      projectId,
      archivedAt: null,
      ...(options.entityIds
        ? { entityId: { in: [...new Set(options.entityIds)] } }
        : {}),
      OR: [
        { intent: 'undecided' },
        {
          question: { not: null },
          intent: { notIn: ['agreed', 'rejected', 'retired'] },
        },
      ],
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: options.limit ?? 200,
  })
}

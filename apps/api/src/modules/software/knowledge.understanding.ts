import type {
  BehaviourChange,
  EntityUnderstanding,
} from '@876/projects/contracts'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import {
  hiddenProjectIds,
  resolveEntity,
  resolveProjectScope,
  type KnowledgeActor,
} from './knowledge.actor.js'
import { serializeBehaviourChange } from '../behaviour/behaviour.service.js'
import {
  lifecycleOf,
  serializeExample,
  serializeSetting,
} from './knowledge.parts.js'
import {
  serializeStatements,
  verifiedStatementIds,
} from './knowledge.statements.js'

const STATEMENT_CAP = 100
const EXAMPLE_CAP = 50
const RELATION_CAP = 50
const DECISION_CAP = 20
const ISSUE_CAP = 20
const PAGE_CAP = 20
const CHANGE_CAP = 20

/**
 * One derived read model per entity: what was agreed, what the code does, what
 * is proven and what a person has read, with the records around it. Bounded,
 * and every list leaves out what the caller may not read.
 */
export async function entityUnderstanding(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  entityRef: string
): Promise<ServiceResult<EntityUnderstanding>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope
  const entity = await resolveEntity(prisma, scope, entityRef)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const tenantId = scope.tenantId
  const hidden = await hiddenProjectIds(tenantId, actor)
  const visibleEnd = actor.delegatedProjectId
    ? { projectId: actor.delegatedProjectId }
    : { project: { id: { notIn: hidden } } }
  const visibleRecordProject = actor.delegatedProjectId
    ? { projectId: actor.delegatedProjectId }
    : hidden.length > 0
      ? { OR: [{ projectId: null }, { projectId: { notIn: hidden } }] }
      : {}

  const [
    statementRows,
    exampleRows,
    settingRow,
    lifecycle,
    outgoing,
    incoming,
    references,
    linkedIssues,
    pageRows,
    changeRows,
    counts,
  ] = await Promise.all([
    prisma.softwareStatement.findMany({
      where: { tenantId, entityId: entity.id, archivedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: STATEMENT_CAP + 1,
    }),
    prisma.softwareExample.findMany({
      where: { tenantId, entityId: entity.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: EXAMPLE_CAP + 1,
    }),
    prisma.softwareSetting.findUnique({
      where: { tenantId_entityId: { tenantId, entityId: entity.id } },
    }),
    lifecycleOf(tenantId, scope.projectId, entity.id),
    prisma.softwareEntityRelation.findMany({
      where: { tenantId, fromEntityId: entity.id, toEntity: visibleEnd },
      include: { toEntity: { select: { id: true, key: true, name: true } } },
      orderBy: { createdAt: 'asc' },
      take: RELATION_CAP,
    }),
    prisma.softwareEntityRelation.findMany({
      where: { tenantId, toEntityId: entity.id, fromEntity: visibleEnd },
      include: { fromEntity: { select: { id: true, key: true, name: true } } },
      orderBy: { createdAt: 'asc' },
      take: RELATION_CAP,
    }),
    prisma.decisionReference.findMany({
      where: {
        tenantId,
        targetType: 'software-entity',
        targetId: entity.id,
      },
      select: { decisionId: true },
      take: DECISION_CAP,
    }),
    prisma.softwareEntityLink.findMany({
      where: { tenantId, entityId: entity.id, subjectType: 'issue' },
      select: { subjectId: true },
      take: ISSUE_CAP,
    }),
    prisma.docsPage.findMany({
      where: {
        tenantId,
        projectId: scope.projectId,
        entityId: entity.id,
        archivedAt: null,
      },
      select: { id: true, title: true, unitKey: true },
      orderBy: { id: 'asc' },
      take: PAGE_CAP,
    }),
    prisma.behaviourChange.findMany({
      where: { tenantId, entityId: entity.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: CHANGE_CAP,
    }),
    prisma.softwareStatement.groupBy({
      by: ['intent', 'observed'],
      where: { tenantId, entityId: entity.id, archivedAt: null },
      _count: { _all: true },
    }),
  ])

  const statements = await serializeStatements(
    tenantId,
    statementRows.slice(0, STATEMENT_CAP)
  )
  const decisionIds = [
    ...new Set([
      ...references.map((row) => row.decisionId),
      ...statementRows.flatMap((row) =>
        row.decisionId ? [row.decisionId] : []
      ),
    ]),
  ].slice(0, DECISION_CAP)
  const issueIds = [
    ...new Set([
      ...linkedIssues.map((row) => row.subjectId),
      ...statementRows.flatMap((row) => (row.issueId ? [row.issueId] : [])),
    ]),
  ].slice(0, ISSUE_CAP)
  const [decisionRows, issueRows] = await Promise.all([
    decisionIds.length > 0
      ? prisma.decision.findMany({
          where: { tenantId, id: { in: decisionIds }, ...visibleRecordProject },
          select: { id: true, title: true, status: true, number: true },
        })
      : [],
    issueIds.length > 0
      ? prisma.issue.findMany({
          where: { tenantId, id: { in: issueIds }, ...visibleRecordProject },
          select: { id: true, identifier: true, title: true },
        })
      : [],
  ])

  const total = counts.reduce((sum, row) => sum + row._count._all, 0)
  const countWhere = (match: (row: (typeof counts)[number]) => boolean) =>
    counts.filter(match).reduce((sum, row) => sum + row._count._all, 0)
  // The list is capped, the coverage is not: past the cap, count `verified`
  // and `reviewed` over every statement of the entity, not the first page.
  let proven = statements.filter((row) => row.facts.verified).length
  let reviewed = statements.filter((row) => row.facts.reviewed).length
  if (statementRows.length > STATEMENT_CAP) {
    const all = await prisma.softwareStatement.findMany({
      where: { tenantId, entityId: entity.id, archivedAt: null },
      select: { id: true, updatedAt: true, reviewedAt: true },
    })
    proven = (await verifiedStatementIds(tenantId, all)).size
    reviewed = all.filter((row) => row.reviewedAt !== null).length
  }

  return {
    data: {
      object: 'projects.entity-understanding',
      entityId: entity.id,
      statements,
      examples: exampleRows.slice(0, EXAMPLE_CAP).map(serializeExample),
      setting: settingRow ? serializeSetting(settingRow) : null,
      lifecycle,
      relations: [
        ...outgoing.map((row) => ({
          id: row.id,
          type: row.type,
          confidence: row.confidence,
          direction: 'out' as const,
          entityId: row.toEntity.id,
          entityKey: row.toEntity.key,
          entityName: row.toEntity.name,
        })),
        ...incoming.map((row) => ({
          id: row.id,
          type: row.type,
          confidence: row.confidence,
          direction: 'in' as const,
          entityId: row.fromEntity.id,
          entityKey: row.fromEntity.key,
          entityName: row.fromEntity.name,
        })),
      ],
      decisions: decisionRows.map((row) => ({
        id: row.id,
        displayId:
          row.number === null
            ? null
            : formatProjectDecisionNumber(row.number),
        title: row.title,
        status: row.status,
      })),
      issues: issueRows,
      pages: pageRows,
      changes: changeRows.map((row): BehaviourChange =>
        serializeBehaviourChange(row)
      ),
      coverage: {
        statements: total,
        agreed: countWhere((row) => row.intent === 'agreed'),
        verified: proven,
        reviewed,
        differs: countWhere((row) => row.observed === 'differs'),
        undecided: countWhere((row) => row.intent === 'undecided'),
      },
      truncated:
        statementRows.length > STATEMENT_CAP ||
        exampleRows.length > EXAMPLE_CAP ||
        outgoing.length >= RELATION_CAP ||
        incoming.length >= RELATION_CAP,
    },
    error: null,
  }
}

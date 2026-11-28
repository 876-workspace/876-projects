import {
  behaviourPlanCheckResultSchema,
  type BehaviourCategory,
  type BehaviourPlanCheckInput,
  type BehaviourPlanCheckResult,
  type KnowledgeRisk,
  type SoftwareStatement,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  recordKnowledgeEvent,
  resolveProjectScope,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import { serializeStatements } from '../software/knowledge.statements.js'
import { parseBehaviourChangeSection } from './behaviour.plan-parser.js'
import {
  RISK_RANK,
  evaluateBehaviourRiskFloor,
  maxRisk,
  parseRisk,
} from './behaviour.risk.js'
import { findBoundEntitiesForPaths } from './behaviour.service.js'

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'planned-change'

function normalizeRef(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Item 0 (before coding): checks whether a plan or Brief that touches a module
 * with agreed rules carries a short "Behaviour change" list (added, changed,
 * removed, unchanged on purpose). Risky lines are flagged for the owner's
 * questions; when `createQuestions` is true, they are recorded as `proposed`
 * statements with a recommended answer so work continues unblocked.
 */
export async function evaluatePreCodingBehaviourPlan(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: BehaviourPlanCheckInput
): Promise<ServiceResult<BehaviourPlanCheckResult>> {
  const resolved = await resolveProjectScope(
    organizationId,
    projectRef,
    actor,
    input.createQuestions ? 'write' : 'read'
  )
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope

  const byPath = await findBoundEntitiesForPaths(
    scope.tenantId,
    scope.projectId,
    input.scopePaths ?? []
  )
  const entityMap = new Map(byPath.map((entity) => [entity.id, entity]))

  if (input.entityRefs?.length) {
    const explicitRows =
      (await prisma.softwareEntity?.findMany?.({
        where: {
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          archivedAt: null,
          OR: [
            { id: { in: input.entityRefs } },
            { key: { in: input.entityRefs } },
            { slug: { in: input.entityRefs } },
          ],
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
      })) ?? []
    const missingBindingEntityIds = explicitRows
      .filter((row) => !entityMap.has(row.id))
      .map((row) => row.id)
    const explicitBindingLinks =
      missingBindingEntityIds.length > 0
        ? (await prisma.softwareBindingLink?.findMany?.({
            where: {
              tenantId: scope.tenantId,
              projectId: scope.projectId,
              ownerType: 'software-entity',
              ownerId: { in: missingBindingEntityIds },
            },
            include: { binding: { select: { locator: true } } },
            take: 500,
          })) ?? []
        : []
    const bindingPathsByEntity = new Map<string, string[]>()
    for (const link of explicitBindingLinks) {
      const locator = link.binding?.locator
      if (!locator) continue
      const list = bindingPathsByEntity.get(link.ownerId) ?? []
      list.push(locator)
      bindingPathsByEntity.set(link.ownerId, list)
    }
    for (const row of explicitRows) {
      if (!entityMap.has(row.id)) {
        entityMap.set(row.id, {
          ...row,
          matchedPaths: [],
          bindingPaths: bindingPathsByEntity.get(row.id) ?? [],
        })
      }
    }
  }

  const touchedEntities = [...entityMap.values()]
  const touchedIds = touchedEntities.map((entity) => entity.id)
  const statements =
    touchedIds.length > 0
      ? (await prisma.softwareStatement?.findMany?.({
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
          },
        })) ?? []
      : []

  const statementsByEntity = new Map<string, typeof statements>()
  for (const stmt of statements) {
    const list = statementsByEntity.get(stmt.entityId) ?? []
    list.push(stmt)
    statementsByEntity.set(stmt.entityId, list)
  }

  const modulesWithAgreedRules = touchedEntities
    .map((entity) => ({
      entityId: entity.id,
      entityKey: entity.key,
      entityName: entity.name,
      agreedRuleCount: (statementsByEntity.get(entity.id) ?? []).filter(
        (stmt) => stmt.intent === 'agreed'
      ).length,
    }))
    .filter((entry) => entry.agreedRuleCount > 0)

  const parsedSection = parseBehaviourChangeSection(input.markdown)
  const parsedLines = parsedSection ?? []

  if (modulesWithAgreedRules.length === 0) {
    return {
      data: behaviourPlanCheckResultSchema.parse({
        object: 'projects.behaviour-plan-check',
        status: 'no-agreed-rules',
        blocksMerge: false,
        message: 'No touched module has agreed rules yet.',
        modulesWithAgreedRules: [],
        plannedChanges: [],
        createdQuestions: [],
      }),
      error: null,
    }
  }

  if (parsedSection === null || parsedLines.length === 0) {
    return {
      data: behaviourPlanCheckResultSchema.parse({
        object: 'projects.behaviour-plan-check',
        status: 'missing-list',
        blocksMerge: false,
        message: `Add a short "Behaviour change" section (added, changed, removed, unchanged on purpose) covering: ${modulesWithAgreedRules.map((m) => m.entityName).join(', ')}.`,
        modulesWithAgreedRules,
        plannedChanges: [],
        createdQuestions: [],
      }),
      error: null,
    }
  }

  const findTargetEntity = (entityRef: string | null) => {
    if (entityRef) {
      const target = normalizeRef(entityRef)
      const hit = touchedEntities.find(
        (entity) =>
          normalizeRef(entity.id) === target ||
          normalizeRef(entity.key) === target ||
          normalizeRef(entity.slug ?? '') === target ||
          normalizeRef(entity.name) === target
      )
      if (hit) return hit
    }
    return touchedEntities.length === 1 ? touchedEntities[0]! : null
  }

  const evaluatedLines: BehaviourPlanCheckResult['plannedChanges'] = []
  const createdQuestionRows: Parameters<typeof serializeStatements>[1][number][] =
    []

  for (const line of parsedLines) {
    const entity = findTargetEntity(line.entityRef)
    const entityStmts = entity ? statementsByEntity.get(entity.id) ?? [] : []
    let highestRisk: KnowledgeRisk | null = null
    let hasPermOrCustomer = false
    for (const stmt of entityStmts) {
      highestRisk = maxRisk(highestRisk, parseRisk(stmt.risk))
      if (stmt.kind === 'permission' || stmt.scope === 'customer') {
        hasPermOrCustomer = true
      }
    }

    if (line.kind === 'unchanged') {
      evaluatedLines.push({
        ...line,
        entityId: entity?.id ?? null,
        entityName: entity?.name ?? null,
        risk: 'low',
        alwaysForReview: false,
        reasons: [],
        needsOwnerQuestion: false,
      })
      continue
    }

    const floor = evaluateBehaviourRiskFloor({
      entity,
      entityPaths: entity
        ? [...entity.bindingPaths, ...entity.matchedPaths]
        : [],
      entityHighestStatementRisk: highestRisk,
      entityHasPermissionOrCustomerStatement: hasPermOrCustomer,
      category: line.kind as BehaviourCategory,
      summary: line.summary,
      after: line.recommendedAnswer,
    })
    const needsOwnerQuestion =
      floor.alwaysForReview || RISK_RANK[floor.minRisk] >= RISK_RANK.high

    evaluatedLines.push({
      ...line,
      entityId: entity?.id ?? null,
      entityName: entity?.name ?? null,
      risk: floor.minRisk,
      alwaysForReview: floor.alwaysForReview,
      reasons: floor.reasons,
      needsOwnerQuestion,
    })

    if (input.createQuestions && needsOwnerQuestion && entity) {
      const key = `plan-${slug(line.summary)}`
      const existing = await prisma.softwareStatement.findFirst({
        where: {
          tenantId: scope.tenantId,
          projectId: scope.projectId,
          entityId: entity.id,
          key,
        },
        select: { id: true },
      })
      if (!existing) {
        const at = toDbUnixSeconds(nowUnixSeconds())
        const recommended = line.recommendedAnswer?.trim() || line.summary
        const created = await prisma.$transaction(async (tx) => {
          const row = await tx.softwareStatement.create({
            data: {
              id: generateId('softwareStatement'),
              tenantId: scope.tenantId,
              projectId: scope.projectId,
              entityId: entity.id,
              key,
              kind: 'rule',
              title: line.summary.slice(0, 160),
              statement: recommended,
              why: 'Proposed from plan Behaviour change list; work continues on the recommended answer.',
              scope: floor.reasons.includes('customer-visible')
                ? 'customer'
                : 'organization',
              intent: 'proposed',
              observed: 'unknown',
              risk: floor.minRisk,
              question: `Confirm planned ${line.kind} behaviour: ${line.summary}`.slice(
                0,
                500
              ),
              recommendedAnswer: recommended,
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
            entityId: row.id,
            eventType: 'software_statement.proposed_from_plan',
            at,
            metadata: {
              entityId: entity.id,
              risk: row.risk,
              kind: line.kind,
            },
          })
          return row
        })
        createdQuestionRows.push(created)
      }
    }
  }

  const createdQuestions: SoftwareStatement[] =
    createdQuestionRows.length > 0
      ? await serializeStatements(scope.tenantId, createdQuestionRows)
      : []

  const riskyCount = evaluatedLines.filter(
    (entry) => entry.needsOwnerQuestion
  ).length

  return {
    data: behaviourPlanCheckResultSchema.parse({
      object: 'projects.behaviour-plan-check',
      status: 'ok',
      blocksMerge: false,
      message:
        riskyCount > 0
          ? `Behaviour change list found with ${riskyCount} risky line(s) queued for the owner while work continues on the recommended answer.`
          : 'Behaviour change list found.',
      modulesWithAgreedRules,
      plannedChanges: evaluatedLines,
      createdQuestions,
    }),
    error: null,
  }
}

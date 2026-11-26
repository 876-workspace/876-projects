import {
  normalizeRepositoryPath,
  prBehaviourCheckResultSchema,
  type PrAffectedPage,
  type PrAffectedRule,
  type PrBehaviourCheckInput,
  type PrBehaviourCheckResult,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { ServiceResult } from '../../http/result.js'
import { listAnchoredInternalDocsPages } from '../docs/index.js'
import {
  resolveProjectScope,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import { verifiedStatementIds } from '../software/index.js'
import { parseRisk } from './behaviour.risk.js'
import {
  checkBehaviourChanges,
  findBoundEntitiesForPaths,
  pathMatchesBindingLocator,
} from './behaviour.service.js'

function extractAnchorPaths(anchors: unknown): string[] {
  if (!Array.isArray(anchors)) return []
  return anchors.flatMap((anchor) =>
    typeof anchor === 'object' &&
    anchor !== null &&
    'path' in anchor &&
    typeof anchor.path === 'string'
      ? [anchor.path]
      : []
  )
}

/**
 * Item 0b: Pull request check listing rules and Docs pages whose bound files
 * changed (reusing SoftwareBindingLink and DocsPage.sourceAnchors semantics
 * from `software.reconcile.ts` and `docs.reconcile.ts`).
 *
 * Reporting only — NEVER blocks a merge, EXCEPT when a test of an agreed
 * critical rule is failing.
 */
export async function evaluatePullRequestBehaviourCheck(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef: string,
  input: PrBehaviourCheckInput
): Promise<ServiceResult<PrBehaviourCheckResult>> {
  const resolved = await resolveProjectScope(organizationId, projectRef, actor)
  if (resolved.error) return { data: null, error: resolved.error }
  const scope = resolved.scope

  const normalizedPaths = [
    ...new Set(
      (input.paths ?? [])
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

  const [affectedEntities, statementBindingLinks, docsPages, behaviourCheck] =
    await Promise.all([
      findBoundEntitiesForPaths(
        scope.tenantId,
        scope.projectId,
        normalizedPaths,
        input.repositoryId
      ),
      normalizedPaths.length > 0
        ? prisma.softwareBindingLink?.findMany?.({
            where: {
              tenantId: scope.tenantId,
              projectId: scope.projectId,
              ownerType: 'statement',
              ...(input.repositoryId
                ? { binding: { repositoryId: input.repositoryId } }
                : {}),
            },
            include: { binding: { select: { locator: true } } },
            take: 1000,
          }) ?? []
        : [],
      listAnchoredInternalDocsPages(scope.tenantId, scope.projectId, 500),
      checkBehaviourChanges(actor, organizationId, projectRef, {
        paths: normalizedPaths,
        repositoryId: input.repositoryId,
        runId: input.runId,
        issueId: input.issueId,
        pullRequest: input.pullRequest,
        planMarkdown: input.planMarkdown,
        declaredNoBehaviourChange: input.declaredNoBehaviourChange,
        noBehaviourChangeReason: input.noBehaviourChangeReason,
      }),
    ])
  if (behaviourCheck.error) return { data: null, error: behaviourCheck.error }

  // Direct statement bindings whose bound files changed.
  const directStatementPaths = new Map<string, Set<string>>()
  for (const link of statementBindingLinks) {
    const locator = link.binding?.locator
    if (!locator) continue
    for (const changedPath of normalizedPaths) {
      if (pathMatchesBindingLocator(changedPath, locator)) {
        const set = directStatementPaths.get(link.ownerId) ?? new Set<string>()
        set.add(changedPath)
        directStatementPaths.set(link.ownerId, set)
      }
    }
  }

  const affectedEntityIds = affectedEntities.map((entity) => entity.id)
  const affectedEntityById = new Map(
    affectedEntities.map((entity) => [entity.id, entity])
  )
  const directStatementIds = [...directStatementPaths.keys()]

  const statementRows =
    affectedEntityIds.length > 0 || directStatementIds.length > 0
      ? (await prisma.softwareStatement?.findMany?.({
          where: {
            tenantId: scope.tenantId,
            projectId: scope.projectId,
            archivedAt: null,
            OR: [
              ...(affectedEntityIds.length > 0
                ? [{ entityId: { in: affectedEntityIds } }]
                : []),
              ...(directStatementIds.length > 0
                ? [{ id: { in: directStatementIds } }]
                : []),
            ],
          },
          select: {
            id: true,
            entityId: true,
            key: true,
            title: true,
            intent: true,
            risk: true,
            updatedAt: true,
          },
          orderBy: [{ key: 'asc' }, { id: 'asc' }],
          take: 250,
        })) ?? []
      : []

  // Resolve any entities referenced by directly-bound statements not already loaded.
  const missingEntityIds = [
    ...new Set(
      statementRows
        .map((row) => row.entityId)
        .filter((id) => !affectedEntityById.has(id))
    ),
  ]
  const extraEntities =
    missingEntityIds.length > 0
      ? (await prisma.softwareEntity?.findMany?.({
          where: {
            tenantId: scope.tenantId,
            projectId: scope.projectId,
            id: { in: missingEntityIds },
          },
          select: { id: true, key: true, name: true },
        })) ?? []
      : []
  const entityNameById = new Map<string, { key: string; name: string }>([
    ...affectedEntities.map((e) => [e.id, { key: e.key, name: e.name }] as const),
    ...extraEntities.map((e) => [e.id, { key: e.key, name: e.name }] as const),
  ])

  const statementIds = statementRows.map((row) => row.id)
  const [verifiedSet, storedVerifications] = await Promise.all([
    verifiedStatementIds(scope.tenantId, statementRows),
    statementIds.length > 0
      ? prisma.verification?.findMany?.({
          where: {
            tenantId: scope.tenantId,
            subjectType: 'statement',
            subjectId: { in: statementIds },
            status: { in: ['passed', 'failed'] },
          },
          select: {
            subjectId: true,
            name: true,
            status: true,
            verifiedAt: true,
            createdAt: true,
          },
        }) ?? []
      : [],
  ])

  const latestStoredByStatement = new Map<
    string,
    { at: bigint; status: 'passed' | 'failed'; names: Set<string> }
  >()
  for (const proof of storedVerifications) {
    if (!proof.subjectId) continue
    const at = proof.verifiedAt ?? proof.createdAt
    const status = proof.status === 'passed' ? 'passed' : 'failed'
    const current = latestStoredByStatement.get(proof.subjectId)
    if (!current) {
      latestStoredByStatement.set(proof.subjectId, {
        at,
        status,
        names: new Set(proof.name ? [proof.name] : []),
      })
    } else {
      if (proof.name) current.names.add(proof.name)
      if (at > current.at || (at === current.at && status === 'failed')) {
        current.at = at
        current.status = status
      }
    }
  }

  const prTests = input.testResults ?? []
  const affectedRules: PrAffectedRule[] = statementRows.map((stmt) => {
    const entity = entityNameById.get(stmt.entityId) ?? {
      key: stmt.entityId,
      name: stmt.entityId,
    }
    const matched = new Set<string>([
      ...(directStatementPaths.get(stmt.id) ?? []),
      ...(affectedEntityById.get(stmt.entityId)?.matchedPaths ?? []),
    ])
    const stored = latestStoredByStatement.get(stmt.id)
    const matchingPrTests = prTests.filter(
      (result) =>
        (result.statementId && result.statementId === stmt.id) ||
        (result.statementKey && result.statementKey === stmt.key) ||
        (result.name && stored?.names.has(result.name))
    )

    let testStatus: PrAffectedRule['testStatus'] = 'untested'
    if (matchingPrTests.some((t) => t.status === 'failed')) {
      testStatus = 'failed'
    } else if (matchingPrTests.some((t) => t.status === 'passed')) {
      testStatus = 'passed'
    } else if (stored?.status === 'failed') {
      testStatus = 'failed'
    } else if (verifiedSet.has(stmt.id)) {
      testStatus = 'passed'
    }

    const risk = parseRisk(stmt.risk)
    // Item 0b: ONLY a failing test of an agreed critical rule blocks merge.
    const blocksMerge =
      stmt.intent === 'agreed' && risk === 'critical' && testStatus === 'failed'

    return {
      statementId: stmt.id,
      entityId: stmt.entityId,
      entityKey: entity.key,
      entityName: entity.name,
      key: stmt.key,
      title: stmt.title,
      intent: stmt.intent as PrAffectedRule['intent'],
      risk,
      verified: verifiedSet.has(stmt.id),
      testStatus,
      blocksMerge,
      matchedPaths: [...matched],
    }
  })

  const failingCriticalAgreedRules = affectedRules.filter(
    (rule) => rule.blocksMerge
  )

  // Affected Docs pages whose sourceAnchors match changed paths (or bound entity).
  const affectedEntityIdSet = new Set(affectedEntityIds)
  const affectedPages: PrAffectedPage[] = []
  for (const page of docsPages) {
    const anchorPaths = extractAnchorPaths(page.sourceAnchors)
    const matched = new Set<string>()
    for (const anchor of anchorPaths) {
      for (const changedPath of normalizedPaths) {
        if (pathMatchesBindingLocator(changedPath, anchor)) {
          matched.add(changedPath)
        }
      }
    }
    const entityHit =
      page.entityId !== null && affectedEntityIdSet.has(page.entityId)
    if (matched.size === 0 && !entityHit) continue
    if (entityHit && matched.size === 0) {
      for (const path of affectedEntityById.get(page.entityId!)?.matchedPaths ??
        []) {
        matched.add(path)
      }
    }
    affectedPages.push({
      pageId: page.id,
      key: page.key,
      unitKey: page.unitKey,
      title: page.title,
      unitStatus: page.unitStatus,
      matchedPaths: [...matched],
    })
  }

  const checkData = behaviourCheck.data
  const blocksMerge = failingCriticalAgreedRules.length > 0
  const lines: string[] = []
  lines.push(
    blocksMerge
      ? `Blocked: ${failingCriticalAgreedRules.length} agreed critical rule test(s) failing.`
      : 'Report only (does not block merge).'
  )
  if (failingCriticalAgreedRules.length > 0) {
    lines.push('### Failing agreed critical rules')
    for (const rule of failingCriticalAgreedRules) {
      lines.push(`- ${rule.entityName}: ${rule.title} (${rule.key})`)
    }
  }
  if (affectedRules.length > 0) {
    lines.push(`### Rules whose bound files changed (${affectedRules.length})`)
    for (const rule of affectedRules) {
      lines.push(
        `- ${rule.entityName}: ${rule.title} [${rule.intent}, ${rule.risk}, test: ${rule.testStatus}]`
      )
    }
  }
  if (affectedPages.length > 0) {
    lines.push(`### Docs pages whose bound files changed (${affectedPages.length})`)
    for (const page of affectedPages) {
      lines.push(`- ${page.title} (${page.unitKey ?? page.key})`)
    }
  }
  if (checkData?.status === 'needs-behaviour-change') {
    lines.push(`### Behaviour change check\n- ${checkData.message}`)
  }
  if (checkData && checkData.unexpectedChanges.length > 0) {
    lines.push('### Unexpected behaviour changes')
    for (const extra of checkData.unexpectedChanges) {
      lines.push(`- ${extra.summary} (${extra.reason})`)
    }
  }

  return {
    data: prBehaviourCheckResultSchema.parse({
      object: 'projects.pr-behaviour-check',
      conclusion: blocksMerge ? 'blocked' : 'report',
      blocksMerge,
      affectedEntities: affectedEntities.map((entity) => ({
        id: entity.id,
        key: entity.key,
        name: entity.name,
        matchedPaths: entity.matchedPaths,
      })),
      affectedRules,
      affectedPages,
      failingCriticalAgreedRules,
      behaviourChangesRecorded: checkData?.recordedChanges.length ?? 0,
      needsBehaviourChangeNote:
        checkData?.status === 'needs-behaviour-change',
      unexpectedChanges: checkData?.unexpectedChanges ?? [],
      summaryMarkdown: lines.join('\n'),
    }),
    error: null,
  }
}

import {
  dailyReviewDeferResultSchema,
  dailyReviewSchema,
  type DailyReview,
  type DailyReviewChange,
  type DailyReviewDeferResult,
  type DailyReviewDiffers,
  type DailyReviewLink,
  type DailyReviewModuleGroup,
  type DailyReviewQuestion,
  type DailyReviewUnreadKind,
} from '@876/projects/contracts'
import type { TeamFlag } from '@876/projects/teams'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'

import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  getPageReadsSummary,
  listRecentInternalDocsPages,
} from '../docs/index.js'
import { listPlanRevisionBodies } from '../plans/index.js'
import {
  canReadProject,
  hiddenProjectIds,
  isPerson,
  recordKnowledgeEvent,
  requirePerson,
  resolveProjectScope,
  resolveTenantId,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import { verifiedStatementIds } from '../software/index.js'
import { listOpenMergeCloseout } from '../development-links/development-links.closeout.js'
import {
  ensureDirectoryIdentity,
  isEffectiveAdmin,
  readableTeamIdsFor,
} from '../software/project-access.js'
import { resolveTeamFlags } from '../../platform/team-identity.js'
import {
  comparePlannedAndRecordedChanges,
  parseBehaviourChangeSection,
} from './behaviour.plan-parser.js'
import {
  ALWAYS_FOR_REVIEW_DOMAINS,
  RISK_RANK,
  evaluateBehaviourRiskFloor,
  parseRisk,
} from './behaviour.risk.js'

const log = getLogger('daily-review')

export const MAX_DAILY_QUESTIONS = 5
export const MAX_WORTH_READING = 3
const DEFAULT_UNREAD_WINDOW_DAYS = 30
const SECONDS_PER_DAY = 86_400

export type UtcDateWindow = {
  date: string
  startAt: number
  endAt: number
  dayNumber: number
}

export function formatUtcDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

export function parseUtcDateWindow(
  dateInput?: string,
  fallbackUnixSeconds: number = nowUnixSeconds()
):
  | { window: UtcDateWindow; error: null }
  | { window: null; error: ProjectsError } {
  const date = dateInput?.trim() || formatUtcDate(fallbackUnixSeconds)
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) {
    return {
      window: null,
      error: getError('projects/invalid-request', {
        param: 'date',
        description: 'Use YYYY-MM-DD format for the review date.',
      }),
    }
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    Number.isNaN(ms) ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return {
      window: null,
      error: getError('projects/invalid-request', {
        param: 'date',
        description: 'Date must be a valid calendar day.',
      }),
    }
  }
  const startAt = Math.floor(ms / 1000)
  return {
    window: {
      date,
      startAt,
      endAt: startAt + SECONDS_PER_DAY - 1,
      dayNumber: Math.floor(startAt / SECONDS_PER_DAY),
    },
    error: null,
  }
}

async function resolveVisibleProjects(
  actor: KnowledgeActor,
  organizationId: string,
  projectRef?: string
): Promise<
  | {
      tenantId: string
      selectedProject: { id: string; key: string; name: string } | null
      projects: Array<{ id: string; key: string; name: string }>
      error: null
    }
  | {
      tenantId: null
      selectedProject: null
      projects: []
      error: ProjectsError
    }
> {
  const scopedActor: KnowledgeActor = {
    ...actor,
    organizationId: actor.organizationId ?? organizationId,
  }
  if (projectRef) {
    const scope = await resolveProjectScope(
      organizationId,
      projectRef,
      scopedActor,
      'read'
    )
    if (scope.error) {
      return {
        tenantId: null,
        selectedProject: null,
        projects: [],
        error: scope.error,
      }
    }
    const project = await prisma.project.findFirst({
      where: { id: scope.scope.projectId, tenantId: scope.scope.tenantId },
      select: { id: true, key: true, name: true },
    })
    if (!project) {
      return {
        tenantId: null,
        selectedProject: null,
        projects: [],
        error: getError('projects/project-not-found'),
      }
    }
    return {
      tenantId: scope.scope.tenantId,
      selectedProject: project,
      projects: [project],
      error: null,
    }
  }

  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) {
    return {
      tenantId: null,
      selectedProject: null,
      projects: [],
      error: tenant.error,
    }
  }
  const hidden = await hiddenProjectIds(tenant.tenantId, scopedActor)
  const visible = await prisma.project.findMany({
    where: {
      tenantId: tenant.tenantId,
      archivedAt: null,
      ...(hidden.length > 0 ? { id: { notIn: hidden } } : {}),
    },
    select: { id: true, key: true, name: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 100,
  })
  return {
    tenantId: tenant.tenantId,
    selectedProject: null,
    projects: visible,
    error: null,
  }
}

async function reviewMergeCloseout(
  actor: KnowledgeActor,
  organizationId: string,
  tenantId: string,
  readableProjectIds: string[],
  through: number
) {
  if (!isPerson(actor) || actor.denied) return undefined
  try {
    const viewer = await ensureDirectoryIdentity(tenantId, {
      ...actor,
      organizationId,
    })
    if (viewer.denied) return undefined
    const [readableTeamIds, flags] = await Promise.all([
      readableTeamIdsFor(viewer),
      isEffectiveAdmin(viewer)
        ? new Set<TeamFlag>()
        : resolveTeamFlags(organizationId),
    ])
    const result = await listOpenMergeCloseout(
      tenantId,
      {
        readableProjectIds,
        readableTeamIds,
        requireTeam: flags.has('projects_issue_team_required'),
      },
      through
    )
    return { ...result, available: true as const }
  } catch {
    log.warn({ msg: 'Merge closeout evidence unavailable for daily review' })
    return { items: [], more: false, available: false as const }
  }
}

/**
 * Daily Review read model (Brief 08 Items 3, 4, 5 & D12):
 * - Changed: grouped by module, reviewed state separate from tests passing
 * - Needs you: at most 5 questions, riskiest first, with recommended answer
 * - Differs from what was agreed: statements with observed = 'differs'
 * - Worth reading: at most 3 links (decisions, docs pages, change tours, modules)
 * - Waiting: count only (overflow questions + deferred questions + unreviewed low-risk)
 * - Monthly unread page kinds with Stop generating status
 * - Empty day says "Nothing changed"
 */
export async function getDailyReview(
  actor: KnowledgeActor,
  organizationId: string,
  query: {
    date?: string
    project?: string
    unreadWindowDays?: number
    nowSeconds?: number
  } = {}
): Promise<ServiceResult<DailyReview>> {
  const parsedWindow = parseUtcDateWindow(query.date, query.nowSeconds)
  if (parsedWindow.error) return { data: null, error: parsedWindow.error }
  const { window } = parsedWindow

  const resolved = await resolveVisibleProjects(
    actor,
    organizationId,
    query.project
  )
  if (resolved.error) return { data: null, error: resolved.error }

  const { tenantId, selectedProject, projects } = resolved
  const unreadWindowDays = Math.min(
    Math.max(query.unreadWindowDays ?? DEFAULT_UNREAD_WINDOW_DAYS, 1),
    400
  )

  if (projects.length === 0) {
    return {
      data: dailyReviewSchema.parse({
        object: 'projects.daily-review',
        date: window.date,
        window: { startAt: window.startAt, endAt: window.endAt },
        project: selectedProject,
        empty: true,
        emptyMessage: 'Nothing changed',
        changed: [],
        needsYou: [],
        differs: [],
        worthReading: [],
        waiting: {
          total: 0,
          extraQuestions: 0,
          deferredQuestions: 0,
          unreviewedLowRiskChanges: 0,
        },
        unreadPageKinds: { windowDays: unreadWindowDays, kinds: [] },
      }),
      error: null,
    }
  }

  const projectIds = projects.map((project) => project.id)
  const projectById = new Map(projects.map((project) => [project.id, project]))
  const startBigInt = BigInt(window.startAt)
  const endBigInt = BigInt(window.endAt)

  const [
    changeRows,
    questionStatements,
    differsStatements,
    completedRuns,
    recentDecisions,
    recentDocsPages,
    deferredEvents,
    mergedCloseout,
  ] = await Promise.all([
    prisma.behaviourChange.findMany({
      where: {
        tenantId,
        projectId: { in: projectIds },
        createdAt: { gte: startBigInt, lte: endBigInt },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    }),
    prisma.softwareStatement.findMany({
      where: {
        tenantId,
        projectId: { in: projectIds },
        archivedAt: null,
        OR: [
          { intent: 'undecided' },
          { intent: 'proposed', question: { not: null } },
        ],
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: 200,
    }),
    prisma.softwareStatement.findMany({
      where: {
        tenantId,
        projectId: { in: projectIds },
        archivedAt: null,
        intent: 'agreed',
        observed: 'differs',
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: 100,
    }),
    prisma.run?.findMany?.({
      where: {
        tenantId,
        projectId: { in: projectIds },
        status: 'completed',
        completedAt: { gte: startBigInt, lte: endBigInt },
      },
      select: {
        id: true,
        projectId: true,
        title: true,
        issueId: true,
        planId: true,
        planRevisionId: true,
        completedAt: true,
        issue: { select: { identifier: true } },
      },
      orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
      take: 30,
    }) ?? [],
    prisma.decision?.findMany?.({
      where: {
        tenantId,
        projectId: { in: projectIds },
        updatedAt: { gte: startBigInt, lte: endBigInt },
      },
      select: {
        id: true,
        projectId: true,
        number: true,
        title: true,
        status: true,
        updatedAt: true,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 10,
    }) ?? [],
    listRecentInternalDocsPages(
      tenantId,
      projectIds,
      startBigInt,
      endBigInt,
      10
    ),
    actor.userId
      ? (prisma.activityEvent?.findMany?.({
          where: {
            tenantId,
            actorId: actor.userId,
            eventType: 'daily_review.question_deferred',
            createdAt: { gte: BigInt(window.startAt - SECONDS_PER_DAY) },
          },
          select: { entityId: true, metadata: true },
          take: 200,
        }) ?? [])
      : [],
    reviewMergeCloseout(
      actor,
      organizationId,
      tenantId,
      projectIds,
      window.endAt
    ),
  ])

  const allEntityIds = [
    ...new Set([
      ...changeRows.flatMap((row) => (row.entityId ? [row.entityId] : [])),
      ...questionStatements.map((row) => row.entityId),
      ...differsStatements.map((row) => row.entityId),
    ]),
  ]
  const changeStatementIds = [
    ...new Set(
      changeRows.flatMap((row) => (row.statementId ? [row.statementId] : []))
    ),
  ]
  const allIssueIds = [
    ...new Set([
      ...changeRows.flatMap((row) => (row.issueId ? [row.issueId] : [])),
      ...differsStatements.flatMap((row) => (row.issueId ? [row.issueId] : [])),
    ]),
  ]

  const [entities, changeStatements, issueRows, verifications, changeBindings] =
    await Promise.all([
      allEntityIds.length > 0
        ? prisma.softwareEntity.findMany({
            where: {
              tenantId,
              projectId: { in: projectIds },
              id: { in: allEntityIds },
            },
            select: {
              id: true,
              projectId: true,
              key: true,
              slug: true,
              name: true,
              kind: true,
              profile: true,
              summary: true,
              clientVisible: true,
              attributes: true,
            },
          })
        : [],
      changeStatementIds.length > 0
        ? prisma.softwareStatement.findMany({
            where: {
              tenantId,
              projectId: { in: projectIds },
              id: { in: changeStatementIds },
            },
            select: {
              id: true,
              title: true,
              intent: true,
              risk: true,
              kind: true,
              scope: true,
              statement: true,
              revision: true,
              updatedAt: true,
            },
          })
        : [],
      allIssueIds.length > 0
        ? (prisma.issue?.findMany?.({
            where: {
              tenantId,
              projectId: { in: projectIds },
              id: { in: allIssueIds },
            },
            select: { id: true, identifier: true },
          }) ?? [])
        : [],
      changeStatementIds.length > 0
        ? (prisma.verification?.findMany?.({
            where: {
              tenantId,
              subjectType: 'statement',
              subjectId: { in: changeStatementIds },
              status: { in: ['passed', 'failed'] },
            },
            select: {
              subjectId: true,
              status: true,
              verifiedAt: true,
              createdAt: true,
            },
          }) ?? [])
        : [],
      allEntityIds.length > 0
        ? (prisma.softwareBindingLink?.findMany?.({
            where: {
              tenantId,
              projectId: { in: projectIds },
              ownerType: 'software-entity',
              ownerId: { in: allEntityIds },
            },
            include: { binding: { select: { locator: true } } },
            take: 500,
          }) ?? [])
        : [],
    ])

  const entityById = new Map(entities.map((entity) => [entity.id, entity]))
  const statementById = new Map(changeStatements.map((stmt) => [stmt.id, stmt]))
  const issueIdentifierById = new Map(
    issueRows.map((issue) => [issue.id, issue.identifier])
  )
  const bindingPathsByEntity = new Map<string, string[]>()
  for (const link of changeBindings) {
    const locator = link.binding?.locator
    if (!locator) continue
    const list = bindingPathsByEntity.get(link.ownerId) ?? []
    list.push(locator)
    bindingPathsByEntity.set(link.ownerId, list)
  }

  // Verified state (separate from reviewed state, D02 + Brief 08 Item 4).
  const verifiedSet = await verifiedStatementIds(tenantId, changeStatements)
  const latestProofByStatement = new Map<
    string,
    { at: bigint; status: 'passed' | 'failed' }
  >()
  for (const proof of verifications) {
    if (!proof.subjectId) continue
    const at = proof.verifiedAt ?? proof.createdAt
    const status = proof.status === 'passed' ? 'passed' : 'failed'
    const current = latestProofByStatement.get(proof.subjectId)
    if (
      !current ||
      at > current.at ||
      (at === current.at && status === 'failed')
    ) {
      latestProofByStatement.set(proof.subjectId, { at, status })
    }
  }

  // Item 0: detect unexpected changes against any Run's plan Behaviour change list.
  const unexpectedChangeIds = new Set<string>()
  const runByIssueId = new Map<string, (typeof completedRuns)[number]>()
  for (const run of completedRuns) {
    if (!runByIssueId.has(run.issueId)) runByIssueId.set(run.issueId, run)
  }
  const planRevIds = [
    ...new Set(
      completedRuns.flatMap((run) =>
        run.planRevisionId ? [run.planRevisionId] : []
      )
    ),
  ]
  const planRevisions = await listPlanRevisionBodies(tenantId, planRevIds)
  const planBodyByRevId = new Map(
    planRevisions.map((rev) => [rev.id, rev.bodyMarkdown])
  )
  const changesByIssueId = new Map<string, typeof changeRows>()
  for (const row of changeRows) {
    if (!row.issueId) continue
    const list = changesByIssueId.get(row.issueId) ?? []
    list.push(row)
    changesByIssueId.set(row.issueId, list)
  }
  for (const [issueId, issueChanges] of changesByIssueId) {
    const run = runByIssueId.get(issueId)
    const planBody = run?.planRevisionId
      ? planBodyByRevId.get(run.planRevisionId)
      : null
    const planned = parseBehaviourChangeSection(planBody)
    if (!planned || planned.length === 0) continue
    const comparison = comparePlannedAndRecordedChanges(
      planned,
      issueChanges.map((row) => {
        const entity = row.entityId ? entityById.get(row.entityId) : null
        return {
          id: row.id,
          entityId: row.entityId,
          entityKey: entity?.key ?? null,
          entityName: entity?.name ?? null,
          category: row.category as DailyReviewChange['category'],
          summary: row.summary,
        }
      })
    )
    for (const item of comparison.unexpected) {
      unexpectedChangeIds.add(item.changeId)
    }
  }

  // Build Section 1: Changed (grouped by module).
  const groupMap = new Map<string, DailyReviewModuleGroup>()
  let unreviewedLowRiskChanges = 0

  for (const row of changeRows) {
    const proj = projectById.get(row.projectId)
    if (!proj) continue
    const entity = row.entityId ? (entityById.get(row.entityId) ?? null) : null
    const stmt = row.statementId
      ? (statementById.get(row.statementId) ?? null)
      : null
    const issueIdentifier = row.issueId
      ? (issueIdentifierById.get(row.issueId) ??
        runByIssueId.get(row.issueId)?.issue?.identifier ??
        null)
      : null
    const floor = evaluateBehaviourRiskFloor({
      entity,
      entityPaths: entity ? (bindingPathsByEntity.get(entity.id) ?? []) : [],
      statement: stmt,
      category: row.category as DailyReviewChange['category'],
      summary: row.summary,
      before: row.before,
      after: row.after,
    })

    let testsPassing: DailyReviewChange['testsPassing'] = 'untested'
    if (stmt) {
      if (verifiedSet.has(stmt.id)) {
        testsPassing = 'passed'
      } else if (latestProofByStatement.get(stmt.id)?.status === 'failed') {
        testsPassing = 'failed'
      }
    }

    const risk = parseRisk(row.risk)
    const reviewed = row.reviewedAt !== null
    if (!reviewed && !row.needsReview && RISK_RANK[risk] <= RISK_RANK.medium) {
      unreviewedLowRiskChanges += 1
    }

    const changeItem: DailyReviewChange = {
      id: row.id,
      projectId: proj.id,
      projectKey: proj.key,
      projectName: proj.name,
      entityId: entity?.id ?? row.entityId,
      entityKey: entity?.key ?? null,
      entityName: entity?.name ?? null,
      statementId: row.statementId,
      statementTitle: stmt?.title ?? null,
      statementIntent:
        (stmt?.intent as DailyReviewChange['statementIntent']) ?? null,
      statementRevision: stmt?.revision ?? null,
      category: row.category as DailyReviewChange['category'],
      summary: row.summary,
      before: row.before,
      after: row.after,
      risk,
      pullRequest: row.pullRequest,
      commit: row.commit,
      issueId: row.issueId,
      issueIdentifier,
      needsReview: row.needsReview,
      reviewed,
      reviewedByUserId: row.reviewedByUserId,
      reviewedAt: row.reviewedAt === null ? null : Number(row.reviewedAt),
      surprised: row.surprised,
      testsPassing,
      unexpected: unexpectedChangeIds.has(row.id),
      alwaysForReviewReasons: floor.reasons,
      changeTourHref: issueIdentifier
        ? `/projects/${encodeURIComponent(proj.id)}/change-tours/${encodeURIComponent(issueIdentifier)}`
        : null,
      createdAt: Number(row.createdAt),
    }

    const groupKey = `${proj.id}:${entity?.id ?? 'unscoped'}`
    const existingGroup = groupMap.get(groupKey)
    if (existingGroup) {
      existingGroup.changes.push(changeItem)
    } else {
      groupMap.set(groupKey, {
        groupKey,
        projectId: proj.id,
        projectKey: proj.key,
        projectName: proj.name,
        entityId: entity?.id ?? null,
        entityKey: entity?.key ?? null,
        moduleName: entity?.name ?? `${proj.name} (general)`,
        moduleHref: entity
          ? `/projects/${encodeURIComponent(proj.id)}/software/${encodeURIComponent(entity.key)}`
          : `/projects/${encodeURIComponent(proj.id)}/software`,
        changes: [changeItem],
      })
    }
  }

  const changed: DailyReviewModuleGroup[] = [...groupMap.values()]
    .map((group) => ({
      ...group,
      changes: group.changes.sort(
        (a, b) =>
          RISK_RANK[b.risk] - RISK_RANK[a.risk] ||
          Number(b.needsReview) - Number(a.needsReview) ||
          Number(b.unexpected) - Number(a.unexpected) ||
          b.createdAt - a.createdAt ||
          a.id.localeCompare(b.id)
      ),
    }))
    .sort((a, b) => {
      const topA = a.changes[0]
      const topB = b.changes[0]
      return (
        RISK_RANK[topB?.risk ?? 'low'] - RISK_RANK[topA?.risk ?? 'low'] ||
        Number(topB?.needsReview ?? false) -
          Number(topA?.needsReview ?? false) ||
        a.moduleName.localeCompare(b.moduleName)
      )
    })

  // Build Section 2: Needs you (at most 5 questions, riskiest first, D12).
  const deferredIds = new Set<string>()
  for (const event of deferredEvents) {
    const meta =
      event.metadata &&
      typeof event.metadata === 'object' &&
      !Array.isArray(event.metadata)
        ? (event.metadata as Record<string, unknown>)
        : null
    const deferredDate = typeof meta?.date === 'string' ? meta.date : null
    const deferredUntil =
      typeof meta?.deferredUntil === 'number' ? meta.deferredUntil : null
    if (
      deferredDate === window.date ||
      (deferredUntil !== null && deferredUntil > window.startAt)
    ) {
      deferredIds.add(event.entityId)
    }
  }

  const rankedQuestions: Array<{
    riskRank: number
    alwaysForReview: boolean
    undecidedFirst: number
    updatedAt: number
    item: DailyReviewQuestion
  }> = []
  let deferredQuestions = 0

  for (const stmt of questionStatements) {
    const proj = projectById.get(stmt.projectId)
    const entity = entityById.get(stmt.entityId)
    if (!proj || !entity) continue
    if (deferredIds.has(stmt.id)) {
      deferredQuestions += 1
      continue
    }
    const questionText = stmt.question?.trim() || stmt.statement.trim()
    if (!questionText) continue
    const recommendedAnswer =
      stmt.recommendedAnswer?.trim() || stmt.statement.trim()
    const risk = parseRisk(stmt.risk)
    const floor = evaluateBehaviourRiskFloor({
      entity,
      entityPaths: bindingPathsByEntity.get(entity.id) ?? [],
      statement: stmt,
    })
    const domainAlwaysForReview = floor.reasons.some((reason) =>
      (ALWAYS_FOR_REVIEW_DOMAINS as readonly string[]).includes(reason)
    )
    rankedQuestions.push({
      riskRank: RISK_RANK[risk],
      alwaysForReview: domainAlwaysForReview,
      undecidedFirst: stmt.intent === 'undecided' ? 1 : 0,
      updatedAt: Number(stmt.updatedAt),
      item: {
        statementId: stmt.id,
        projectId: proj.id,
        projectKey: proj.key,
        projectName: proj.name,
        entityId: entity.id,
        entityKey: entity.key,
        entityName: entity.name,
        title: stmt.title,
        question: questionText,
        recommendedAnswer,
        risk,
        intent: stmt.intent as DailyReviewQuestion['intent'],
        revision: stmt.revision,
        moduleHref: `/projects/${encodeURIComponent(proj.id)}/software/${encodeURIComponent(entity.key)}?tab=rules`,
      },
    })
  }

  rankedQuestions.sort(
    (a, b) =>
      b.riskRank - a.riskRank ||
      Number(b.alwaysForReview) - Number(a.alwaysForReview) ||
      b.undecidedFirst - a.undecidedFirst ||
      b.updatedAt - a.updatedAt ||
      a.item.statementId.localeCompare(b.item.statementId)
  )

  const needsYou = rankedQuestions
    .slice(0, MAX_DAILY_QUESTIONS)
    .map((entry) => entry.item)
  const extraQuestions = Math.max(
    0,
    rankedQuestions.length - MAX_DAILY_QUESTIONS
  )

  // Build Section 3: Differs from what was agreed.
  const differs: DailyReviewDiffers[] = differsStatements
    .flatMap((stmt) => {
      const proj = projectById.get(stmt.projectId)
      const entity = entityById.get(stmt.entityId)
      if (!proj || !entity) return []
      return [
        {
          statementId: stmt.id,
          projectId: proj.id,
          projectKey: proj.key,
          projectName: proj.name,
          entityId: entity.id,
          entityKey: entity.key,
          entityName: entity.name,
          title: stmt.title,
          agreedText: stmt.statement,
          observedText: stmt.observedText,
          observedCommit: stmt.observedCommit,
          risk: parseRisk(stmt.risk),
          issueId: stmt.issueId,
          issueIdentifier: stmt.issueId
            ? (issueIdentifierById.get(stmt.issueId) ?? null)
            : null,
          moduleHref: `/projects/${encodeURIComponent(proj.id)}/software/${encodeURIComponent(entity.key)}?tab=rules`,
        },
      ]
    })
    .sort(
      (a, b) =>
        RISK_RANK[b.risk] - RISK_RANK[a.risk] || a.title.localeCompare(b.title)
    )
    .slice(0, 50)

  // Build Section 4: Worth reading (at most 3 links).
  const worthReading: DailyReviewLink[] = []
  const seenHrefs = new Set<string>()
  const addLink = (link: DailyReviewLink) => {
    if (worthReading.length >= MAX_WORTH_READING) return
    if (seenHrefs.has(link.href)) return
    seenHrefs.add(link.href)
    worthReading.push(link)
  }

  for (const decision of recentDecisions) {
    if (!decision.projectId) continue
    const proj = projectById.get(decision.projectId)
    if (!proj) continue
    const decisionLabel =
      typeof decision.number === 'number'
        ? formatProjectDecisionNumber(decision.number)
        : null
    addLink({
      kind: 'decision',
      title: decisionLabel
        ? `${decisionLabel}: ${decision.title}`
        : decision.title,
      reason: `Decision ${decision.status}`,
      href: `/projects/${encodeURIComponent(proj.id)}/decisions/${encodeURIComponent(decision.id)}`,
      projectId: proj.id,
      projectKey: proj.key,
    })
  }
  for (const run of completedRuns) {
    const proj = projectById.get(run.projectId)
    if (!proj || !run.issue?.identifier) continue
    addLink({
      kind: 'change-tour',
      title: `${run.issue.identifier}: ${run.title}`,
      reason: 'Completed change tour',
      href: `/projects/${encodeURIComponent(proj.id)}/change-tours/${encodeURIComponent(run.issue.identifier)}`,
      projectId: proj.id,
      projectKey: proj.key,
    })
  }
  for (const page of recentDocsPages) {
    const proj = projectById.get(page.projectId)
    if (!proj) continue
    const encodedPath = page.key
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/')
    addLink({
      kind: 'doc-page',
      title: page.title,
      reason: 'Updated documentation page',
      href: `/projects/${encodeURIComponent(proj.id)}/docs/${encodedPath}`,
      projectId: proj.id,
      projectKey: proj.key,
    })
  }
  for (const group of changed) {
    if (!group.moduleHref || !group.entityKey) continue
    addLink({
      kind: 'module',
      title: group.moduleName,
      reason: `${group.changes.length} behaviour change${group.changes.length === 1 ? '' : 's'}`,
      href: group.moduleHref,
      projectId: group.projectId,
      projectKey: group.projectKey,
    })
  }

  // Build Section 6 (Item 5): Monthly unread page kinds line.
  const unreadKinds: DailyReviewUnreadKind[] = []
  for (const proj of projects.slice(0, 20)) {
    const summary = await getPageReadsSummary(actor, organizationId, proj.id, {
      days: unreadWindowDays,
    }).catch(() => ({ data: null, error: null }))
    if (!summary.data) continue
    const stoppedSet = new Set(summary.data.stoppedKinds ?? [])
    for (const kindEntry of summary.data.byKind) {
      if (!kindEntry.unread || kindEntry.kind === 'untyped') continue
      unreadKinds.push({
        projectId: proj.id,
        projectKey: proj.key,
        projectName: proj.name,
        kind: kindEntry.kind,
        pageCount: kindEntry.pageCount,
        stopped: stoppedSet.has(kindEntry.kind),
      })
    }
  }

  const waiting = {
    total: extraQuestions + deferredQuestions + unreviewedLowRiskChanges,
    extraQuestions,
    deferredQuestions,
    unreviewedLowRiskChanges,
  }

  const empty =
    changed.length === 0 &&
    needsYou.length === 0 &&
    differs.length === 0 &&
    worthReading.length === 0 &&
    !mergedCloseout?.items.length

  return {
    data: dailyReviewSchema.parse({
      object: 'projects.daily-review',
      date: window.date,
      window: { startAt: window.startAt, endAt: window.endAt },
      project: selectedProject,
      empty,
      emptyMessage: empty ? 'Nothing changed' : null,
      changed,
      needsYou,
      differs,
      worthReading,
      ...(mergedCloseout ? { mergedCloseout } : {}),
      waiting,
      unreadPageKinds: {
        windowDays: unreadWindowDays,
        kinds: unreadKinds,
      },
    }),
    error: null,
  }
}

/**
 * Item 3: "Later" defers a Needs-you question for the rest of the review day,
 * moving it into the Waiting count for this person without altering the rule.
 */
export async function deferDailyReviewQuestion(
  actor: KnowledgeActor,
  organizationId: string,
  statementId: string,
  dateInput?: string
): Promise<ServiceResult<DailyReviewDeferResult>> {
  const personError = requirePerson(actor)
  if (personError || !isPerson(actor)) {
    return {
      data: null,
      error: personError ?? getError('projects/knowledge-person-required'),
    }
  }
  const parsedWindow = parseUtcDateWindow(dateInput)
  if (parsedWindow.error) return { data: null, error: parsedWindow.error }
  const { window } = parsedWindow

  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }

  const statement = await prisma.softwareStatement.findFirst({
    where: {
      id: statementId,
      tenantId: tenant.tenantId,
      archivedAt: null,
    },
    select: {
      id: true,
      projectId: true,
      project: { select: { id: true, tenantId: true, visibility: true } },
    },
  })
  if (!statement || !statement.project) {
    return {
      data: null,
      error: getError('projects/software-statement-not-found'),
    }
  }
  const scopedActor: KnowledgeActor = {
    ...actor,
    organizationId: actor.organizationId ?? organizationId,
  }
  if (!(await canReadProject(statement.project, scopedActor))) {
    return {
      data: null,
      error: getError('projects/software-statement-not-found'),
    }
  }

  const deferredUntil = window.endAt + 1
  const at = toDbUnixSeconds(nowUnixSeconds())
  await prisma.$transaction(async (tx) => {
    await recordKnowledgeEvent(tx, {
      tenantId: tenant.tenantId,
      projectId: statement.projectId,
      actor,
      entityType: 'software-statement',
      entityId: statement.id,
      eventType: 'daily_review.question_deferred',
      at,
      metadata: {
        date: window.date,
        deferredUntil,
      },
    })
  })

  return {
    data: dailyReviewDeferResultSchema.parse({
      object: 'projects.daily-review-deferred',
      statementId: statement.id,
      date: window.date,
      deferredUntil,
    }),
    error: null,
  }
}

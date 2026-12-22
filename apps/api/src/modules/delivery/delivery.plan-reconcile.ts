import type {
  PlanReconcileChange,
  PlanReconcileInput,
  PlanReconcileResult,
} from '@876/projects'
import { isSemanticTaskClass, isSuccessfulRun, type DocumentLink } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import * as issuesService from '../issues/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as plans from '../plans/index.js'
import {
  recordEntityEvent,
  SYSTEM_ACTOR,
} from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import {
  isHeldBrief,
  isOpenCompletionBriefStatus,
  resolveResultCompletionBlockers,
} from './delivery.completion.js'
import { readRunCompletionState } from './delivery.finalization-repository.js'
import { assertDecisionApprovalAllowed } from './delivery.decision-approval.js'
import {
  isTerminalRunStatus,
  TRANSITIONS_TO_VERIFYING,
} from './delivery.lifecycle.js'
import { mirrorPlanPhasesToRunSteps } from './delivery.plan-import.js'
import * as planService from './delivery.plan-service.js'
import * as repository from './delivery.repository.js'
import * as deliveryService from './delivery.service.js'
import {
  cascadeBriefTerminal,
  cascadeExecutionReportFinal,
  cascadeGoalStatus,
  cascadeImplementationStart,
  cascadeRunCompleted,
  deriveBriefStatusFromReport,
  deriveNextGoalStatus,
  effectivePlanStatus,
  formatDecisionDisplayId,
  isOpenDecision,
  planCompletionHops,
  planRunImplementationHops,
  shouldCompleteFromBriefs,
  shouldCompletePlanFromRuns,
} from './delivery.status-cascade.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

const ISSUE_KEY_RE = /\b([A-Z][A-Z0-9]*-\d+)\b/g

export const DEFAULT_RECONCILE_BATCH_LIMIT = 3
export const DEFAULT_RECONCILE_TIME_BUDGET_MS = 15_000
const PLAN_CURSOR_PREFIX = 'plan:'
const GOAL_CURSOR_PREFIX = 'goal:'

type ReconcileCursorState =
  | { phase: 'runs'; afterId: string | null }
  | { phase: 'plans'; afterId: string }
  | { phase: 'goals'; afterId: string }

function compareById(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

function parseReconcileCursor(
  cursor: string | null | undefined
): ReconcileCursorState {
  if (!cursor) return { phase: 'runs', afterId: null }
  if (cursor.startsWith(PLAN_CURSOR_PREFIX)) {
    return {
      phase: 'plans',
      afterId: cursor.slice(PLAN_CURSOR_PREFIX.length),
    }
  }
  if (cursor.startsWith(GOAL_CURSOR_PREFIX)) {
    return {
      phase: 'goals',
      afterId: cursor.slice(GOAL_CURSOR_PREFIX.length),
    }
  }
  return { phase: 'runs', afterId: cursor }
}

type ExecutionActivityRow = {
  id: string
  status: string
  lastServerActivityAt?: bigint | number | null
  lastSessionUpdateAt?: bigint | number | null
  sessionActivityAt?: bigint | number | null
  startedAt?: bigint | number | null
  updatedAt?: bigint | number | null
}

function formatExecutionLastActivity(exec: ExecutionActivityRow): string {
  const activityTimestamps = [
    exec.lastServerActivityAt,
    exec.lastSessionUpdateAt,
    exec.sessionActivityAt,
  ]
    .filter((value): value is bigint | number => value != null)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0)

  const fallbackRaw = exec.updatedAt ?? exec.startedAt
  const fallback =
    fallbackRaw != null &&
    Number.isFinite(Number(fallbackRaw)) &&
    Number(fallbackRaw) > 0
      ? Number(fallbackRaw)
      : null

  const timestamp =
    activityTimestamps.length > 0 ? Math.max(...activityTimestamps) : fallback
  if (timestamp === null) return 'last activity unknown'
  const ms = timestamp > 1e11 ? timestamp : timestamp * 1000
  return `last activity ${new Date(ms).toISOString()}`
}

function formatBlockingExecution(exec: ExecutionActivityRow): string {
  return `${exec.id} (status: ${exec.status}, ${formatExecutionLastActivity(exec)})`
}

function formatUnexpectedError(error: unknown): string {
  if (error instanceof Error) return error.message || error.name
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.length > 0
  ) {
    return error.message
  }
  return String(error)
}

function formatCompletionBlockers(
  blockers: ReadonlyArray<{ kind: string; ids: string[] }> | undefined,
  execById: ReadonlyMap<string, ExecutionActivityRow>
): string {
  if (!blockers?.length) return ''
  const parts = blockers.map((blocker) => {
    if (blocker.kind !== 'executions') {
      return `${blocker.kind}: ${blocker.ids.join(', ')}`
    }
    const formatted = blocker.ids.map((id) => {
      const exec = execById.get(id)
      return exec ? formatBlockingExecution(exec) : id
    })
    return `executions: ${formatted.join(', ')}`
  })
  return ` (${parts.join('; ')})`
}

/** A Step no cascade moves: finished, or held until a person lifts it. */
function isSettledStepStatus(status: string | undefined): boolean {
  return status === 'completed' || status === 'canceled' || status === 'held'
}

function isTerminalPhaseStatus(status: string | undefined): boolean {
  return status === 'done' || status === 'canceled'
}

function formatDecisionSummary(decision: {
  id: string
  number: number | null
  title: string
}): string {
  const displayId = formatDecisionDisplayId(decision.number)
  return displayId
    ? `${displayId} (${decision.id}, "${decision.title}")`
    : `${decision.id} ("${decision.title}")`
}

function formatDecisionApprovalWarning(
  runId: string,
  policyMessage: string,
  decisions: ReadonlyArray<{ id: string; number: number | null; title: string }>
): string {
  const list = decisions.map(formatDecisionSummary).join(', ')
  const noun = decisions.length === 1 ? 'Decision' : 'Decisions'
  return `Run ${runId}: ${policyMessage} Left ${decisions.length} ${noun} proposed: ${list}.`
}

export async function acceptAgreedDecisionsBatched(params: {
  tenantId: string
  projectId: string
  runId: string
  issueId: string
  verifiedPersonId: string | null
  decisions: ReadonlyArray<{ id: string; stepId: string | null }>
}): Promise<string[]> {
  const person = params.verifiedPersonId
  if (!person || params.decisions.length === 0) return []

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const candidateIds = [
    ...new Set(params.decisions.map((decision) => decision.id)),
  ]

  return prisma.$transaction(async (tx) => {
    const stillProposed = await tx.decision.findMany({
      where: {
        tenantId: params.tenantId,
        id: { in: candidateIds },
        status: 'proposed',
      },
      select: {
        id: true,
        stepId: true,
      },
    })
    if (stillProposed.length === 0) return []

    const proposedIds = stillProposed.map((decision) => decision.id)
    const updated = await tx.decision.updateMany({
      where: {
        tenantId: params.tenantId,
        id: { in: proposedIds },
        status: 'proposed',
      },
      data: {
        status: 'accepted',
        decidedAt: timestamp,
        decidedByUserId: person,
        decidedByExecutionId: null,
        updatedAt: timestamp,
      },
    })
    if (updated.count === 0) return []

    const acceptedDecisions =
      updated.count === stillProposed.length
        ? stillProposed
        : await tx.decision.findMany({
            where: {
              tenantId: params.tenantId,
              id: { in: proposedIds },
              status: 'accepted',
              decidedAt: timestamp,
              decidedByUserId: person,
              decidedByExecutionId: null,
            },
            select: {
              id: true,
              stepId: true,
            },
          })
    if (acceptedDecisions.length === 0) return []

    const acceptedIds = acceptedDecisions.map((decision) => decision.id)

    await tx.deliveryEvent.createMany({
      data: acceptedDecisions.map((decision) => ({
        id: generateId('deliveryEvent'),
        tenantId: params.tenantId,
        projectId: params.projectId,
        issueId: params.issueId,
        runId: params.runId,
        subjectType: 'decision',
        subjectId: decision.id,
        stepId: decision.stepId,
        briefId: null,
        executionId: null,
        reportId: null,
        eventType: 'decision.accepted',
        actorType: 'user',
        actorUserId: person,
        actorExecutionId: null,
        metadata: { fromStatus: 'proposed', toStatus: 'accepted' },
        occurredAt: timestamp,
        createdAt: timestamp,
      })),
    })

    await tx.executionNotice.updateMany({
      where: {
        tenantId: params.tenantId,
        kind: 'decision.blocked',
        seenAt: null,
        OR: acceptedIds.map((id) => ({
          dedupeKey: { startsWith: `decision-blocker:${id}:` },
        })),
      },
      data: { seenAt: timestamp },
    })

    return acceptedIds
  })
}

async function advanceRunAndActivatePlansWithoutAcceptingDecisions(params: {
  tenantId: string
  runId: string
  planIdList: readonly string[]
}): Promise<{ runStatusHops: string[]; activatedPlanIds: string[] }> {
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  return prisma.$transaction(async (tx) => {
    const dbRun = await tx.run.findFirst({
      where: { tenantId: params.tenantId, id: params.runId },
      select: {
        id: true,
        projectId: true,
        issueId: true,
        status: true,
        startedAt: true,
      },
    })
    if (!dbRun || isTerminalRunStatus(dbRun.status)) {
      return { runStatusHops: [], activatedPlanIds: [] }
    }

    const hops = planRunImplementationHops(dbRun.status)
    if (hops.length > 0) {
      const finalStatus = hops[hops.length - 1]!
      await tx.run.update({
        where: { id: dbRun.id },
        data: {
          status: finalStatus,
          ...(dbRun.startedAt === null ? { startedAt: timestamp } : {}),
          updatedAt: timestamp,
        },
      })
      let previous = dbRun.status
      for (const next of hops) {
        await recordEntityEvent(tx, {
          tenantId: params.tenantId,
          entityType: 'run',
          entityId: dbRun.id,
          actor: SYSTEM_ACTOR,
          createdAt: timestamp,
          type: 'status_changed',
          from: previous,
          to: next,
        })
        await tx.deliveryEvent.create({
          data: {
            id: generateId('deliveryEvent'),
            tenantId: params.tenantId,
            projectId: dbRun.projectId,
            issueId: dbRun.issueId,
            runId: dbRun.id,
            subjectType: 'run',
            subjectId: dbRun.id,
            stepId: null,
            briefId: null,
            executionId: null,
            reportId: null,
            eventType: 'run.status-changed',
            actorType: 'system',
            actorUserId: null,
            actorExecutionId: null,
            metadata: { fromStatus: previous, toStatus: next },
            occurredAt: timestamp,
            createdAt: timestamp,
          },
        })
        previous = next
      }
    }

    const activatedPlanIds: string[] = []
    if (params.planIdList.length > 0) {
      const candidatePlans = await tx.plan.findMany({
        where: {
          tenantId: params.tenantId,
          id: { in: [...params.planIdList] },
        },
        select: { id: true, status: true },
      })
      const draftPlans = candidatePlans.filter(
        (plan) => effectivePlanStatus(plan.status) === 'draft'
      )
      for (const plan of draftPlans) {
        await tx.plan.update({
          where: { id: plan.id },
          data: { status: 'active', updatedAt: timestamp },
        })
        await recordEntityEvent(tx, {
          tenantId: params.tenantId,
          entityType: 'plan',
          entityId: plan.id,
          actor: SYSTEM_ACTOR,
          createdAt: timestamp,
          type: 'status_changed',
          from: effectivePlanStatus(plan.status),
          to: 'active',
          metadata: { runId: dbRun.id },
        })
        activatedPlanIds.push(plan.id)
      }
    }

    return { runStatusHops: hops, activatedPlanIds }
  })
}

function dedupeDocumentLinks(links: readonly DocumentLink[]): DocumentLink[] {
  const seen = new Set<string>()
  const unique: DocumentLink[] = []
  for (const link of links) {
    const key = `${link.targetType}:${link.targetId}:${link.relation}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push({
      targetType: link.targetType,
      targetId: link.targetId,
      relation: link.relation,
    })
  }
  return unique
}

function effectiveFinalReportResult(execution: {
  status: string
  reportResult: string | null
  reports: ReadonlyArray<{ status: string; result: string | null }>
}): string | null {
  const finalResults = execution.reports
    .filter((report) => report.status === 'final' && report.result)
    .map((report) => report.result!)
  if (finalResults.includes('completed')) return 'completed'
  if (execution.reportResult === 'completed') return 'completed'
  if (finalResults.length > 0) return finalResults[finalResults.length - 1]!
  if (execution.reportResult) return execution.reportResult
  if (execution.status === 'completed') return 'completed'
  if (execution.status === 'failed') return 'failed'
  return null
}

function hasCompletedFinalReport(execution: {
  reportResult: string | null
  reports: ReadonlyArray<{ status: string; result: string | null }>
}): boolean {
  return (
    execution.reports.some(
      (report) => report.status === 'final' && report.result === 'completed'
    ) || execution.reportResult === 'completed'
  )
}

/**
 * Finds suspected duplicate Issues created by plan import whose title contains
 * another existing Issue's key (for example `PROJ-277 "Database foundations (PROJ-276)"`).
 * Never mutates any record.
 */
export function detectSuspectedDuplicateIssues(
  issuesToCheck: ReadonlyArray<{
    id: string
    identifier: string
    title: string
  }>,
  allProjectIssues: ReadonlyArray<{
    id: string
    identifier: string
    title: string
  }>
): string[] {
  const byKey = new Map<
    string,
    { id: string; identifier: string; title: string }
  >()
  for (const issue of allProjectIssues) {
    byKey.set(issue.identifier.toUpperCase(), issue)
  }

  const warnings: string[] = []
  const seenPairs = new Set<string>()
  for (const issue of issuesToCheck) {
    const ownKey = issue.identifier.toUpperCase()
    const matches = issue.title.toUpperCase().matchAll(ISSUE_KEY_RE)
    for (const match of matches) {
      const candidateKey = match[1]
      if (!candidateKey || candidateKey === ownKey) continue
      const existing = byKey.get(candidateKey)
      if (!existing || existing.id === issue.id) continue
      const pairKey = `${issue.id}:${existing.id}`
      if (seenPairs.has(pairKey)) continue
      seenPairs.add(pairKey)
      warnings.push(
        `Suspected duplicate Issue ${issue.identifier} ("${issue.title}") references existing Issue ${existing.identifier} ("${existing.title}"); not modified.`
      )
    }
  }
  return warnings
}

export async function reconcileProjectPlans(
  organizationId: string,
  projectId: string,
  input: PlanReconcileInput = {},
  verifiedPersonId: string | null = null
): Promise<ServiceResult<PlanReconcileResult>> {
  const startedAtMs = Date.now()
  const isTimeBudgetExceeded = () =>
    Date.now() - startedAtMs >= DEFAULT_RECONCILE_TIME_BUDGET_MS

  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    return { data: null, error: getError('projects/tenant-not-found') }
  }
  const tenantId = tenant.id

  if (!(await repository.retrieveProjectInTenant(tenantId, projectId))) {
    return { data: null, error: getError('projects/project-not-found') }
  }

  const dryRun = input.dryRun ?? true
  const changes: PlanReconcileChange[] = []
  const warnings: string[] = []
  const warnOnce = (message: string) => {
    if (!warnings.includes(message)) warnings.push(message)
  }

  let cachedDecisionApprovalError: ProjectsError | null | undefined = undefined
  const getDecisionApprovalError = async (): Promise<ProjectsError | null> => {
    if (cachedDecisionApprovalError === undefined) {
      cachedDecisionApprovalError = await assertDecisionApprovalAllowed({
        projectId,
        status: 'accepted',
        executionId: null,
        verifiedPersonId,
      })
    }
    return cachedDecisionApprovalError
  }

  const planFilter = input.plan
    ? await plans.findPlanByRefInProject(tenantId, projectId, input.plan)
    : null
  if (input.plan && !planFilter) {
    return { data: null, error: getError('projects/plan-not-found') }
  }

  const goalFilter = input.goal
    ? await prisma.goal.findFirst({
        where: {
          tenantId,
          projectId,
          deletedAt: null,
          OR: [{ id: input.goal }, { key: input.goal }, { name: input.goal }],
        },
        select: { id: true, key: true, name: true, status: true },
      })
    : null
  if (input.goal && !goalFilter) {
    return { data: null, error: getError('projects/goal-not-found') }
  }

  const [
    allProjectIssues,
    allProjectPlans,
    allProjectRuns,
    allProjectGoals,
    allPlanAssociations,
  ] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, projectId, deletedAt: null },
      select: {
        id: true,
        identifier: true,
        title: true,
        status: true,
        goalId: true,
        archivedAt: true,
        workflowState: { select: { category: true } },
      },
    }),
    plans.listProjectPlanSummaries(tenantId, projectId),
    prisma.run.findMany({
      where: { tenantId, projectId },
      select: {
        id: true,
        number: true,
        title: true,
        issueId: true,
        planId: true,
        status: true,
        result: true,
      },
    }),
    prisma.goal.findMany({
      where: { tenantId, projectId, deletedAt: null },
      select: { id: true, key: true, name: true, status: true },
    }),
    plans.listProjectPlanAssociations(tenantId, projectId),
  ])

  const issueById = new Map(allProjectIssues.map((issue) => [issue.id, issue]))
  const planById = new Map(allProjectPlans.map((plan) => [plan.id, plan]))

  // Narrow scope when --plan and/or --goal are supplied.
  let plansInScope = allProjectPlans
  let runsInScope = allProjectRuns
  let goalsInScope = allProjectGoals
  let issuesInScope = allProjectIssues

  if (planFilter) {
    const associatedRunIds = new Set(
      allPlanAssociations
        .filter((a) => a.planId === planFilter.id && a.targetType === 'run')
        .map((a) => a.targetId)
    )
    const associatedIssueIds = new Set(
      allPlanAssociations
        .filter((a) => a.planId === planFilter.id && a.targetType === 'issue')
        .map((a) => a.targetId)
    )
    const associatedGoalIds = new Set(
      allPlanAssociations
        .filter((a) => a.planId === planFilter.id && a.targetType === 'goal')
        .map((a) => a.targetId)
    )
    plansInScope = [planFilter]
    runsInScope = allProjectRuns.filter(
      (run) =>
        run.planId === planFilter.id ||
        associatedRunIds.has(run.id) ||
        associatedIssueIds.has(run.issueId)
    )
    if (goalFilter) {
      runsInScope = runsInScope.filter(
        (run) => issueById.get(run.issueId)?.goalId === goalFilter.id
      )
    }
    const scopedIssueIds = new Set<string>([
      ...associatedIssueIds,
      ...runsInScope.map((run) => run.issueId),
    ])
    issuesInScope = allProjectIssues.filter((issue) =>
      scopedIssueIds.has(issue.id)
    )
    if (goalFilter) {
      goalsInScope = [goalFilter]
    } else {
      const scopedGoalIds = new Set<string>(associatedGoalIds)
      for (const issue of issuesInScope) {
        if (issue.goalId) scopedGoalIds.add(issue.goalId)
      }
      goalsInScope = allProjectGoals.filter((goal) =>
        scopedGoalIds.has(goal.id)
      )
    }
  } else if (goalFilter) {
    goalsInScope = [goalFilter]
    issuesInScope = allProjectIssues.filter(
      (issue) => issue.goalId === goalFilter.id
    )
    const scopedIssueIds = new Set(issuesInScope.map((issue) => issue.id))
    runsInScope = allProjectRuns.filter((run) =>
      scopedIssueIds.has(run.issueId)
    )
    const scopedRunIds = new Set(runsInScope.map((run) => run.id))
    const scopedPlanIds = new Set<string>()
    for (const run of runsInScope) {
      if (run.planId) scopedPlanIds.add(run.planId)
    }
    for (const assoc of allPlanAssociations) {
      if (
        (assoc.targetType === 'goal' && assoc.targetId === goalFilter.id) ||
        (assoc.targetType === 'issue' && scopedIssueIds.has(assoc.targetId)) ||
        (assoc.targetType === 'run' && scopedRunIds.has(assoc.targetId))
      ) {
        scopedPlanIds.add(assoc.planId)
      }
    }
    plansInScope = allProjectPlans.filter((plan) => scopedPlanIds.has(plan.id))
  }

  // Mutable in-memory tracking so dryRun simulates cascaded downstream transitions
  // without touching the database.
  const simPlanStatus = new Map<string, string>(
    allProjectPlans.map((plan) => [plan.id, effectivePlanStatus(plan.status)])
  )
  const recordPlanCompletionChanges = (
    planId: string,
    fromStatus: string | null | undefined
  ) => {
    const hops = planCompletionHops(fromStatus)
    let previous = effectivePlanStatus(fromStatus)
    for (const next of hops) {
      changes.push({
        record: `plan:${planId}`,
        from: previous,
        to: next,
        reason: `All Runs pinned to Plan ${planId} reached terminal state with at least one completed.`,
      })
      previous = next
    }
  }
  const simRunState = new Map<
    string,
    { status: string; result: string | null }
  >(
    allProjectRuns.map((run) => [
      run.id,
      { status: run.status, result: run.result },
    ])
  )
  const simIssueCategory = new Map<string, string>(
    allProjectIssues.map((issue) => [issue.id, issue.workflowState.category])
  )
  const simAssociations = allPlanAssociations.map((a) => ({ ...a }))

  // Deduplicate plansInScope by id and sort Runs, Plans, and Goals deterministically by id
  // so batched apply with cursor visits every record in a stable order.
  const seenPlanIds = new Set<string>()
  plansInScope = plansInScope
    .filter((plan) => {
      if (seenPlanIds.has(plan.id)) return false
      seenPlanIds.add(plan.id)
      return true
    })
    .sort(compareById)
  runsInScope = [...runsInScope].sort(compareById)
  goalsInScope = [...goalsInScope].sort(compareById)

  const batchLimit = input.limit ?? DEFAULT_RECONCILE_BATCH_LIMIT
  const cursorState: ReconcileCursorState = dryRun
    ? { phase: 'runs', afterId: null }
    : parseReconcileCursor(input.cursor)
  const makeBatchResult = (
    nextCursor: string | null
  ): ServiceResult<PlanReconcileResult> => ({
    data: {
      object: 'projects.plan-reconcile',
      projectId,
      dryRun,
      changes,
      warnings,
      nextCursor,
    },
    error: null,
  })

  let workUnitsProcessed = 0
  let lastProcessedRunId: string | null = null

  // 1. Reconcile Runs in scope: mirror Plan phases -> Steps, then apply Phase 1 cascades.
  // In apply mode, Runs are bounded by `limit`, `cursor`, and the 15s time guard.
  // In dryRun mode, all Runs are previewed in one call.
  const runsToProcess = dryRun
    ? runsInScope
    : cursorState.phase === 'runs'
      ? cursorState.afterId
        ? runsInScope.filter((run) => run.id > cursorState.afterId!)
        : runsInScope
      : []

  for (let runIndex = 0; runIndex < runsToProcess.length; runIndex += 1) {
    if (!dryRun && runIndex >= batchLimit && lastProcessedRunId !== null) {
      return makeBatchResult(lastProcessedRunId)
    }
    if (
      !dryRun &&
      runIndex > 0 &&
      isTimeBudgetExceeded() &&
      lastProcessedRunId !== null
    ) {
      return makeBatchResult(lastProcessedRunId)
    }

    const run = runsToProcess[runIndex]!
    workUnitsProcessed += 1
    lastProcessedRunId = run.id
    try {
      const issue = issueById.get(run.issueId)
      const runIsInitiallyTerminal = isTerminalRunStatus(run.status)
      const runPlanPhases =
        run.planId && !runIsInitiallyTerminal
          ? await plans.listPlanPhaseSummaries(tenantId, run.planId)
          : []

      // 1a. Mirror missing Plan phases into Run Steps (reusing Phase 2 helper).
      const mirroredStepByPhaseId = new Map<string, string>()
      const plannedStepKeyByPhaseId = new Map<string, string>()
      const mirroredStepKeyById = new Map<string, string>()
      if (run.planId && runPlanPhases.length > 0 && !runIsInitiallyTerminal) {
        const mirrorRes = await mirrorPlanPhasesToRunSteps(
          organizationId,
          run.id,
          runPlanPhases.map((phase) => ({
            id: phase.id,
            number: phase.number,
            title: phase.title,
          })),
          { dryRun }
        )
        if (mirrorRes.error) {
          warnOnce(
            `Could not mirror Plan phases into Steps for Run ${run.id}: ${mirrorRes.error.message}`
          )
        } else {
          for (const [phaseId, stepId] of mirrorRes.data.stepsByPhaseId) {
            mirroredStepByPhaseId.set(phaseId, stepId)
          }
          for (const created of mirrorRes.data.createdSteps) {
            plannedStepKeyByPhaseId.set(created.phaseId, created.stepKey)
            if (created.stepId) {
              mirroredStepKeyById.set(created.stepId, created.stepKey)
            }
            changes.push({
              record: `step:${run.id}:${created.stepKey}`,
              from: null,
              to: 'planned',
              reason: `Mirrored missing RunStep ${created.stepKey} from Plan phase ${created.phaseId}.`,
            })
          }
        }
      }

      const [
        terminalRunPlanPhases,
        runBriefs,
        runExecutions,
        runSteps,
        issuePrLinks,
      ] = await Promise.all([
        run.planId && runIsInitiallyTerminal
          ? plans.listPlanPhaseSummaries(tenantId, run.planId)
          : Promise.resolve(runPlanPhases),
        prisma.brief.findMany({
          where: { tenantId, runId: run.id },
          select: {
            id: true,
            key: true,
            stepId: true,
            phaseId: true,
            status: true,
            closedAt: true,
          },
        }),
        prisma.execution.findMany({
          where: { tenantId, runId: run.id },
          select: {
            id: true,
            briefId: true,
            parentExecutionId: true,
            role: true,
            status: true,
            reportResult: true,
            lastServerActivityAt: true,
            lastSessionUpdateAt: true,
            sessionActivityAt: true,
            startedAt: true,
            updatedAt: true,
            reports: {
              where: { status: 'final' },
              select: { status: true, result: true },
            },
          },
        }),
        prisma.runStep.findMany({
          where: { tenantId, runId: run.id },
          select: { id: true, key: true, sourceRef: true, status: true },
        }),
        runIsInitiallyTerminal
          ? Promise.resolve([])
          : prisma.workItemDevelopmentLink.findMany({
              where: {
                tenantId,
                workItemId: run.issueId,
                kind: 'pull-request',
              },
              select: {
                id: true,
                runId: true,
                url: true,
                state: true,
                codePullRequest: { select: { state: true } },
              },
            }),
      ])
      const effectiveRunPlanPhases = terminalRunPlanPhases

      // Backfill missing Brief.stepId from mirrored Plan phases.
      const effectiveBriefStepId = new Map<string, string | null>(
        runBriefs.map((brief) => [brief.id, brief.stepId])
      )
      for (const brief of runBriefs) {
        if (!brief.phaseId || brief.stepId) {
          continue
        }
        const stepId = mirroredStepByPhaseId.get(brief.phaseId)
        const plannedKey = plannedStepKeyByPhaseId.get(brief.phaseId)
        if (!stepId && !plannedKey) continue
        if (dryRun) {
          effectiveBriefStepId.set(
            brief.id,
            plannedKey ? `planned:${run.id}:${plannedKey}` : (stepId ?? null)
          )
          changes.push({
            record: `brief:${brief.id}`,
            from: 'step:null',
            to: `step:${plannedKey ?? stepId}`,
            reason: `Linked Brief ${brief.key} to mirrored RunStep for Plan phase ${brief.phaseId}.`,
          })
        } else if (stepId) {
          const backfillRes = await planService.updateBrief(
            organizationId,
            brief.id,
            { stepId }
          )
          if (backfillRes.error) {
            warnOnce(
              `Could not link Brief ${brief.id} to Step ${stepId}: ${backfillRes.error.message}`
            )
          } else {
            effectiveBriefStepId.set(brief.id, stepId)
            changes.push({
              record: `brief:${brief.id}`,
              from: 'step:null',
              to: `step:${plannedKey ?? stepId}`,
              reason: `Linked Brief ${brief.key} to mirrored RunStep for Plan phase ${brief.phaseId}.`,
            })
          }
        }
      }

      const nonTerminalRunsForIssue = allProjectRuns.filter(
        (candidate) =>
          candidate.issueId === run.issueId &&
          !isTerminalRunStatus(candidate.status)
      )
      const issueIsDone = issue?.workflowState.category === 'completed'
      const hasAnyMergedPrOnIssue = issuePrLinks.some(
        (link) =>
          link.state === 'merged' || link.codePullRequest?.state === 'merged'
      )
      const mergedPrLink =
        issuePrLinks.find(
          (link) =>
            (link.state === 'merged' ||
              link.codePullRequest?.state === 'merged') &&
            (link.runId === run.id ||
              (link.runId === null && nonTerminalRunsForIssue.length === 1))
        ) ?? null
      const hasMergedPr = mergedPrLink !== null
      const hasRunCompletedReport = runExecutions.some(hasCompletedFinalReport)
      const hasRunWorkRecorded = hasRunCompletedReport || hasMergedPr
      const canCompleteRun =
        hasMergedPr || (issueIsDone && hasRunCompletedReport)
      const hasStarted =
        runExecutions.some((exec) => exec.briefId !== null) ||
        run.status === 'implementing' ||
        run.status === 'verifying' ||
        canCompleteRun

      let currentRunStatus = run.status

      // 1b. Phase 1 Rule 3 (Implementation start -> Run, draft Plans, agreed Decisions).
      if (!isTerminalRunStatus(currentRunStatus) && hasStarted) {
        const linkedPlanIds = new Set<string>()
        if (run.planId) linkedPlanIds.add(run.planId)
        for (const assoc of simAssociations) {
          if (
            (assoc.targetType === 'issue' && assoc.targetId === run.issueId) ||
            (assoc.targetType === 'run' && assoc.targetId === run.id)
          ) {
            linkedPlanIds.add(assoc.planId)
          }
        }
        const planIdList = [...linkedPlanIds]
        const linkedPhaseIds =
          planIdList.length === 0
            ? []
            : planIdList.length === 1 && planIdList[0] === run.planId
              ? effectiveRunPlanPhases.map((p) => p.id)
              : (
                  await plans.listPlanPhaseIdsForPlans(tenantId, planIdList)
                ).map((p) => p.id)

        const decisionScopes: Array<{
          runId?: string
          planId?: { in: string[] }
          phaseId?: { in: string[] }
        }> = [{ runId: run.id }]
        if (planIdList.length > 0) {
          decisionScopes.push({ planId: { in: planIdList } })
        }
        if (linkedPhaseIds.length > 0) {
          decisionScopes.push({ phaseId: { in: linkedPhaseIds } })
        }

        const scopedDecisions = await prisma.decision.findMany({
          where: { tenantId, status: 'proposed', OR: decisionScopes },
          select: {
            id: true,
            planId: true,
            runId: true,
            stepId: true,
            number: true,
            title: true,
            kind: true,
            status: true,
            bodyMarkdown: true,
          },
        })
        // A superseded Plan's proposals are not open: its successor holds the
        // current choice, and reconcile never accepts them.
        const proposedDecisions = scopedDecisions.filter(
          (d) =>
            !(
              d.planId &&
              simPlanStatus.has(d.planId) &&
              effectivePlanStatus(simPlanStatus.get(d.planId)) === 'superseded'
            )
        )
        const decisionById = new Map(proposedDecisions.map((d) => [d.id, d]))
        const openDecisions = proposedDecisions.filter((d) => isOpenDecision(d))
        const agreedDecisions = proposedDecisions.filter(
          (d) => !isOpenDecision(d)
        )
        const decisionApprovalError =
          agreedDecisions.length > 0 ? await getDecisionApprovalError() : null

        if (dryRun) {
          const hops = planRunImplementationHops(currentRunStatus)
          if (hops.length > 0) {
            const nextRunStatus = hops[hops.length - 1]!
            changes.push({
              record: `run:${run.id}`,
              from: currentRunStatus,
              to: nextRunStatus,
              reason: `Implementation started on Run ${run.id}.`,
            })
            currentRunStatus = nextRunStatus
            simRunState.set(run.id, {
              status: currentRunStatus,
              result: run.result,
            })
          }
          for (const planId of planIdList) {
            if (
              simPlanStatus.has(planId) &&
              effectivePlanStatus(simPlanStatus.get(planId)) === 'draft'
            ) {
              simPlanStatus.set(planId, 'active')
              changes.push({
                record: `plan:${planId}`,
                from: 'draft',
                to: 'active',
                reason: `Implementation started on Run ${run.id}.`,
              })
            }
          }
          if (decisionApprovalError && agreedDecisions.length > 0) {
            warnOnce(
              formatDecisionApprovalWarning(
                run.id,
                decisionApprovalError.message,
                agreedDecisions
              )
            )
          }
          for (const decision of proposedDecisions) {
            if (isOpenDecision(decision)) {
              const label =
                formatDecisionDisplayId(decision.number) ?? decision.id
              warnOnce(
                `Open Decision ${label} ("${decision.title}") left proposed; awaiting user approval.`
              )
            } else if (!decisionApprovalError) {
              changes.push({
                record: `decision:${decision.id}`,
                from: 'proposed',
                to: 'accepted',
                reason: `Implementation started on Run ${run.id} (D02).`,
              })
            }
          }
        } else {
          const needsRunAdvance =
            planRunImplementationHops(currentRunStatus).length > 0
          const hasDraftLinkedPlan = planIdList.some(
            (planId) =>
              simPlanStatus.has(planId) &&
              effectivePlanStatus(simPlanStatus.get(planId)) === 'draft'
          )

          if (decisionApprovalError && agreedDecisions.length > 0) {
            warnOnce(
              formatDecisionApprovalWarning(
                run.id,
                decisionApprovalError.message,
                agreedDecisions
              )
            )
            // Advance the Run and activate draft Plans directly without calling
            // cascadeImplementationStart, which would otherwise accept remaining
            // proposed agreed Decisions via updateDecision.
            if (needsRunAdvance || hasDraftLinkedPlan) {
              const prevRunStatus = currentRunStatus
              const implRes =
                await advanceRunAndActivatePlansWithoutAcceptingDecisions({
                  tenantId,
                  runId: run.id,
                  planIdList,
                })
              if (implRes.runStatusHops.length > 0) {
                currentRunStatus =
                  implRes.runStatusHops[implRes.runStatusHops.length - 1]!
                simRunState.set(run.id, {
                  status: currentRunStatus,
                  result: run.result,
                })
                changes.push({
                  record: `run:${run.id}`,
                  from: prevRunStatus,
                  to: currentRunStatus,
                  reason: `Implementation started on Run ${run.id}.`,
                })
              }
              for (const activatedPlanId of implRes.activatedPlanIds) {
                simPlanStatus.set(activatedPlanId, 'active')
                changes.push({
                  record: `plan:${activatedPlanId}`,
                  from: 'draft',
                  to: 'active',
                  reason: `Implementation started on Run ${run.id}.`,
                })
              }
            }
            for (const decision of openDecisions) {
              const label =
                formatDecisionDisplayId(decision.number) ?? decision.id
              warnOnce(
                `Open Decision ${label} ("${decision.title}") left proposed; awaiting user approval.`
              )
            }
          } else {
            // Accept agreed Decisions in one batched write (plus one createMany for
            // decision.accepted history events) before cascadeImplementationStart so
            // cascadeImplementationStart does not perform one updateDecision round trip each.
            const batchedAcceptedIds = await acceptAgreedDecisionsBatched({
              tenantId,
              projectId,
              runId: run.id,
              issueId: run.issueId,
              decisions: agreedDecisions,
              verifiedPersonId,
            })

            const cascadeAcceptedIds: string[] = []
            if (
              needsRunAdvance ||
              hasDraftLinkedPlan ||
              openDecisions.length > 0
            ) {
              const prevRunStatus = currentRunStatus
              const implRes = await cascadeImplementationStart(
                tenantId,
                run.id,
                {
                  organizationId,
                  verifiedPersonId,
                }
              )
              if (implRes.runStatusHops.length > 0) {
                currentRunStatus =
                  implRes.runStatusHops[implRes.runStatusHops.length - 1]!
                simRunState.set(run.id, {
                  status: currentRunStatus,
                  result: run.result,
                })
                changes.push({
                  record: `run:${run.id}`,
                  from: prevRunStatus,
                  to: currentRunStatus,
                  reason: `Implementation started on Run ${run.id}.`,
                })
              }
              for (const activatedPlanId of implRes.activatedPlanIds) {
                simPlanStatus.set(activatedPlanId, 'active')
                changes.push({
                  record: `plan:${activatedPlanId}`,
                  from: 'draft',
                  to: 'active',
                  reason: `Implementation started on Run ${run.id}.`,
                })
              }
              cascadeAcceptedIds.push(...implRes.acceptedDecisionIds)
              for (const openId of implRes.openDecisionIds) {
                const decision = decisionById.get(openId)
                const label =
                  formatDecisionDisplayId(decision?.number) ?? openId
                warnOnce(
                  `Open Decision ${label} ("${decision?.title ?? openId}") left proposed; awaiting user approval.`
                )
              }
            }

            const recordedAcceptedIds = new Set<string>()
            for (const acceptedId of [
              ...batchedAcceptedIds,
              ...cascadeAcceptedIds,
            ]) {
              if (recordedAcceptedIds.has(acceptedId)) continue
              recordedAcceptedIds.add(acceptedId)
              changes.push({
                record: `decision:${acceptedId}`,
                from: 'proposed',
                to: 'accepted',
                reason: `Implementation started on Run ${run.id} (D02).`,
              })
            }
          }
        }
      }

      // 1c. Phase 1 Rule 1 & Rule 2 (Execution reports -> Brief -> Step & PlanPhase).
      const preStepStatus = new Map(runSteps.map((s) => [s.id, s.status]))
      const simCompletedStepIds = new Set<string>()
      const prePhaseStatus = new Map(
        effectiveRunPlanPhases.map((p) => [p.id, p.status])
      )
      const simBriefStatus = new Map(runBriefs.map((b) => [b.id, b.status]))
      let cascadedAnyBrief = false

      for (const brief of runBriefs) {
        const briefExecs = runExecutions.filter((e) => e.briefId === brief.id)
        const completedExec =
          briefExecs.find(
            (e) => effectiveFinalReportResult(e) === 'completed'
          ) ?? null
        const failedExec =
          briefExecs.find((e) => {
            const r = effectiveFinalReportResult(e)
            return r === 'failed' || r === 'blocked'
          }) ?? null
        const targetExec = completedExec ?? failedExec
        const targetResult = targetExec
          ? effectiveFinalReportResult(targetExec)
          : null

        const stepIdForBrief = effectiveBriefStepId.get(brief.id) ?? null
        const stepNeedsCascade =
          stepIdForBrief !== null &&
          !isSettledStepStatus(preStepStatus.get(stepIdForBrief))
        const phaseNeedsCascade =
          brief.phaseId !== null &&
          !isTerminalPhaseStatus(prePhaseStatus.get(brief.phaseId))

        if (targetExec && targetResult) {
          const anotherCompleted =
            completedExec !== null && completedExec.id !== targetExec.id
          const nextBriefStatus = deriveBriefStatusFromReport(
            brief.status,
            targetResult,
            anotherCompleted
          )
          if (dryRun) {
            if (nextBriefStatus) {
              simBriefStatus.set(brief.id, nextBriefStatus)
              changes.push({
                record: `brief:${brief.id}`,
                from: brief.status,
                to: nextBriefStatus,
                reason: `Final Execution ${targetExec.id} reported ${targetResult}.`,
              })
            }
          } else {
            const needsBriefWrite =
              nextBriefStatus !== null ||
              (targetResult === 'completed' && brief.closedAt === null)
            if (needsBriefWrite) {
              cascadedAnyBrief = true
              const reportRes = await cascadeExecutionReportFinal(
                tenantId,
                targetExec.id,
                targetResult
              )
              if (reportRes.briefUpdated && reportRes.briefStatus) {
                simBriefStatus.set(brief.id, reportRes.briefStatus)
                changes.push({
                  record: `brief:${brief.id}`,
                  from: brief.status,
                  to: reportRes.briefStatus,
                  reason: `Final Execution ${targetExec.id} reported ${targetResult}.`,
                })
              }
            } else if (stepNeedsCascade || phaseNeedsCascade) {
              cascadedAnyBrief = true
              await cascadeBriefTerminal(tenantId, brief.id)
            }
          }
        } else if (
          !dryRun &&
          (brief.status === 'completed' || brief.status === 'failed') &&
          (stepNeedsCascade || phaseNeedsCascade)
        ) {
          cascadedAnyBrief = true
          await cascadeBriefTerminal(tenantId, brief.id)
        }
      }

      if (dryRun) {
        if (currentRunStatus !== 'canceled' && currentRunStatus !== 'failed') {
          for (const step of runSteps) {
            if (isSettledStepStatus(step.status)) continue
            const stepBriefs = runBriefs
              .filter((b) => effectiveBriefStepId.get(b.id) === step.id)
              .map((b) => ({ status: simBriefStatus.get(b.id) ?? b.status }))
            if (shouldCompleteFromBriefs(stepBriefs)) {
              simCompletedStepIds.add(step.id)
              changes.push({
                record: `step:${step.id}`,
                from: step.status,
                to: 'completed',
                reason: `All non-superseded Briefs on Step ${step.key} finished with at least one completed.`,
              })
            }
          }
          for (const [, stepKey] of plannedStepKeyByPhaseId) {
            const plannedStepToken = `planned:${run.id}:${stepKey}`
            const stepBriefs = runBriefs
              .filter(
                (b) => effectiveBriefStepId.get(b.id) === plannedStepToken
              )
              .map((b) => ({ status: simBriefStatus.get(b.id) ?? b.status }))
            if (shouldCompleteFromBriefs(stepBriefs)) {
              changes.push({
                record: `step:${run.id}:${stepKey}`,
                from: 'planned',
                to: 'completed',
                reason: `All non-superseded Briefs on Step ${stepKey} finished with at least one completed.`,
              })
            }
          }
        }
        for (const phase of effectiveRunPlanPhases) {
          if (phase.status === 'done' || phase.status === 'canceled') continue
          const allPhaseBriefs = await prisma.brief.findMany({
            where: { tenantId, phaseId: phase.id },
            select: { id: true, status: true },
          })
          const effectivePhaseBriefs = allPhaseBriefs.map((b) => ({
            status: simBriefStatus.get(b.id) ?? b.status,
          }))
          if (shouldCompleteFromBriefs(effectivePhaseBriefs)) {
            changes.push({
              record: `phase:${phase.id}`,
              from: phase.status,
              to: 'done',
              reason: `All non-superseded Briefs on Plan phase ${phase.number} finished with at least one completed.`,
            })
          }
        }
      } else if (cascadedAnyBrief) {
        const [postSteps, postPhases] = await Promise.all([
          prisma.runStep.findMany({
            where: { tenantId, runId: run.id },
            select: { id: true, key: true, status: true },
          }),
          run.planId
            ? plans.listPlanPhaseSummaries(tenantId, run.planId)
            : Promise.resolve([]),
        ])
        for (const step of postSteps) {
          const before = preStepStatus.get(step.id)
          if (before !== undefined && before !== step.status) {
            const mirroredKey = mirroredStepKeyById.get(step.id)
            changes.push({
              record: mirroredKey
                ? `step:${run.id}:${mirroredKey}`
                : `step:${step.id}`,
              from: before,
              to: step.status,
              reason: `All non-superseded Briefs on Step ${step.key} finished with at least one completed.`,
            })
          }
        }
        for (const phase of postPhases) {
          const before = prePhaseStatus.get(phase.id)
          if (before !== undefined && before !== phase.status) {
            changes.push({
              record: `phase:${phase.id}`,
              from: before,
              to: phase.status,
              reason: `All non-superseded Briefs on Plan phase ${phase.number} finished with at least one completed.`,
            })
          }
        }
      }

      // 1d. Run completion (only when the Run has recorded work: a merged PR
      // attributed to this Run, or a done Issue plus at least one Execution with
      // a completed final report; otherwise warn and never complete).
      const preIssueStatus = issue?.status ?? null
      const preIssueCategory = issue?.workflowState.category ?? null
      const hasKnownPlan = run.planId !== null && planById.has(run.planId)
      const prePlanStatus =
        run.planId && hasKnownPlan
          ? effectivePlanStatus(
              simPlanStatus.get(run.planId) ?? planById.get(run.planId)?.status
            )
          : null

      if (!isTerminalRunStatus(currentRunStatus)) {
        if (canCompleteRun) {
          const completionReason = mergedPrLink
            ? `Merged pull request ${mergedPrLink.url} exists for Run ${run.id}.`
            : `Linked Issue ${issue!.identifier} is completed.`

          const runningRoot = runExecutions.find(
            (exec) =>
              exec.parentExecutionId === null &&
              exec.status === 'running' &&
              (exec.role === 'implementer' || exec.role === 'orchestrator')
          )
          const blockingExecutions = runExecutions.filter(
            (exec) =>
              (exec.status === 'queued' || exec.status === 'running') &&
              exec.id !== runningRoot?.id
          )

          const blockingBriefs = runBriefs.filter(
            (brief) =>
              isOpenCompletionBriefStatus(
                simBriefStatus.get(brief.id) ?? brief.status
              ) && !isHeldBrief(brief, runSteps)
          )
          let completionPreview: { ready: boolean; message: string | null; unfinished: number } | null = null
          if (dryRun && blockingBriefs.length === 0 && blockingExecutions.length === 0) {
            try {
              const state = await readRunCompletionState(tenantId, projectId, run.id)
              const hops = TRANSITIONS_TO_VERIFYING[currentRunStatus] ?? []
              const status = hops.at(-1) ?? currentRunStatus
              if (!state || status !== 'verifying') {
                completionPreview = { ready: false, unfinished: 0, message: !state
                  ? 'The completion requirements could not be read.'
                  : `Cannot advance Run from ${currentRunStatus} to verifying.` }
              } else {
                // Apply only the transitions that this dry run already projected.
                // Real reconciliation records unresolved semantic tasks as unfinished.
                const unfinished = (state.taskAttempts ?? []).filter((task) =>
                  isSemanticTaskClass(task.taskClass) && !['completed', 'canceled'].includes(task.status))
                const unfinishedIds = new Set(unfinished.map((task) => task.id))
                const blockers = resolveResultCompletionBlockers({
                  ...state,
                  run: { ...state.run, status },
                  briefs: state.briefs?.map((brief) => ({
                    ...brief, status: simBriefStatus.get(brief.id) ?? brief.status,
                  })),
                  steps: state.steps?.map((step) => ({
                    ...step, status: simCompletedStepIds.has(step.id) ? 'completed' : step.status,
                  })),
                  taskAttempts: state.taskAttempts?.map((task) =>
                    unfinishedIds.has(task.id) ? { ...task, status: 'canceled' } : task),
                }, 'completed', runningRoot?.id)
                const execById = new Map(runExecutions.map((execution) => [execution.id, execution]))
                completionPreview = { ready: blockers.length === 0, unfinished: unfinished.length,
                  message: blockers.length ? `Completion requirements remain open${formatCompletionBlockers(blockers, execById)}.` : null }
              }
            } catch (error) {
              completionPreview = { ready: false, unfinished: 0,
                message: `Could not read completion requirements: ${formatUnexpectedError(error)}` }
            }
          }

          if (blockingBriefs.length > 0) {
            warnOnce(
              `Run ${run.id} could not be completed: Briefs are still open. (briefs: ${blockingBriefs.map((brief) => brief.id).join(', ')})`
            )
          } else if (blockingExecutions.length > 0) {
            warnOnce(
              `Run ${run.id} could not be completed: This run cannot be completed yet. (executions: ${blockingExecutions.map(formatBlockingExecution).join(', ')})`
            )
          } else if (dryRun && completionPreview?.ready !== true) {
            warnOnce(`Run ${run.id} could not be completed: ${completionPreview?.message ?? 'The completion requirements could not be read.'}`)
          } else if (dryRun) {
            changes.push({
              record: `run:${run.id}`,
              from: currentRunStatus,
              to: 'completed',
              reason: completionPreview?.unfinished
                ? `${completionReason} Will record ${completionPreview.unfinished} open task${completionPreview.unfinished === 1 ? '' : 's'} as unfinished.`
                : completionReason,
            })
            currentRunStatus = 'completed'
            simRunState.set(run.id, {
              status: 'completed',
              result: 'completed',
            })

            if (
              issue &&
              preIssueCategory !== 'completed' &&
              preIssueCategory !== 'canceled'
            ) {
              simIssueCategory.set(issue.id, 'completed')
              changes.push({
                record: `issue:${issue.identifier}`,
                from: preIssueStatus,
                to: 'completed',
                reason: `Run ${run.id} completed.`,
              })
            }
            if (run.planId && hasKnownPlan) {
              const pinnedRuns = allProjectRuns
                .filter((candidate) => candidate.planId === run.planId)
                .map(
                  (candidate) =>
                    simRunState.get(candidate.id) ?? {
                      status: candidate.status,
                      result: candidate.result,
                    }
                )
              if (shouldCompletePlanFromRuns(prePlanStatus, pinnedRuns)) {
                simPlanStatus.set(run.planId, 'completed')
                recordPlanCompletionChanges(run.planId, prePlanStatus)
              }
            }
          } else {
            let completionBlocker: string | null = null
            const hopsToVerifying =
              TRANSITIONS_TO_VERIFYING[currentRunStatus] ?? []
            let steppedStatus = currentRunStatus
            for (const nextStatus of hopsToVerifying) {
              const transitionRes = await deliveryService.updateRun(
                organizationId,
                run.id,
                { status: nextStatus }
              )
              if (transitionRes.error) {
                completionBlocker = `Could not advance Run ${run.id} from ${steppedStatus} to ${nextStatus}: ${transitionRes.error.message}`
                break
              }
              steppedStatus = transitionRes.data.status
            }

            if (!completionBlocker && steppedStatus === 'verifying') {
              const execById = new Map<string, ExecutionActivityRow>(
                runExecutions.map((exec) => [exec.id, exec])
              )
              const completeRes = await deliveryService.completeRun(
                organizationId,
                run.id,
                {
                  result: 'completed',
                  completionSummary: completionReason,
                  recordOpenTasksUnfinished: true,
                  ...(runningRoot
                    ? { finalizingExecutionId: runningRoot.id }
                    : {}),
                },
                null,
                false,
                undefined,
                !runningRoot
              )
              if (completeRes.error) {
                const blockerDetails = formatCompletionBlockers(
                  completeRes.error.blockers,
                  execById
                )
                completionBlocker = `Run ${run.id} could not be completed: ${completeRes.error.message}${blockerDetails}`
              } else {
                changes.push({
                  record: `run:${run.id}`,
                  from: currentRunStatus,
                  to: 'completed',
                  reason: completionReason,
                })
                currentRunStatus = 'completed'
                simRunState.set(run.id, {
                  status: 'completed',
                  result: 'completed',
                })

                // Ensure Phase 1 Rule 4 ran completely (idempotent if completeRun already ran it).
                // Goal derivation runs strictly forward-only in step 3.
                await cascadeRunCompleted(tenantId, run.id, {
                  organizationId,
                  cascadeGoal: false,
                })

                if (issue) {
                  const postIssue = await prisma.issue.findFirst({
                    where: { tenantId, id: issue.id, deletedAt: null },
                    select: {
                      status: true,
                      workflowState: { select: { category: true } },
                    },
                  })
                  if (postIssue && postIssue.status !== preIssueStatus) {
                    simIssueCategory.set(
                      issue.id,
                      postIssue.workflowState.category
                    )
                    changes.push({
                      record: `issue:${issue.identifier}`,
                      from: preIssueStatus,
                      to: postIssue.workflowState.category,
                      reason: `Run ${run.id} completed.`,
                    })
                  }
                }
                if (run.planId) {
                  const postPlan = await plans.findPlanSummary(
                    tenantId,
                    run.planId
                  )
                  const effectivePost = postPlan
                    ? effectivePlanStatus(postPlan.status)
                    : null
                  if (postPlan && effectivePost !== prePlanStatus) {
                    simPlanStatus.set(run.planId, effectivePost!)
                    if (effectivePost === 'completed') {
                      recordPlanCompletionChanges(run.planId, prePlanStatus)
                    } else {
                      changes.push({
                        record: `plan:${run.planId}`,
                        from: prePlanStatus,
                        to: effectivePost!,
                        reason: `All Runs pinned to Plan ${run.planId} reached terminal state with at least one completed.`,
                      })
                    }
                  }
                }
              }
            }

            if (completionBlocker) {
              warnOnce(completionBlocker)
            }
          }
        } else if (
          !hasRunWorkRecorded &&
          (issueIsDone || hasAnyMergedPrOnIssue)
        ) {
          warnOnce(
            `Run ${run.id} has no work recorded; left ${currentRunStatus}.`
          )
        } else {
          warnOnce(
            `Run ${run.id} (${issue?.identifier ?? run.issueId}) left ${currentRunStatus}: linked Issue is not done and no merged pull request exists.`
          )
        }
      } else if (isSuccessfulRun(run)) {
        // Already-completed successful Run from before Phase 1: cascade Issue and Plan.
        // Goal derivation runs strictly forward-only in step 3.
        const issueNeedsTransition =
          Boolean(issue) &&
          preIssueCategory !== 'completed' &&
          preIssueCategory !== 'canceled'
        const pinnedRunsForPlan =
          run.planId && hasKnownPlan
            ? allProjectRuns
                .filter((candidate) => candidate.planId === run.planId)
                .map(
                  (candidate) =>
                    simRunState.get(candidate.id) ?? {
                      status: candidate.status,
                      result: candidate.result,
                    }
                )
            : []
        const planCanComplete =
          Boolean(run.planId && hasKnownPlan) &&
          shouldCompletePlanFromRuns(prePlanStatus, pinnedRunsForPlan)

        if (dryRun) {
          if (issue && issueNeedsTransition) {
            simIssueCategory.set(issue.id, 'completed')
            changes.push({
              record: `issue:${issue.identifier}`,
              from: preIssueStatus,
              to: 'completed',
              reason: `Run ${run.id} is already completed.`,
            })
          }
          if (run.planId && planCanComplete) {
            simPlanStatus.set(run.planId, 'completed')
            recordPlanCompletionChanges(run.planId, prePlanStatus)
          }
        } else if (issueNeedsTransition || planCanComplete) {
          const res = await cascadeRunCompleted(tenantId, run.id, {
            organizationId,
            cascadeGoal: false,
          })
          if (res.issueTransitioned && issue) {
            const postIssue = await prisma.issue.findFirst({
              where: { tenantId, id: issue.id, deletedAt: null },
              select: {
                status: true,
                workflowState: { select: { category: true } },
              },
            })
            if (postIssue) {
              simIssueCategory.set(issue.id, postIssue.workflowState.category)
            }
            changes.push({
              record: `issue:${issue.identifier}`,
              from: preIssueStatus,
              to: postIssue?.workflowState.category ?? 'completed',
              reason: `Run ${run.id} is already completed.`,
            })
          }
          if (res.planCompleted && run.planId) {
            simPlanStatus.set(run.planId, 'completed')
            recordPlanCompletionChanges(run.planId, prePlanStatus)
          }
        }
      }
    } catch (error) {
      if (dryRun) throw error
      warnOnce(
        `Run ${run.id} could not be reconciled: ${formatUnexpectedError(error)}`
      )
    }
  }

  // If Runs just exhausted the time guard and final-phase work remains, return
  // the last Run id so the next call skips all Runs and finishes Plan links & Goals.
  if (
    !dryRun &&
    workUnitsProcessed > 0 &&
    isTimeBudgetExceeded() &&
    lastProcessedRunId !== null &&
    (plansInScope.length > 0 || goalsInScope.length > 0)
  ) {
    return makeBatchResult(lastProcessedRunId)
  }

  // 2. Link Plans to the Issue, Goal, and Run of their pinned Runs when missing
  // (runs in the final batch for apply, or always for dryRun).
  const seenLinkChanges = new Set<string>()
  const plansToLink = dryRun
    ? plansInScope
    : cursorState.phase === 'goals'
      ? []
      : cursorState.phase === 'plans'
        ? plansInScope.filter((plan) => plan.id > cursorState.afterId)
        : plansInScope

  let lastProcessedPlanId: string | null = null
  for (const plan of plansToLink) {
    const pinnedRuns = runsInScope.filter((run) => run.planId === plan.id)
    if (pinnedRuns.length === 0) {
      lastProcessedPlanId = plan.id
      continue
    }

    const existingLinks: DocumentLink[] = simAssociations
      .filter((a) => a.planId === plan.id)
      .map((a) => ({
        targetType: a.targetType as DocumentLink['targetType'],
        targetId: a.targetId,
        relation: a.relation as DocumentLink['relation'],
      }))
    const missingLinks: DocumentLink[] = []

    const ensureLink = (
      targetType: DocumentLink['targetType'],
      targetId: string,
      relation: DocumentLink['relation'],
      acceptRelations: readonly string[] = [relation]
    ) => {
      const alreadyPresent =
        existingLinks.some(
          (link) =>
            link.targetType === targetType &&
            link.targetId === targetId &&
            acceptRelations.includes(link.relation)
        ) ||
        missingLinks.some(
          (link) =>
            link.targetType === targetType &&
            link.targetId === targetId &&
            acceptRelations.includes(link.relation)
        )
      if (!alreadyPresent) {
        missingLinks.push({ targetType, targetId, relation })
      }
    }

    for (const run of pinnedRuns) {
      ensureLink('run', run.id, 'plans')
      ensureLink('issue', run.issueId, 'plans')
      const issue = issueById.get(run.issueId)
      if (issue?.goalId) {
        ensureLink('goal', issue.goalId, 'primary_plan', [
          'primary_plan',
          'plans',
        ])
      }
    }

    if (missingLinks.length === 0) {
      lastProcessedPlanId = plan.id
      continue
    }

    if (!dryRun && workUnitsProcessed > 0 && isTimeBudgetExceeded()) {
      const resumeCursor =
        lastProcessedPlanId !== null
          ? `${PLAN_CURSOR_PREFIX}${lastProcessedPlanId}`
          : lastProcessedRunId
      if (resumeCursor !== null) {
        return makeBatchResult(resumeCursor)
      }
    }

    let appliedLinks = dedupeDocumentLinks(missingLinks)
    if (!dryRun) {
      const mergedLinks = dedupeDocumentLinks([
        ...existingLinks,
        ...missingLinks,
      ])
      let linksRes = await plans.linksUpdate(
        organizationId,
        projectId,
        plan.id,
        mergedLinks
      )
      if (
        linksRes.error &&
        missingLinks.some(
          (link) =>
            link.targetType === 'goal' && link.relation === 'primary_plan'
        ) &&
        `${linksRes.error.message} ${linksRes.error.description ?? ''}`.includes(
          'already has a primary plan'
        )
      ) {
        appliedLinks = dedupeDocumentLinks(
          missingLinks.map((link) =>
            link.targetType === 'goal' && link.relation === 'primary_plan'
              ? { ...link, relation: 'plans' as const }
              : link
          )
        ).filter(
          (link) =>
            !existingLinks.some(
              (existing) =>
                existing.targetType === link.targetType &&
                existing.targetId === link.targetId &&
                existing.relation === link.relation
            )
        )
        const fallbackLinks = dedupeDocumentLinks([
          ...existingLinks,
          ...appliedLinks,
        ])
        linksRes = await plans.linksUpdate(
          organizationId,
          projectId,
          plan.id,
          fallbackLinks
        )
        if (!linksRes.error) {
          warnOnce(
            `Goal already has a primary plan; attached Plan ${plan.id} with relation "plans" instead.`
          )
        }
      }
      workUnitsProcessed += 1
      lastProcessedPlanId = plan.id
      if (linksRes.error) {
        warnOnce(
          `Could not update associations for Plan ${plan.id}: ${linksRes.error.message}`
        )
        continue
      }
    } else {
      lastProcessedPlanId = plan.id
    }

    for (const link of appliedLinks) {
      const linkChangeKey = `${plan.id}:${link.targetType}:${link.targetId}:${link.relation}`
      if (seenLinkChanges.has(linkChangeKey)) continue
      seenLinkChanges.add(linkChangeKey)
      const alreadyInSim = simAssociations.some(
        (a) =>
          a.planId === plan.id &&
          a.targetType === link.targetType &&
          a.targetId === link.targetId &&
          a.relation === link.relation
      )
      if (!alreadyInSim) {
        simAssociations.push({
          planId: plan.id,
          targetType: link.targetType,
          targetId: link.targetId,
          relation: link.relation,
        })
      }
      changes.push({
        record: `plan:${plan.id}`,
        from: null,
        to: `link:${link.targetType}:${link.targetId}:${link.relation}`,
        reason: `Pinned Run links Plan ${plan.id} to ${link.targetType} ${link.targetId}.`,
      })
    }
  }

  // 2c. Issue status follows linked closing pull requests: a merged one means
  // Done, an open one means In review. Forward-only and idempotent, so it runs
  // in every batch; canceled and completed Issues are never touched.
  {
    const candidateIssues = issuesInScope.filter(
      (issue) =>
        issue.archivedAt == null &&
        !['completed', 'canceled'].includes(
          simIssueCategory.get(issue.id) ?? issue.workflowState.category
        )
    )
    const prLinks =
      candidateIssues.length === 0
        ? []
        : await prisma.workItemDevelopmentLink.findMany({
            where: {
              tenantId,
              workItemId: { in: candidateIssues.map((issue) => issue.id) },
              kind: 'pull-request',
              tier: 'closing',
              state: { in: ['open', 'merged'] },
            },
            select: { workItemId: true, state: true },
          })
    for (const issue of candidateIssues) {
      const states = prLinks
        .filter((link) => link.workItemId === issue.id)
        .map((link) => link.state)
      const target = states.includes('open')
        ? 'in-review'
        : states.includes('merged')
          ? 'done'
          : null
      if (!target) continue
      if (target === 'in-review' && issue.status === 'in-review') continue
      if (dryRun) {
        simIssueCategory.set(
          issue.id,
          target === 'done' ? 'completed' : 'started'
        )
        changes.push({
          record: `issue:${issue.identifier}`,
          from: issue.status,
          to: target,
          reason: `Linked pull request is ${target === 'done' ? 'merged' : 'open'}.`,
        })
        continue
      }
      const [advanced] = await issuesService.advanceForDeliverySafely(
        organizationId,
        [issue.id],
        target,
        { type: 'system', id: 'plan-reconcile' }
      )
      if (advanced?.moved) {
        simIssueCategory.set(
          issue.id,
          target === 'done' ? 'completed' : 'started'
        )
        changes.push({
          record: `issue:${issue.identifier}`,
          from: advanced.from,
          to: advanced.to,
          reason: `Linked pull request is ${target === 'done' ? 'merged' : 'open'}.`,
        })
      }
    }
  }

  // 3. Phase 1 Rule 5 (Goal status derivation via D03) for every Goal in scope
  // (runs in the final batch for apply, or always for dryRun).
  // Reconcile is strictly forward-only: it completes open Goals whose active
  // member Issues are all terminal (with at least one completed) and never
  // reopens a completed Goal, warning instead.
  const goalsToProcess = dryRun
    ? goalsInScope
    : cursorState.phase === 'goals'
      ? goalsInScope.filter((goal) => goal.id > cursorState.afterId)
      : goalsInScope

  let lastProcessedGoalId: string | null = null
  for (const goal of goalsToProcess) {
    if (goal.status === 'canceled') {
      lastProcessedGoalId = goal.id
      continue
    }
    if (!dryRun && workUnitsProcessed > 0 && isTimeBudgetExceeded()) {
      const resumeCursor =
        lastProcessedGoalId !== null
          ? `${GOAL_CURSOR_PREFIX}${lastProcessedGoalId}`
          : lastProcessedPlanId !== null
            ? `${PLAN_CURSOR_PREFIX}${lastProcessedPlanId}`
            : lastProcessedRunId
      if (resumeCursor !== null) {
        return makeBatchResult(resumeCursor)
      }
    }

    const goalLabel =
      goal.key && goal.key !== goal.id ? `${goal.key} (${goal.id})` : goal.id
    if (goal.status === 'completed') {
      const activeMembers = dryRun
        ? allProjectIssues.filter(
            (issue) => issue.goalId === goal.id && issue.archivedAt == null
          )
        : await prisma.issue.findMany({
            where: {
              tenantId,
              goalId: goal.id,
              deletedAt: null,
              archivedAt: null,
            },
            select: {
              id: true,
              workflowState: { select: { category: true } },
            },
          })
      const openCount = activeMembers.filter((member) => {
        const category = dryRun
          ? (simIssueCategory.get(member.id) ?? member.workflowState.category)
          : member.workflowState.category
        return category !== 'completed' && category !== 'canceled'
      }).length
      if (openCount > 0) {
        warnOnce(
          `Goal ${goalLabel} is completed but has ${openCount} open ${openCount === 1 ? 'Issue' : 'Issues'}.`
        )
      }
      workUnitsProcessed += 1
      lastProcessedGoalId = goal.id
      continue
    }
    if (dryRun) {
      const members = allProjectIssues.filter(
        (issue) => issue.goalId === goal.id && issue.archivedAt == null
      )
      const categories = members.map(
        (member) =>
          simIssueCategory.get(member.id) ?? member.workflowState.category
      )
      const nextStatus = deriveNextGoalStatus(goal.status, categories, {
        allowReopen: false,
      })
      if (nextStatus === 'completed') {
        changes.push({
          record: `goal:${goal.id}`,
          from: goal.status,
          to: nextStatus,
          reason:
            'All member Issues of Goal are terminal with at least one completed (D03).',
        })
      }
    } else {
      const goalRes = await cascadeGoalStatus(tenantId, goal.id, {
        organizationId,
        allowReopen: false,
      })
      if (
        (goalRes.updated && goalRes.nextStatus === 'completed') ||
        (goal.status === 'open' && goalRes.nextStatus === 'completed')
      ) {
        changes.push({
          record: `goal:${goal.id}`,
          from: goal.status,
          to: 'completed',
          reason:
            'All member Issues of Goal are terminal with at least one completed (D03).',
        })
      }
    }
    workUnitsProcessed += 1
    lastProcessedGoalId = goal.id
  }

  // 4. Suspected duplicate Issues (report-only, never mutated; emitted once on completion).
  for (const warning of detectSuspectedDuplicateIssues(
    issuesInScope,
    allProjectIssues
  )) {
    warnOnce(warning)
  }

  return makeBatchResult(null)
}

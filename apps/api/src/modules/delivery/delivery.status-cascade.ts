import {
  isSuccessfulRun,
  isTerminalRun,
  type RunStatus,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'
import { recordEntityEvent, SYSTEM_ACTOR } from '../projects/project-activity.js'
import { canTransitionRun, isTerminalRunStatus } from './delivery.lifecycle.js'

const log = getLogger('delivery-status-cascade')

export const TERMINAL_BRIEF_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'failed',
  'canceled',
  'cancelled',
])

const IMPLEMENTATION_RUN_PATH: readonly RunStatus[] = [
  'proposed',
  'planning',
  'ready',
  'implementing',
]

const TERMINAL_ISSUE_CATEGORIES: ReadonlySet<string> = new Set([
  'completed',
  'canceled',
])

function now(): bigint {
  return toDbUnixSeconds(nowUnixSeconds())
}

async function runInTransaction<T>(
  tx: Prisma.TransactionClient | undefined,
  callback: (client: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  if (tx) return callback(tx)
  return prisma.$transaction((client) => callback(client))
}

/**
 * Returns true when every non-superseded Brief in the set has reached a
 * terminal status and at least one Brief completed.
 */
export function shouldCompleteFromBriefs(
  briefs: ReadonlyArray<{ status: string }>
): boolean {
  const active = briefs.filter((brief) => brief.status !== 'superseded')
  if (active.length === 0) return false
  let hasCompleted = false
  for (const brief of active) {
    if (brief.status === 'completed') hasCompleted = true
    else if (!TERMINAL_BRIEF_STATUSES.has(brief.status)) return false
  }
  return hasCompleted
}

/**
 * Computes the valid lifecycle hops from a pre-implementation Run status into
 * `implementing` using `canTransitionRun` (`proposed -> planning -> ready -> implementing`).
 * Returns an empty list if the Run is already implementing, verifying, blocked, or terminal.
 */
export function planRunImplementationHops(currentStatus: string): RunStatus[] {
  const index = IMPLEMENTATION_RUN_PATH.indexOf(currentStatus as RunStatus)
  if (index < 0 || index === IMPLEMENTATION_RUN_PATH.length - 1) return []
  const hops: RunStatus[] = []
  let from = IMPLEMENTATION_RUN_PATH[index]!
  for (let i = index + 1; i < IMPLEMENTATION_RUN_PATH.length; i += 1) {
    const to = IMPLEMENTATION_RUN_PATH[i]!
    if (!canTransitionRun(from, to)) return []
    hops.push(to)
    from = to
  }
  return hops
}

/**
 * Derives the next status for a Goal from its current status and the workflow
 * state categories of its non-deleted member Issues (Decision D03).
 * Returns `null` when no status change should occur.
 */
export function deriveNextGoalStatus(
  currentStatus: string,
  memberCategories: readonly string[]
): 'open' | 'completed' | null {
  if (currentStatus === 'canceled') return null
  if (memberCategories.length === 0) return null
  const allTerminal = memberCategories.every((category) =>
    TERMINAL_ISSUE_CATEGORIES.has(category)
  )
  const hasCompleted = memberCategories.some(
    (category) => category === 'completed'
  )
  if (currentStatus === 'open') {
    return allTerminal && hasCompleted ? 'completed' : null
  }
  if (currentStatus === 'completed') {
    return !allTerminal ? 'open' : null
  }
  return null
}

export type BriefTerminalCascadeResult = {
  stepUpdated: boolean
  phaseUpdated: boolean
}

/**
 * Rule 2: When every non-superseded Brief on a RunStep (`stepId`) or PlanPhase
 * (`phaseId`) is terminal and at least one is `completed`, move the Step to
 * `completed` (emitting `step.status-changed`) and the PlanPhase to `done`.
 */
export async function cascadeBriefTerminal(
  tenantId: string,
  briefId: string,
  tx?: Prisma.TransactionClient
): Promise<BriefTerminalCascadeResult> {
  return runInTransaction(tx, async (client) => {
    const brief = await client.brief.findFirst({
      where: { tenantId, id: briefId },
      select: {
        id: true,
        runId: true,
        stepId: true,
        phaseId: true,
        status: true,
      },
    })
    if (!brief) return { stepUpdated: false, phaseUpdated: false }

    const timestamp = now()
    let stepUpdated = false
    let phaseUpdated = false

    if (brief.stepId) {
      const step = await client.runStep.findFirst({
        where: { tenantId, id: brief.stepId },
        select: {
          id: true,
          runId: true,
          status: true,
          finishedAt: true,
          run: {
            select: {
              id: true,
              projectId: true,
              issueId: true,
              status: true,
            },
          },
        },
      })
      if (
        step &&
        step.status !== 'completed' &&
        step.status !== 'canceled' &&
        step.run.status !== 'canceled' &&
        step.run.status !== 'failed'
      ) {
        const stepBriefs = await client.brief.findMany({
          where: { tenantId, stepId: step.id },
          select: { status: true },
        })
        if (shouldCompleteFromBriefs(stepBriefs)) {
          await client.runStep.update({
            where: { id: step.id },
            data: {
              status: 'completed',
              ...(step.finishedAt === null ? { finishedAt: timestamp } : {}),
              updatedAt: timestamp,
            },
          })
          await client.deliveryEvent.create({
            data: {
              id: generateId('deliveryEvent'),
              tenantId,
              projectId: step.run.projectId,
              issueId: step.run.issueId,
              runId: step.run.id,
              subjectType: 'step',
              subjectId: step.id,
              stepId: step.id,
              briefId: brief.id,
              executionId: null,
              reportId: null,
              eventType: 'step.status-changed',
              actorType: 'system',
              actorUserId: null,
              actorExecutionId: null,
              metadata: { fromStatus: step.status, toStatus: 'completed' },
              occurredAt: timestamp,
              createdAt: timestamp,
            },
          })
          stepUpdated = true
        }
      }
    }

    if (brief.phaseId) {
      const phase = await client.planPhase.findFirst({
        where: { tenantId, id: brief.phaseId },
        select: { id: true, status: true },
      })
      if (phase && phase.status !== 'done' && phase.status !== 'canceled') {
        const phaseBriefs = await client.brief.findMany({
          where: { tenantId, phaseId: phase.id },
          select: { status: true },
        })
        if (shouldCompleteFromBriefs(phaseBriefs)) {
          await client.planPhase.update({
            where: { id: phase.id },
            data: {
              status: 'done',
              updatedAt: timestamp,
            },
          })
          phaseUpdated = true
        }
      }
    }

    return { stepUpdated, phaseUpdated }
  })
}

export type ExecutionReportCascadeResult = {
  briefUpdated: boolean
  briefStatus: string | null
  stepUpdated: boolean
  phaseUpdated: boolean
}

/**
 * Rule 1 (+ Rule 2): On a finalized ExecutionReport:
 * - `completed` -> Brief becomes `completed` (sets `closedAt` if null), then cascades Step/Phase.
 * - `failed` | `blocked` -> Brief becomes `failed` (keeps `closedAt` unset for retries) only if
 *   no other attempt on the Brief completed and the Brief is not already `completed`; then cascades Step/Phase.
 * - `partial` -> leaves Brief unchanged and never regresses it.
 * - `superseded` Briefs are never modified.
 */
export async function cascadeExecutionReportFinal(
  tenantId: string,
  executionId: string,
  reportResult: string | null | undefined,
  tx?: Prisma.TransactionClient
): Promise<ExecutionReportCascadeResult> {
  const noop: ExecutionReportCascadeResult = {
    briefUpdated: false,
    briefStatus: null,
    stepUpdated: false,
    phaseUpdated: false,
  }
  if (
    reportResult !== 'completed' &&
    reportResult !== 'failed' &&
    reportResult !== 'blocked'
  ) {
    return noop
  }

  return runInTransaction(tx, async (client) => {
    const execution = await client.execution.findFirst({
      where: { tenantId, id: executionId },
      select: { id: true, briefId: true },
    })
    if (!execution?.briefId) return noop

    const brief = await client.brief.findFirst({
      where: { tenantId, id: execution.briefId },
      select: {
        id: true,
        runId: true,
        stepId: true,
        phaseId: true,
        status: true,
        closedAt: true,
      },
    })
    if (!brief || brief.status === 'superseded') return noop

    const timestamp = now()

    if (reportResult === 'completed') {
      const needsUpdate = brief.status !== 'completed' || brief.closedAt === null
      if (needsUpdate) {
        await client.brief.update({
          where: { id: brief.id },
          data: {
            status: 'completed',
            ...(brief.closedAt === null ? { closedAt: timestamp } : {}),
            updatedAt: timestamp,
          },
        })
      }
      const terminal = await cascadeBriefTerminal(tenantId, brief.id, client)
      return {
        briefUpdated: brief.status !== 'completed',
        briefStatus: 'completed',
        ...terminal,
      }
    }

    // `failed` or `blocked`: never regress an already completed Brief.
    if (brief.status === 'completed') {
      return {
        briefUpdated: false,
        briefStatus: brief.status,
        stepUpdated: false,
        phaseUpdated: false,
      }
    }

    const attempts = await client.execution.findMany({
      where: { tenantId, briefId: brief.id },
      select: {
        id: true,
        reportResult: true,
        reports: {
          where: { status: 'final' },
          select: { result: true },
        },
      },
    })
    const anotherAttemptCompleted = attempts.some(
      (attempt) =>
        attempt.id !== execution.id &&
        (attempt.reportResult === 'completed' ||
          attempt.reports.some((report) => report.result === 'completed'))
    )
    if (anotherAttemptCompleted) {
      return {
        briefUpdated: false,
        briefStatus: brief.status,
        stepUpdated: false,
        phaseUpdated: false,
      }
    }

    const briefUpdated = brief.status !== 'failed'
    if (briefUpdated) {
      // Keep closedAt null so follow-up retry attempts can still join a failed Brief.
      await client.brief.update({
        where: { id: brief.id },
        data: {
          status: 'failed',
          updatedAt: timestamp,
        },
      })
    }
    const terminal = await cascadeBriefTerminal(tenantId, brief.id, client)
    return {
      briefUpdated,
      briefStatus: 'failed',
      ...terminal,
    }
  })
}

export type ImplementationStartCascadeResult = {
  runStatusHops: RunStatus[]
  activatedPlanIds: string[]
  acceptedDecisionIds: string[]
}

/**
 * Rule 3 (Decision D02): When implementation begins on a Run (first Execution
 * bound to a Brief of the Run, or Run transitioning into `implementing`):
 * - Advances the Run along `proposed -> planning -> ready -> implementing` where
 *   `canTransitionRun` allows, writing Run activity and delivery events as system.
 * - Activates any `draft` Plan pinned on `run.planId` or associated with `run.issueId` / `run.id`.
 * - Accepts every `proposed` Decision scoped to the Run, those Plans, or their phases
 *   through the existing `updateDecision` path.
 */
export async function cascadeImplementationStart(
  tenantId: string,
  runId: string,
  options: { organizationId?: string } = {}
): Promise<ImplementationStartCascadeResult> {
  const timestamp = now()

  const txResult = await prisma.$transaction(async (tx) => {
    const run = await tx.run.findFirst({
      where: { tenantId, id: runId },
      select: {
        id: true,
        projectId: true,
        issueId: true,
        planId: true,
        status: true,
        startedAt: true,
      },
    })
    if (!run || isTerminalRunStatus(run.status)) {
      return null
    }

    const organizationId =
      options.organizationId ??
      (
        await tx.tenant.findUnique({
          where: { id: tenantId },
          select: { organizationId: true },
        })
      )?.organizationId ??
      null

    const hops = planRunImplementationHops(run.status)
    if (hops.length > 0) {
      const finalStatus = hops[hops.length - 1]!
      await tx.run.update({
        where: { id: run.id },
        data: {
          status: finalStatus,
          ...(run.startedAt === null ? { startedAt: timestamp } : {}),
          updatedAt: timestamp,
        },
      })
      let previous = run.status
      for (const next of hops) {
        await recordEntityEvent(tx, {
          tenantId,
          entityType: 'run',
          entityId: run.id,
          actor: SYSTEM_ACTOR,
          createdAt: timestamp,
          type: 'status_changed',
          from: previous,
          to: next,
        })
        await tx.deliveryEvent.create({
          data: {
            id: generateId('deliveryEvent'),
            tenantId,
            projectId: run.projectId,
            issueId: run.issueId,
            runId: run.id,
            subjectType: 'run',
            subjectId: run.id,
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

    const planIds = new Set<string>()
    if (run.planId) planIds.add(run.planId)
    const associations = await tx.planAssociation.findMany({
      where: {
        tenantId,
        OR: [
          { targetType: 'issue', targetId: run.issueId },
          { targetType: 'run', targetId: run.id },
        ],
      },
      select: { planId: true },
    })
    for (const association of associations) {
      planIds.add(association.planId)
    }

    const planIdList = [...planIds]
    const activatedPlanIds: string[] = []
    if (planIdList.length > 0) {
      const draftPlans = await tx.plan.findMany({
        where: {
          tenantId,
          id: { in: planIdList },
          status: 'draft',
        },
        select: { id: true },
      })
      for (const plan of draftPlans) {
        await tx.plan.update({
          where: { id: plan.id },
          data: { status: 'active', updatedAt: timestamp },
        })
        await recordEntityEvent(tx, {
          tenantId,
          entityType: 'plan',
          entityId: plan.id,
          actor: SYSTEM_ACTOR,
          createdAt: timestamp,
          type: 'status_changed',
          from: 'draft',
          to: 'active',
          metadata: { runId: run.id },
        })
        activatedPlanIds.push(plan.id)
      }
    }

    const phases =
      planIdList.length > 0
        ? await tx.planPhase.findMany({
            where: { tenantId, planId: { in: planIdList } },
            select: { id: true },
          })
        : []
    const phaseIds = phases.map((phase) => phase.id)

    const decisionScopes: Prisma.DecisionWhereInput[] = [{ runId: run.id }]
    if (planIdList.length > 0)
      decisionScopes.push({ planId: { in: planIdList } })
    if (phaseIds.length > 0) decisionScopes.push({ phaseId: { in: phaseIds } })

    const proposedDecisions = await tx.decision.findMany({
      where: {
        tenantId,
        status: 'proposed',
        OR: decisionScopes,
      },
      select: { id: true, runId: true, stepId: true },
    })

    return {
      run,
      organizationId,
      runStatusHops: hops,
      activatedPlanIds,
      proposedDecisions,
    }
  })

  if (!txResult) {
    return {
      runStatusHops: [],
      activatedPlanIds: [],
      acceptedDecisionIds: [],
    }
  }

  const acceptedDecisionIds: string[] = []
  if (txResult.proposedDecisions.length > 0 && txResult.organizationId) {
    const { updateDecision } = await import('./delivery.plan-service.js')
    for (const decision of txResult.proposedDecisions) {
      const updated = await updateDecision(
        txResult.organizationId,
        decision.id,
        { status: 'accepted' }
      )
      if (updated.error) {
        log.warn(
          {
            runId: txResult.run.id,
            decisionId: decision.id,
            error: updated.error,
          },
          'cascade_decision_accept_failed'
        )
        continue
      }
      acceptedDecisionIds.push(decision.id)
      if (decision.runId === null) {
        // updateDecision emits decision.accepted only when decision.runId !== null;
        // mirror the system acceptance audit event on the triggering Run.
        await prisma.deliveryEvent.create({
          data: {
            id: generateId('deliveryEvent'),
            tenantId,
            projectId: txResult.run.projectId,
            issueId: txResult.run.issueId,
            runId: txResult.run.id,
            subjectType: 'decision',
            subjectId: decision.id,
            stepId: decision.stepId,
            briefId: null,
            executionId: null,
            reportId: null,
            eventType: 'decision.accepted',
            actorType: 'system',
            actorUserId: null,
            actorExecutionId: null,
            metadata: { fromStatus: 'proposed', toStatus: 'accepted' },
            occurredAt: timestamp,
            createdAt: timestamp,
          },
        })
      }
    }
  }

  return {
    runStatusHops: txResult.runStatusHops,
    activatedPlanIds: txResult.activatedPlanIds,
    acceptedDecisionIds,
  }
}

/**
 * Rule 3 entry point for Brief-bound Executions: triggers `cascadeImplementationStart`
 * when the Run is still pre-implementation (`proposed | planning | ready`) or when
 * this is the first Brief-bound Execution on an `implementing` Run. Subsequent
 * Brief-bound Executions on an already-implementing Run are skipped so later
 * mid-implementation `proposed` Decisions are not auto-accepted.
 */
export async function cascadeBriefExecutionBound(
  tenantId: string,
  runId: string,
  _executionId: string,
  options: { organizationId?: string } = {}
): Promise<ImplementationStartCascadeResult | null> {
  const run = await prisma.run.findFirst({
    where: { tenantId, id: runId },
    select: { id: true, status: true },
  })
  if (!run || isTerminalRunStatus(run.status)) return null
  if (run.status === 'blocked' || run.status === 'verifying') return null

  const needsRunAdvance = planRunImplementationHops(run.status).length > 0
  if (!needsRunAdvance) {
    const briefBoundCount = await prisma.execution.count({
      where: { tenantId, runId, briefId: { not: null } },
    })
    if (briefBoundCount > 1) return null
  }

  return cascadeImplementationStart(tenantId, runId, options)
}

export type GoalCascadeResult = {
  updated: boolean
  previousStatus: string | null
  nextStatus: string | null
}

/**
 * Rule 5 (Decision D03): Re-evaluates a Goal (`ms_`) from its non-deleted member Issues.
 * - `open` -> `completed` when >= 1 member Issue exists, all are `completed` or `canceled`,
 *   and at least one is `completed`. Appends `GoalEvent` (actor system) and `goal.completed` outbox event.
 * - `completed` -> `open` when any non-deleted member Issue is in a non-terminal state.
 *   Clears `completedAt` and appends `GoalEvent` (actor system).
 * - `canceled` Goals and Goals with 0 Issues are never modified.
 */
export async function cascadeGoalStatus(
  tenantId: string,
  goalId: string,
  options: { organizationId?: string } = {},
  tx?: Prisma.TransactionClient
): Promise<GoalCascadeResult> {
  return runInTransaction(tx, async (client) => {
    const goal = await client.goal.findFirst({
      where: { tenantId, id: goalId, deletedAt: null },
      select: { id: true, projectId: true, status: true },
    })
    if (!goal || goal.status === 'canceled') {
      return {
        updated: false,
        previousStatus: goal?.status ?? null,
        nextStatus: goal?.status ?? null,
      }
    }

    const members = await client.issue.findMany({
      where: { tenantId, goalId: goal.id, deletedAt: null },
      select: {
        id: true,
        workflowState: { select: { category: true } },
      },
    })
    const categories = members.map((member) => member.workflowState.category)
    const nextStatus = deriveNextGoalStatus(goal.status, categories)
    if (!nextStatus || nextStatus === goal.status) {
      return {
        updated: false,
        previousStatus: goal.status,
        nextStatus: goal.status,
      }
    }

    const timestamp = now()
    await client.goal.update({
      where: { id: goal.id },
      data: {
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? timestamp : null,
        updatedAt: timestamp,
      },
    })
    await client.goalEvent.create({
      data: {
        id: generateId('goalEvent'),
        tenantId,
        goalId: goal.id,
        actorUserId: null,
        type: 'status-changed',
        fromValue: goal.status,
        toValue: nextStatus,
        createdAt: timestamp,
      },
    })

    if (nextStatus === 'completed') {
      const organizationId =
        options.organizationId ??
        (
          await client.tenant.findUnique({
            where: { id: tenantId },
            select: { organizationId: true },
          })
        )?.organizationId ??
        null
      if (organizationId && typeof automation.appendOutboxEvent === 'function') {
        await automation.appendOutboxEvent(client, {
          tenantId,
          type: 'goal.completed',
          subjectType: 'goal',
          subjectId: goal.id,
          payload: {
            organizationId,
            projectId: goal.projectId,
            goalId: goal.id,
          },
          causationDepth: 0,
        })
      }
    }

    return {
      updated: true,
      previousStatus: goal.status,
      nextStatus,
    }
  })
}

/**
 * Looks up an Issue's `goalId` and cascades that Goal if attached.
 */
export async function cascadeGoalStatusForIssue(
  tenantId: string,
  issueId: string,
  options: { organizationId?: string } = {}
): Promise<GoalCascadeResult | null> {
  const issue = await prisma.issue.findFirst({
    where: { tenantId, id: issueId, deletedAt: null },
    select: { goalId: true },
  })
  if (!issue?.goalId) return null
  return cascadeGoalStatus(tenantId, issue.goalId, options)
}

export type RunCompletedCascadeResult = {
  issueTransitioned: boolean
  planCompleted: boolean
  goalResult: GoalCascadeResult | null
}

/**
 * Rule 4 (+ Rule 5): When a Run finishes with `status === 'completed'` and
 * `result === 'completed'`:
 * - Transitions the Run's Issue to the project's default completed-category
 *   workflow state if not already completed or canceled (unless `skipIssueTransition`
 *   is set because the caller already handled Issue lifecycle inside its transaction).
 * - Completes `run.planId` if every Run pinned to that Plan is terminal and at
 *   least one succeeded, recording a system `plan.status_changed` activity event.
 * - Cascades the Issue's Goal if the Issue moved to completed (or `cascadeGoal: true`).
 */
export async function cascadeRunCompleted(
  tenantId: string,
  runId: string,
  options: {
    organizationId?: string
    skipIssueTransition?: boolean
    cascadeGoal?: boolean
  } = {}
): Promise<RunCompletedCascadeResult> {
  const noop: RunCompletedCascadeResult = {
    issueTransitioned: false,
    planCompleted: false,
    goalResult: null,
  }
  const run = await prisma.run.findFirst({
    where: { tenantId, id: runId },
    select: {
      id: true,
      projectId: true,
      issueId: true,
      planId: true,
      status: true,
      result: true,
    },
  })
  if (!run || !isSuccessfulRun(run)) {
    return noop
  }

  const organizationId =
    options.organizationId ??
    (
      await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { organizationId: true },
      })
    )?.organizationId ??
    undefined

  let issueTransitioned = false
  if (!options.skipIssueTransition && organizationId) {
    try {
      const issues = await import('../issues/index.js')
      await prisma.$transaction(async (tx) => {
        const before = await tx.issue.findFirst({
          where: { tenantId, id: run.issueId, deletedAt: null },
          select: {
            status: true,
            workflowState: { select: { category: true } },
          },
        })
        if (
          before &&
          before.workflowState &&
          TERMINAL_ISSUE_CATEGORIES.has(before.workflowState.category)
        ) {
          return
        }
        const issueTx = issues.createIssueTransaction(tx)
        const transition = await issues.transitionForDelivery(
          organizationId,
          run.issueId,
          'completed',
          issueTx,
          null
        )
        if (transition.error) {
          log.warn(
            { runId: run.id, issueId: run.issueId, error: transition.error },
            'cascade_run_completed_issue_transition_failed'
          )
          return
        }
        if (!before || transition.data.status !== before.status) {
          issueTransitioned = true
        }
      })
    } catch (error) {
      log.warn(
        { runId: run.id, issueId: run.issueId, err: error },
        'cascade_run_completed_issue_transition_threw'
      )
    }
  }

  let planCompleted = false
  if (run.planId) {
    const planId = run.planId
    const timestamp = now()
    await prisma.$transaction(async (tx) => {
      const plan = await tx.plan.findFirst({
        where: { tenantId, id: planId },
        select: { id: true, status: true },
      })
      if (!plan || plan.status === 'completed' || plan.status === 'superseded') {
        return
      }
      const pinnedRuns = await tx.run.findMany({
        where: { tenantId, planId: plan.id },
        select: { id: true, status: true, result: true },
      })
      const allTerminal =
        pinnedRuns.length > 0 && pinnedRuns.every(isTerminalRun)
      const anySucceeded = pinnedRuns.some(isSuccessfulRun)
      if (!allTerminal || !anySucceeded) return

      await tx.plan.update({
        where: { id: plan.id },
        data: { status: 'completed', updatedAt: timestamp },
      })
      await recordEntityEvent(tx, {
        tenantId,
        entityType: 'plan',
        entityId: plan.id,
        actor: SYSTEM_ACTOR,
        createdAt: timestamp,
        type: 'status_changed',
        from: plan.status ?? null,
        to: 'completed',
        metadata: { runId: run.id },
      })
      planCompleted = true
    })
  }

  let goalResult: GoalCascadeResult | null = null
  const shouldCascadeGoal = options.cascadeGoal ?? issueTransitioned
  if (shouldCascadeGoal) {
    goalResult = await cascadeGoalStatusForIssue(tenantId, run.issueId, {
      organizationId,
    })
  }

  return { issueTransitioned, planCompleted, goalResult }
}

// ---------------------------------------------------------------------------
// Best-effort wrappers: cascade failures are logged and never fail the caller.
// ---------------------------------------------------------------------------

export async function cascadeBriefTerminalSafely(
  tenantId: string,
  briefId: string
): Promise<BriefTerminalCascadeResult | null> {
  try {
    return await cascadeBriefTerminal(tenantId, briefId)
  } catch (error) {
    log.warn(
      { tenantId, briefId, err: error },
      'cascade_brief_terminal_failed'
    )
    return null
  }
}

export async function cascadeExecutionReportFinalSafely(
  tenantId: string,
  executionId: string,
  reportResult: string | null | undefined
): Promise<ExecutionReportCascadeResult | null> {
  try {
    return await cascadeExecutionReportFinal(
      tenantId,
      executionId,
      reportResult
    )
  } catch (error) {
    log.warn(
      { tenantId, executionId, reportResult, err: error },
      'cascade_execution_report_final_failed'
    )
    return null
  }
}

export async function cascadeImplementationStartSafely(
  tenantId: string,
  runId: string,
  options: { organizationId?: string } = {}
): Promise<ImplementationStartCascadeResult | null> {
  try {
    return await cascadeImplementationStart(tenantId, runId, options)
  } catch (error) {
    log.warn(
      { tenantId, runId, err: error },
      'cascade_implementation_start_failed'
    )
    return null
  }
}

export async function cascadeBriefExecutionBoundSafely(
  tenantId: string,
  runId: string,
  executionId: string,
  options: { organizationId?: string } = {}
): Promise<ImplementationStartCascadeResult | null> {
  try {
    return await cascadeBriefExecutionBound(
      tenantId,
      runId,
      executionId,
      options
    )
  } catch (error) {
    log.warn(
      { tenantId, runId, executionId, err: error },
      'cascade_brief_execution_bound_failed'
    )
    return null
  }
}

export async function cascadeRunCompletedSafely(
  tenantId: string,
  runId: string,
  options: {
    organizationId?: string
    skipIssueTransition?: boolean
    cascadeGoal?: boolean
  } = {}
): Promise<RunCompletedCascadeResult | null> {
  try {
    return await cascadeRunCompleted(tenantId, runId, options)
  } catch (error) {
    log.warn({ tenantId, runId, err: error }, 'cascade_run_completed_failed')
    return null
  }
}

export async function cascadeGoalStatusSafely(
  tenantId: string,
  goalId: string,
  options: { organizationId?: string } = {}
): Promise<GoalCascadeResult | null> {
  try {
    return await cascadeGoalStatus(tenantId, goalId, options)
  } catch (error) {
    log.warn({ tenantId, goalId, err: error }, 'cascade_goal_status_failed')
    return null
  }
}

export async function cascadeGoalStatusForIssueSafely(
  tenantId: string,
  issueId: string,
  options: { organizationId?: string } = {}
): Promise<GoalCascadeResult | null> {
  try {
    return await cascadeGoalStatusForIssue(tenantId, issueId, options)
  } catch (error) {
    log.warn(
      { tenantId, issueId, err: error },
      'cascade_goal_status_for_issue_failed'
    )
    return null
  }
}

import {
  isSuccessfulRun,
  isTerminalRun,
  type RunStatus,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'
import {
  effectivePlanStatus,
  planCompletionHops,
} from '../plans/plan-status.js'
import {
  recordEntityEvent,
  SYSTEM_ACTOR,
} from '../projects/project-activity.js'
import {
  canTransitionRun,
  isTerminalExecutionStatus,
  isTerminalRunStatus,
} from './delivery.lifecycle.js'

export { effectivePlanStatus, planCompletionHops }

const log = getLogger('delivery-status-cascade')

export const TERMINAL_BRIEF_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'failed',
])

export const OPEN_DECISION_KIND = 'open-question' as const

const OPEN_DECISION_PREFIX_RE = /^\s*OPEN:/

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

export type OpenDecisionBlocker = {
  decisionId: string
  displayId: string | null
  title: string
  defaultChoice: string
  reason: 'phase' | 'step' | 'reference'
}

export type RunOpenDecision = {
  decisionId: string
  displayId: string | null
  title: string
  defaultChoice: string
  scope: 'plan' | 'run'
}

export type BlockedBriefInfo = {
  briefId: string
  briefKey: string
  blockers: OpenDecisionBlocker[]
  noticeIds: string[]
}

export function formatOpenDecisionBlockerList(
  blockers: readonly OpenDecisionBlocker[]
): string {
  return blockers
    .map((blocker) => {
      const label = blocker.displayId
        ? `${blocker.displayId} (${blocker.decisionId})`
        : blocker.decisionId
      const defaultText = blocker.defaultChoice || 'none recorded'
      return `${label} "${blocker.title}" (default: ${defaultText})`
    })
    .join('; ')
}

function now(): bigint {
  return toDbUnixSeconds(nowUnixSeconds())
}

/**
 * A proposed Decision is open (awaiting user confirmation per revised D02) when
 * its `kind` is `open-question` or its title / decision markdown starts with `OPEN:`.
 * Decisions that are already accepted, rejected, or superseded are never open.
 */
export function isOpenDecision(decision: {
  status?: string | null
  kind?: string | null
  title?: string | null
  bodyMarkdown?: string | null
}): boolean {
  if (
    decision.status !== undefined &&
    decision.status !== null &&
    decision.status !== 'proposed'
  ) {
    return false
  }
  if (decision.kind === OPEN_DECISION_KIND) return true
  if (
    typeof decision.title === 'string' &&
    OPEN_DECISION_PREFIX_RE.test(decision.title)
  ) {
    return true
  }
  if (
    typeof decision.bodyMarkdown === 'string' &&
    OPEN_DECISION_PREFIX_RE.test(decision.bodyMarkdown)
  ) {
    return true
  }
  return false
}

/**
 * Extracts the recorded default choice for an open Decision from its
 * `bodyMarkdown` (stripping any leading `OPEN:` prefix), falling back to
 * its cleaned `title`.
 */
export function extractDecisionDefault(decision: {
  title?: string | null
  bodyMarkdown?: string | null
}): string {
  const fromBody = (decision.bodyMarkdown ?? '')
    .trim()
    .replace(/^\s*OPEN:\s*/i, '')
    .trim()
  if (fromBody) return fromBody.slice(0, 1000)
  return (decision.title ?? '')
    .trim()
    .replace(/^\s*OPEN:\s*/i, '')
    .trim()
    .slice(0, 1000)
}

export function formatDecisionDisplayId(
  number: number | null | undefined
): string | null {
  return typeof number === 'number' ? formatProjectDecisionNumber(number) : null
}

/**
 * Pure Rule 1 helper: derives the next Brief status from a final report result.
 * Returns `null` when the Brief should not change status.
 */
export function deriveBriefStatusFromReport(
  briefStatus: string,
  reportResult: string | null | undefined,
  anotherAttemptCompleted: boolean
): 'completed' | 'failed' | null {
  if (reportResult === 'completed') {
    return briefStatus === 'completed' ? null : 'completed'
  }
  if (reportResult !== 'failed' && reportResult !== 'blocked') {
    return null
  }
  if (briefStatus === 'completed' || anotherAttemptCompleted) {
    return null
  }
  return briefStatus === 'failed' ? null : 'failed'
}

/**
 * Pure Rule 4 helper: returns true when a Plan should move to `completed`
 * given its current status and every Run pinned to it.
 */
export function shouldCompletePlanFromRuns(
  planStatus: string | null | undefined,
  pinnedRuns: ReadonlyArray<{ status: string; result: string | null }>
): boolean {
  if (planCompletionHops(planStatus).length === 0) return false
  if (pinnedRuns.length === 0) return false
  return pinnedRuns.every(isTerminalRun) && pinnedRuns.some(isSuccessfulRun)
}

async function runInTransaction<T>(
  tx: Prisma.TransactionClient | undefined,
  callback: (client: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  if (tx) return callback(tx)
  return prisma.$transaction((client) => callback(client))
}

/**
 * Returns true when every Brief in the set has reached a terminal status and
 * at least one Brief completed.
 */
export function shouldCompleteFromBriefs(
  briefs: ReadonlyArray<{ status: string }>
): boolean {
  if (briefs.length === 0) return false
  let hasCompleted = false
  for (const brief of briefs) {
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
  memberCategories: readonly string[],
  options: { allowReopen?: boolean } = {}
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
    if (options.allowReopen === false) return null
    return !allTerminal ? 'open' : null
  }
  return null
}

/** A step no worker or pull request has started. Held and blocked stay put. */
const UNSTARTED_STEP_STATUSES: ReadonlySet<string> = new Set([
  'planned',
  'ready',
])

/** Statuses a cascade never completes a step from. */
const UNCOMPLETABLE_STEP_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'canceled',
  // A hold is lifted by a person or an import, never by a cascade.
  'held',
])

type StepCause = { briefId: string | null; executionId: string | null }

async function findCascadeStep(
  client: Prisma.TransactionClient,
  tenantId: string,
  stepId: string
) {
  return client.runStep.findFirst({
    where: { tenantId, id: stepId },
    select: {
      id: true,
      runId: true,
      status: true,
      startedAt: true,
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
}

/** The one way a cascade writes a Run step's status, with its delivery event. */
async function writeStepStatus(
  client: Prisma.TransactionClient,
  tenantId: string,
  step: NonNullable<Awaited<ReturnType<typeof findCascadeStep>>>,
  toStatus: 'running' | 'completed',
  cause: StepCause
): Promise<void> {
  const timestamp = now()
  await client.runStep.update({
    where: { id: step.id },
    data: {
      status: toStatus,
      ...(toStatus === 'running' && step.startedAt === null
        ? { startedAt: timestamp }
        : {}),
      ...(toStatus === 'completed' && step.finishedAt === null
        ? { finishedAt: timestamp }
        : {}),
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
      briefId: cause.briefId,
      executionId: cause.executionId,
      reportId: null,
      eventType: 'step.status-changed',
      actorType: 'system',
      actorUserId: null,
      actorExecutionId: null,
      metadata: { fromStatus: step.status, toStatus },
      occurredAt: timestamp,
      createdAt: timestamp,
    },
  })
}

async function startStep(
  client: Prisma.TransactionClient,
  tenantId: string,
  stepId: string,
  cause: StepCause
): Promise<boolean> {
  const step = await findCascadeStep(client, tenantId, stepId)
  if (
    !step ||
    !UNSTARTED_STEP_STATUSES.has(step.status) ||
    isTerminalRunStatus(step.run.status)
  )
    return false
  await writeStepStatus(client, tenantId, step, 'running', cause)
  return true
}

/** A Run that completed may still record a step; a dead one records nothing. */
async function completeStep(
  client: Prisma.TransactionClient,
  tenantId: string,
  stepId: string,
  cause: StepCause,
  isFinished: () => Promise<boolean>
): Promise<boolean> {
  const step = await findCascadeStep(client, tenantId, stepId)
  if (
    !step ||
    UNCOMPLETABLE_STEP_STATUSES.has(step.status) ||
    step.run.status === 'canceled' ||
    step.run.status === 'failed' ||
    !(await isFinished())
  )
    return false
  await writeStepStatus(client, tenantId, step, 'completed', cause)
  return true
}

/** A Plan phase's steps: the one imported for it and those of its Briefs. */
async function listPhaseStepIds(
  client: Prisma.TransactionClient,
  tenantId: string,
  phaseId: string
): Promise<string[]> {
  const imported = await client.runStep.findMany({
    where: { tenantId, sourceRef: phaseId },
    select: { id: true },
  })
  const briefs = await client.brief.findMany({
    where: { tenantId, phaseId },
    select: { stepId: true },
  })
  return [
    ...new Set(
      [
        ...imported.map((step) => step.id),
        ...briefs.map((brief) => brief.stepId),
      ].filter((id): id is string => Boolean(id))
    ),
  ]
}

async function listIssuePhaseIds(
  client: Prisma.TransactionClient,
  tenantId: string,
  issueIds: readonly string[]
): Promise<string[]> {
  const links = await client.planPhaseIssue.findMany({
    where: { tenantId, issueId: { in: [...issueIds] } },
    select: { phaseId: true },
  })
  return [...new Set(links.map((link) => link.phaseId))]
}

/** Moves the step of a worker's Brief to running when the worker starts. */
export async function cascadeStepWorkerStarted(
  tenantId: string,
  executionId: string,
  tx?: Prisma.TransactionClient
): Promise<boolean> {
  return runInTransaction(tx, async (client) => {
    const execution = await client.execution.findFirst({
      where: { tenantId, id: executionId },
      select: { id: true, briefId: true },
    })
    if (!execution?.briefId) return false
    const brief = await client.brief.findFirst({
      where: { tenantId, id: execution.briefId },
      select: { id: true, stepId: true },
    })
    if (!brief?.stepId) return false
    return startStep(client, tenantId, brief.stepId, {
      briefId: brief.id,
      executionId,
    })
  })
}

/**
 * Moves the steps of a phase to running when a pull request opens for one of
 * its Issues. There is no in-review step status, so running is the nearest.
 */
export async function cascadePhaseIssuePullRequestOpened(
  tenantId: string,
  issueIds: readonly string[],
  tx?: Prisma.TransactionClient
): Promise<number> {
  if (issueIds.length === 0) return 0
  return runInTransaction(tx, async (client) => {
    let started = 0
    for (const phaseId of await listIssuePhaseIds(client, tenantId, issueIds))
      for (const stepId of await listPhaseStepIds(client, tenantId, phaseId))
        if (
          await startStep(client, tenantId, stepId, {
            briefId: null,
            executionId: null,
          })
        )
          started += 1
    return started
  })
}

/**
 * Completes the steps of a phase once every Issue of the phase is Done. Runs
 * inside the Issue's own transaction, so it covers every way an Issue closes.
 */
export async function cascadePhaseIssueCompleted(
  tenantId: string,
  issueId: string,
  tx?: Prisma.TransactionClient
): Promise<number> {
  return runInTransaction(tx, async (client) => {
    let completed = 0
    for (const phaseId of await listIssuePhaseIds(client, tenantId, [
      issueId,
    ])) {
      const links = await client.planPhaseIssue.findMany({
        where: { tenantId, phaseId },
        select: { issueId: true },
      })
      const issues = await client.issue.findMany({
        where: {
          tenantId,
          id: { in: links.map((link) => link.issueId) },
          deletedAt: null,
        },
        select: { workflowState: { select: { category: true } } },
      })
      if (
        issues.length === 0 ||
        issues.some((issue) => issue.workflowState.category !== 'completed')
      )
        continue
      for (const stepId of await listPhaseStepIds(client, tenantId, phaseId))
        if (
          await completeStep(
            client,
            tenantId,
            stepId,
            { briefId: null, executionId: null },
            async () => true
          )
        )
          completed += 1
    }
    return completed
  })
}

export type BriefTerminalCascadeResult = {
  stepUpdated: boolean
  phaseUpdated: boolean
}

/**
 * Rule 2: When every Brief on a RunStep (`stepId`) or PlanPhase (`phaseId`) is
 * terminal and at least one is `completed`, move the Step to `completed`
 * (emitting `step.status-changed`) and the PlanPhase to `done`.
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
      const stepId = brief.stepId
      stepUpdated = await completeStep(
        client,
        tenantId,
        stepId,
        { briefId: brief.id, executionId: null },
        async () =>
          shouldCompleteFromBriefs(
            await client.brief.findMany({
              where: { tenantId, stepId },
              select: { status: true },
            })
          )
      )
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
    if (!brief) return noop

    const timestamp = now()

    if (reportResult === 'completed') {
      const needsUpdate =
        brief.status !== 'completed' || brief.closedAt === null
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

    const nextStatus = deriveBriefStatusFromReport(
      brief.status,
      reportResult,
      anotherAttemptCompleted
    )
    const briefUpdated = nextStatus === 'failed'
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
      briefStatus: nextStatus ?? brief.status,
      ...terminal,
    }
  })
}

export type ImplementationStartCascadeResult = {
  runStatusHops: RunStatus[]
  activatedPlanIds: string[]
  acceptedDecisionIds: string[]
  openDecisionIds: string[]
  blockedBriefs: BlockedBriefInfo[]
}

const DECISION_APPROVAL_REQUIRED_CODE =
  'projects/decision-approval-required' as const

const DECISION_APPROVAL_POLICY_HUMAN = 'human' as const

const EXECUTION_NOTICE_SUMMARY_MAX_LENGTH = 300

function decisionBlockerDedupeKey(
  decisionId: string,
  briefId: string,
  recipientExecutionId: string
): string {
  return `decision-blocker:${decisionId}:${briefId}:${recipientExecutionId}`
}

function runDecisionBlockerDedupeKey(
  decisionId: string,
  runId: string,
  recipientExecutionId: string
): string {
  return `decision-blocker:${decisionId}:run:${runId}:${recipientExecutionId}`
}

function approvalPolicyBlockedDedupeKey(
  runId: string,
  recipientExecutionId: string
): string {
  return `decision-approval-policy:${runId}:${recipientExecutionId}`
}

function selectOpenOrchestratorIds(
  executions: ReadonlyArray<{
    id: string
    parentExecutionId: string | null
    role: string | null
    status: string | null
  }>
): string[] {
  return executions
    .filter(
      (execution) =>
        (!execution.status || !isTerminalExecutionStatus(execution.status)) &&
        (execution.parentExecutionId == null ||
          execution.role === 'orchestrator')
    )
    .map((execution) => execution.id)
}

function formatApprovalBlockedDecisionLabel(decision: {
  id: string
  number: number | null
  title: string | null
}): string {
  const displayId = formatDecisionDisplayId(decision.number)
  const idLabel = displayId ? `${displayId} (${decision.id})` : decision.id
  const title = decision.title?.trim()
  return title ? `${idLabel} "${title}"` : idLabel
}

function buildApprovalPolicyBlockedSummary(
  decisions: ReadonlyArray<{
    id: string
    number: number | null
    title: string | null
  }>
): string {
  const noun = decisions.length === 1 ? 'Decision' : 'Decisions'
  const prefix = `Project decisionApproval policy is "${DECISION_APPROVAL_POLICY_HUMAN}": ${decisions.length} ${noun} left proposed for human approval — `
  const labels = decisions.map(formatApprovalBlockedDecisionLabel)
  const full = `${prefix}${labels.join(', ')}.`
  if (full.length <= EXECUTION_NOTICE_SUMMARY_MAX_LENGTH) return full

  const kept: string[] = []
  for (let i = 0; i < labels.length; i += 1) {
    const remaining = labels.length - (i + 1)
    const suffix = remaining > 0 ? ` (+${remaining} more).` : '.'
    const candidate = `${prefix}${[...kept, labels[i]!].join(', ')}${suffix}`
    if (candidate.length > EXECUTION_NOTICE_SUMMARY_MAX_LENGTH) break
    kept.push(labels[i]!)
  }
  if (kept.length > 0) {
    const remaining = labels.length - kept.length
    const suffix = remaining > 0 ? ` (+${remaining} more).` : '.'
    return `${prefix}${kept.join(', ')}${suffix}`
  }
  return full.slice(0, EXECUTION_NOTICE_SUMMARY_MAX_LENGTH)
}

function buildDecisionBlockerSummary(
  briefKey: string,
  blocker: OpenDecisionBlocker
): string {
  const label = blocker.displayId
    ? `${blocker.displayId} (${blocker.decisionId})`
    : blocker.decisionId
  const defaultPart = blocker.defaultChoice
    ? ` Default: ${blocker.defaultChoice}`
    : ''
  return `Brief ${briefKey} is blocked waiting on open Decision ${label} — ${blocker.title}.${defaultPart}`.slice(
    0,
    300
  )
}

function buildRunDecisionBlockerSummary(decision: RunOpenDecision): string {
  const label = decision.displayId
    ? `${decision.displayId} (${decision.decisionId})`
    : decision.decisionId
  const defaultPart = decision.defaultChoice
    ? ` Default: ${decision.defaultChoice}`
    : ''
  return `Run has open Decision ${label} — ${decision.title}.${defaultPart}`.slice(
    0,
    300
  )
}

/**
 * Finds open (`proposed` + open-marked) Decisions that block a Brief via its
 * `phaseId`, `stepId`, or `DecisionReference` links (`brief` or `phase`).
 */
export async function findOpenDecisionBlockersForBrief(
  tenantId: string,
  brief: {
    id: string
    runId?: string | null
    phaseId: string | null
    stepId: string | null
  },
  tx?: Prisma.TransactionClient
): Promise<OpenDecisionBlocker[]> {
  const client = tx ?? prisma
  const targetClauses: Prisma.DecisionReferenceWhereInput[] = [
    { targetType: 'brief', targetId: brief.id },
  ]
  if (brief.phaseId) {
    targetClauses.push({ targetType: 'phase', targetId: brief.phaseId })
  }

  const refs = await client.decisionReference.findMany({
    where: { tenantId, OR: targetClauses },
    select: { decisionId: true },
  })
  const referencedIds = [...new Set(refs.map((ref) => ref.decisionId))]

  const scopes: Prisma.DecisionWhereInput[] = []
  if (brief.phaseId) scopes.push({ phaseId: brief.phaseId })
  if (brief.stepId) scopes.push({ stepId: brief.stepId })
  if (referencedIds.length > 0) scopes.push({ id: { in: referencedIds } })
  if (scopes.length === 0) return []

  const candidates = await client.decision.findMany({
    where: { tenantId, status: 'proposed', OR: scopes },
    select: {
      id: true,
      phaseId: true,
      stepId: true,
      number: true,
      title: true,
      kind: true,
      status: true,
      bodyMarkdown: true,
    },
  })

  const blockers: OpenDecisionBlocker[] = []
  const seen = new Set<string>()
  for (const decision of candidates) {
    if (seen.has(decision.id) || !isOpenDecision(decision)) continue
    seen.add(decision.id)
    const reason: OpenDecisionBlocker['reason'] =
      brief.phaseId && decision.phaseId === brief.phaseId
        ? 'phase'
        : brief.stepId && decision.stepId === brief.stepId
          ? 'step'
          : 'reference'
    blockers.push({
      decisionId: decision.id,
      displayId: formatDecisionDisplayId(decision.number),
      title: decision.title ?? decision.id,
      defaultChoice: extractDecisionDefault(decision),
      reason,
    })
  }
  return blockers.sort(
    (a, b) =>
      (a.displayId ?? a.decisionId).localeCompare(
        b.displayId ?? b.decisionId
      ) || a.decisionId.localeCompare(b.decisionId)
  )
}

/**
 * Whether the Brief's phase is on hold: its own Step, or the Step mirrored from
 * its Plan phase on the Run it is on or the Run it is launching into.
 */
export async function isBriefHeld(
  tenantId: string,
  brief: {
    runId?: string | null
    phaseId?: string | null
    stepId?: string | null
  },
  targetRunId?: string | null
): Promise<boolean> {
  const runIds = [brief.runId, targetRunId].filter((id): id is string =>
    Boolean(id)
  )
  const clauses: Prisma.RunStepWhereInput[] = []
  if (brief.stepId) clauses.push({ id: brief.stepId })
  if (brief.phaseId && runIds.length > 0)
    clauses.push({ runId: { in: runIds }, sourceRef: brief.phaseId })
  if (clauses.length === 0) return false
  const held = await prisma.runStep.findFirst({
    where: { tenantId, status: 'held', OR: clauses },
    select: { id: true },
  })
  return Boolean(held)
}

/**
 * Filters a set of Run/Plan-scoped Decisions down to open Decisions with no
 * `phaseId`, no `stepId`, and no `brief`/`phase` DecisionReference links.
 * These plan-wide / run-wide open Decisions block no Brief, so they are
 * announced separately to the Run's orchestrator(s) and listed in Run context.
 */
export async function findUnscopedOpenDecisions(
  tenantId: string,
  decisions: ReadonlyArray<{
    id: string
    planId?: string | null
    phaseId?: string | null
    stepId?: string | null
    number?: number | null
    title?: string | null
    kind?: string | null
    status?: string | null
    bodyMarkdown?: string | null
  }>,
  tx?: Prisma.TransactionClient
): Promise<RunOpenDecision[]> {
  const candidates = decisions.filter(
    (decision) =>
      isOpenDecision(decision) &&
      decision.phaseId == null &&
      decision.stepId == null
  )
  if (candidates.length === 0) return []

  const client = tx ?? prisma
  const candidateIds = [...new Set(candidates.map((d) => d.id))]
  const refs = await client.decisionReference.findMany({
    where: { tenantId, decisionId: { in: candidateIds } },
    select: { decisionId: true, targetType: true },
  })
  const briefOrPhaseScopedIds = new Set(
    refs
      .filter((ref) => ref.targetType === 'brief' || ref.targetType === 'phase')
      .map((ref) => ref.decisionId)
  )

  const unscoped: RunOpenDecision[] = []
  const seen = new Set<string>()
  for (const decision of candidates) {
    if (seen.has(decision.id) || briefOrPhaseScopedIds.has(decision.id)) {
      continue
    }
    seen.add(decision.id)
    unscoped.push({
      decisionId: decision.id,
      displayId: formatDecisionDisplayId(decision.number),
      title: decision.title ?? decision.id,
      defaultChoice: extractDecisionDefault(decision),
      scope: decision.planId ? 'plan' : 'run',
    })
  }
  return unscoped.sort(
    (a, b) =>
      (a.displayId ?? a.decisionId).localeCompare(
        b.displayId ?? b.decisionId
      ) || a.decisionId.localeCompare(b.decisionId)
  )
}

async function emitRunOpenDecisionNotices(
  client: Prisma.TransactionClient | typeof prisma,
  params: {
    tenantId: string
    runId: string
    decisions: readonly (RunOpenDecision & { planId: string | null })[]
    recipientExecutionIds: readonly string[]
    timestamp: bigint
  }
): Promise<string[]> {
  if (
    params.decisions.length === 0 ||
    params.recipientExecutionIds.length === 0
  ) {
    return []
  }
  const noticeIds: string[] = []
  for (const decision of params.decisions) {
    const summary = buildRunDecisionBlockerSummary(decision)
    for (const recipientId of params.recipientExecutionIds) {
      const id = generateId('executionNotice')
      const dedupeKey = runDecisionBlockerDedupeKey(
        decision.decisionId,
        params.runId,
        recipientId
      )
      const created = await client.executionNotice.createMany({
        data: [
          {
            id,
            tenantId: params.tenantId,
            recipientExecutionId: recipientId,
            subjectExecutionId: null,
            kind: 'decision.blocked',
            summary,
            payload: {
              runId: params.runId,
              briefId: null,
              briefKey: null,
              scope: decision.scope,
              ...(decision.planId ? { planId: decision.planId } : {}),
              decisionId: decision.decisionId,
              decisionDisplayId: decision.displayId,
              decisionTitle: decision.title,
              defaultChoice: decision.defaultChoice,
              reason: decision.scope,
            },
            dedupeKey,
            createdAt: params.timestamp,
          },
        ],
        skipDuplicates: true,
      })
      if (created.count > 0) noticeIds.push(id)
    }
  }
  return noticeIds
}

async function emitApprovalPolicyBlockedNotice(
  client: Prisma.TransactionClient | typeof prisma,
  params: {
    tenantId: string
    projectId: string
    runId: string
    policyMessage: string | null
    decisions: ReadonlyArray<{
      id: string
      number: number | null
      title: string | null
    }>
    recipientExecutionIds: readonly string[]
    timestamp: bigint
  }
): Promise<string[]> {
  if (
    params.decisions.length === 0 ||
    params.recipientExecutionIds.length === 0
  ) {
    return []
  }

  const sortedDecisions = [...params.decisions].sort((a, b) => {
    const aKey = formatDecisionDisplayId(a.number) ?? a.id
    const bKey = formatDecisionDisplayId(b.number) ?? b.id
    return aKey.localeCompare(bKey) || a.id.localeCompare(b.id)
  })
  const summary = buildApprovalPolicyBlockedSummary(sortedDecisions)
  const payload = {
    runId: params.runId,
    projectId: params.projectId,
    briefId: null,
    briefKey: null,
    reason: 'decision-approval-policy',
    policy: DECISION_APPROVAL_POLICY_HUMAN,
    policySetting: 'decisionApproval',
    ...(params.policyMessage ? { policyMessage: params.policyMessage } : {}),
    decisionIds: sortedDecisions.map((decision) => decision.id),
    decisions: sortedDecisions.map((decision) => ({
      decisionId: decision.id,
      displayId: formatDecisionDisplayId(decision.number),
      title: decision.title ?? decision.id,
    })),
  }

  const noticeIds: string[] = []
  for (const recipientId of params.recipientExecutionIds) {
    const id = generateId('executionNotice')
    const dedupeKey = approvalPolicyBlockedDedupeKey(params.runId, recipientId)
    const created = await client.executionNotice.createMany({
      data: [
        {
          id,
          tenantId: params.tenantId,
          recipientExecutionId: recipientId,
          subjectExecutionId: null,
          kind: 'decision.blocked',
          summary,
          payload,
          dedupeKey,
          createdAt: params.timestamp,
        },
      ],
      skipDuplicates: true,
    })
    if (created.count > 0) noticeIds.push(id)
  }
  return noticeIds
}

async function emitBlockerNotices(
  client: Prisma.TransactionClient | typeof prisma,
  params: {
    tenantId: string
    runId: string
    brief: { id: string; key: string }
    blockers: readonly OpenDecisionBlocker[]
    recipientExecutionIds: readonly string[]
    timestamp: bigint
  }
): Promise<string[]> {
  if (
    params.blockers.length === 0 ||
    params.recipientExecutionIds.length === 0
  ) {
    return []
  }
  const noticeIds: string[] = []
  for (const blocker of params.blockers) {
    const summary = buildDecisionBlockerSummary(params.brief.key, blocker)
    for (const recipientId of params.recipientExecutionIds) {
      const id = generateId('executionNotice')
      const dedupeKey = decisionBlockerDedupeKey(
        blocker.decisionId,
        params.brief.id,
        recipientId
      )
      const created = await client.executionNotice.createMany({
        data: [
          {
            id,
            tenantId: params.tenantId,
            recipientExecutionId: recipientId,
            subjectExecutionId: null,
            kind: 'decision.blocked',
            summary,
            payload: {
              runId: params.runId,
              briefId: params.brief.id,
              briefKey: params.brief.key,
              decisionId: blocker.decisionId,
              decisionDisplayId: blocker.displayId,
              decisionTitle: blocker.title,
              defaultChoice: blocker.defaultChoice,
              reason: blocker.reason,
            },
            dedupeKey,
            createdAt: params.timestamp,
          },
        ],
        skipDuplicates: true,
      })
      if (created.count > 0) noticeIds.push(id)
    }
  }
  return noticeIds
}

/**
 * Clears active `decision.blocked` notices when the blocking Decision is
 * accepted or rejected (revised D02).
 */
export async function clearOpenDecisionBlockerNotices(
  tenantId: string,
  decisionId: string,
  tx?: Prisma.TransactionClient
): Promise<number> {
  const client = tx ?? prisma
  const timestamp = now()
  const updated = await client.executionNotice.updateMany({
    where: {
      tenantId,
      kind: 'decision.blocked',
      seenAt: null,
      dedupeKey: { startsWith: `decision-blocker:${decisionId}:` },
    },
    data: { seenAt: timestamp },
  })
  return updated.count
}

export async function clearOpenDecisionBlockerNoticesSafely(
  tenantId: string,
  decisionId: string
): Promise<number> {
  try {
    return await clearOpenDecisionBlockerNotices(tenantId, decisionId)
  } catch (error) {
    log.warn(
      { tenantId, decisionId, err: error },
      'clear_open_decision_blocker_notices_failed'
    )
    return 0
  }
}

/**
 * Rule 3 (revised Decision D02): When implementation begins on a Run (first Execution
 * bound to a Brief of the Run, or Run transitioning into `implementing`):
 * - Advances the Run along `proposed -> planning -> ready -> implementing` where
 *   `canTransitionRun` allows, writing Run activity and delivery events as system.
 * - Activates any `draft` Plan pinned on `run.planId` or associated with `run.issueId` / `run.id`.
 * - Accepts agreed Decisions through `updateDecision` when a verified person initiated the change.
 *   Otherwise they stay proposed and the Run's orchestrators receive a `decision.blocked` notice.
 * - Leaves open Decisions (`kind === 'open-question'` or title/body starting with `OPEN:`)
 *   `proposed` and emits `decision.blocked` notices only for Briefs whose phase, step,
 *   or references include those open Decisions. All other Briefs proceed.
 */
export async function cascadeImplementationStart(
  tenantId: string,
  runId: string,
  options: { organizationId?: string; verifiedPersonId?: string | null } = {}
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
    const supersededPlanIds = new Set<string>()
    if (planIdList.length > 0) {
      const candidatePlans = await tx.plan.findMany({
        where: {
          tenantId,
          id: { in: planIdList },
        },
        select: { id: true, status: true },
      })
      for (const plan of candidatePlans) {
        if (effectivePlanStatus(plan.status) === 'superseded')
          supersededPlanIds.add(plan.id)
      }
      const draftPlans = candidatePlans.filter(
        (plan) => effectivePlanStatus(plan.status) === 'draft'
      )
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
          from: effectivePlanStatus(plan.status),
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

    const scopedDecisions = await tx.decision.findMany({
      where: {
        tenantId,
        status: 'proposed',
        OR: decisionScopes,
      },
      select: {
        id: true,
        runId: true,
        planId: true,
        phaseId: true,
        stepId: true,
        number: true,
        title: true,
        kind: true,
        status: true,
        bodyMarkdown: true,
      },
    })
    // A superseded Plan's proposals are neither accepted nor reported as open.
    const proposedDecisions = scopedDecisions.filter(
      (d) => !(d.planId && supersededPlanIds.has(d.planId))
    )

    const openDecisions = proposedDecisions.filter((d) => isOpenDecision(d))
    const agreedDecisions = proposedDecisions.filter((d) => !isOpenDecision(d))

    const blockedBriefs: BlockedBriefInfo[] = []
    if (openDecisions.length > 0) {
      const openDecisionIds = openDecisions.map((d) => d.id)
      const [runBriefs, openRefs, runExecutions] = await Promise.all([
        tx.brief.findMany({
          where: { tenantId, runId: run.id },
          select: {
            id: true,
            key: true,
            phaseId: true,
            stepId: true,
            status: true,
          },
        }),
        tx.decisionReference.findMany({
          where: { tenantId, decisionId: { in: openDecisionIds } },
          select: { decisionId: true, targetType: true, targetId: true },
        }),
        tx.execution.findMany({
          where: { tenantId, runId: run.id },
          select: {
            id: true,
            briefId: true,
            parentExecutionId: true,
            role: true,
            status: true,
          },
        }),
      ])

      const activeBriefs = runBriefs.filter(
        (b) => !TERMINAL_BRIEF_STATUSES.has(b.status)
      )
      const openExecutions = runExecutions.filter(
        (e) => !e.status || !isTerminalExecutionStatus(e.status)
      )
      const orchestratorRecipients = selectOpenOrchestratorIds(openExecutions)

      const refsByDecision = new Map<
        string,
        Array<{ targetType: string; targetId: string }>
      >()
      for (const ref of openRefs) {
        const list = refsByDecision.get(ref.decisionId) ?? []
        list.push({ targetType: ref.targetType, targetId: ref.targetId })
        refsByDecision.set(ref.decisionId, list)
      }

      for (const brief of activeBriefs) {
        const blockers: OpenDecisionBlocker[] = []
        for (const decision of openDecisions) {
          let reason: OpenDecisionBlocker['reason'] | null = null
          if (brief.phaseId && decision.phaseId === brief.phaseId) {
            reason = 'phase'
          } else if (brief.stepId && decision.stepId === brief.stepId) {
            reason = 'step'
          } else {
            const refs = refsByDecision.get(decision.id) ?? []
            const matchedRef = refs.some(
              (ref) =>
                (ref.targetType === 'brief' && ref.targetId === brief.id) ||
                (ref.targetType === 'phase' &&
                  brief.phaseId !== null &&
                  ref.targetId === brief.phaseId)
            )
            if (matchedRef) reason = 'reference'
          }
          if (!reason) continue
          blockers.push({
            decisionId: decision.id,
            displayId: formatDecisionDisplayId(decision.number),
            title: decision.title ?? decision.id,
            defaultChoice: extractDecisionDefault(decision),
            reason,
          })
        }
        if (blockers.length === 0) continue

        const briefRecipients = openExecutions
          .filter((e) => e.briefId === brief.id)
          .map((e) => e.id)
        const recipients = [
          ...new Set([...orchestratorRecipients, ...briefRecipients]),
        ]
        const noticeIds = await emitBlockerNotices(tx, {
          tenantId,
          runId: run.id,
          brief: { id: brief.id, key: brief.key ?? brief.id },
          blockers,
          recipientExecutionIds: recipients,
          timestamp,
        })
        blockedBriefs.push({
          briefId: brief.id,
          briefKey: brief.key ?? brief.id,
          blockers,
          noticeIds,
        })
      }

      // Plan-wide / run-wide open Decisions (no phaseId, stepId, or brief/phase
      // reference) block no Brief, but must still be announced to orchestrators.
      const runWideOpenDecisions = openDecisions
        .filter((decision) => {
          if (decision.phaseId !== null || decision.stepId !== null) {
            return false
          }
          const refs = refsByDecision.get(decision.id) ?? []
          return !refs.some(
            (ref) => ref.targetType === 'brief' || ref.targetType === 'phase'
          )
        })
        .map((decision) => ({
          decisionId: decision.id,
          displayId: formatDecisionDisplayId(decision.number),
          title: decision.title ?? decision.id,
          defaultChoice: extractDecisionDefault(decision),
          scope: (decision.planId ? 'plan' : 'run') as 'plan' | 'run',
          planId: decision.planId,
        }))
      if (
        runWideOpenDecisions.length > 0 &&
        orchestratorRecipients.length > 0
      ) {
        await emitRunOpenDecisionNotices(tx, {
          tenantId,
          runId: run.id,
          decisions: runWideOpenDecisions,
          recipientExecutionIds: orchestratorRecipients,
          timestamp,
        })
      }
    }

    return {
      run,
      organizationId,
      runStatusHops: hops,
      activatedPlanIds,
      agreedDecisions,
      openDecisionIds: openDecisions.map((d) => d.id),
      blockedBriefs,
    }
  })

  if (!txResult) {
    return {
      runStatusHops: [],
      activatedPlanIds: [],
      acceptedDecisionIds: [],
      openDecisionIds: [],
      blockedBriefs: [],
    }
  }

  const acceptedDecisionIds: string[] = []
  const approvalBlockedDecisions: Array<{
    id: string
    number: number | null
    title: string | null
  }> = []
  let approvalPolicyMessage: string | null = null
  if (txResult.agreedDecisions.length > 0 && txResult.organizationId) {
    const { updateDecision } = await import('./delivery.plan-service.js')
    for (const decision of txResult.agreedDecisions) {
      const updated = await updateDecision(
        txResult.organizationId,
        decision.id,
        { status: 'accepted' },
        {
          verifiedPersonId: options.verifiedPersonId ?? null,
          actorUserId: options.verifiedPersonId ?? null,
        }
      )
      if (updated.error) {
        if (updated.error.code === DECISION_APPROVAL_REQUIRED_CODE) {
          approvalBlockedDecisions.push({
            id: decision.id,
            number: decision.number,
            title: decision.title,
          })
          approvalPolicyMessage ??= updated.error.message || null
          continue
        }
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
        // mirror the acceptance audit event on the triggering Run.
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
            actorType: 'user',
            actorUserId: options.verifiedPersonId ?? null,
            actorExecutionId: null,
            metadata: { fromStatus: 'proposed', toStatus: 'accepted' },
            occurredAt: timestamp,
            createdAt: timestamp,
          },
        })
      }
    }
  }

  if (approvalBlockedDecisions.length > 0) {
    log.info(
      {
        runId: txResult.run.id,
        projectId: txResult.run.projectId,
        policy: DECISION_APPROVAL_POLICY_HUMAN,
        decisionIds: approvalBlockedDecisions.map((decision) => decision.id),
      },
      'cascade_decision_accept_blocked_by_policy'
    )
    const runExecutions = await prisma.execution.findMany({
      where: { tenantId, runId: txResult.run.id },
      select: {
        id: true,
        parentExecutionId: true,
        role: true,
        status: true,
      },
    })
    const orchestratorRecipients = selectOpenOrchestratorIds(runExecutions)
    if (orchestratorRecipients.length > 0) {
      await emitApprovalPolicyBlockedNotice(prisma, {
        tenantId,
        projectId: txResult.run.projectId,
        runId: txResult.run.id,
        policyMessage: approvalPolicyMessage,
        decisions: approvalBlockedDecisions,
        recipientExecutionIds: orchestratorRecipients,
        timestamp,
      })
    }
  }

  return {
    runStatusHops: txResult.runStatusHops,
    activatedPlanIds: txResult.activatedPlanIds,
    acceptedDecisionIds,
    openDecisionIds: txResult.openDecisionIds,
    blockedBriefs: txResult.blockedBriefs,
  }
}

/**
 * Rule 3 entry point for Brief-bound Executions: triggers `cascadeImplementationStart`
 * when the Run is still pre-implementation (`proposed | planning | ready`) or when
 * this is the first Brief-bound Execution on an `implementing` Run. Subsequent
 * Brief-bound Executions on an already-implementing Run skip auto-accepting later
 * proposed Decisions, while still emitting open-decision blocker notices if their
 * own Brief is blocked by an open Decision.
 */
export async function cascadeBriefExecutionBound(
  tenantId: string,
  runId: string,
  executionId: string,
  options: { organizationId?: string } = {}
): Promise<ImplementationStartCascadeResult | null> {
  const run = await prisma.run.findFirst({
    where: { tenantId, id: runId },
    select: { id: true, status: true },
  })
  if (!run || isTerminalRunStatus(run.status)) return null
  await cascadeStepWorkerStarted(tenantId, executionId)
  if (run.status === 'blocked' || run.status === 'verifying') return null

  const needsRunAdvance = planRunImplementationHops(run.status).length > 0
  if (!needsRunAdvance) {
    const briefBoundCount = await prisma.execution.count({
      where: { tenantId, runId, briefId: { not: null } },
    })
    if (briefBoundCount > 1) {
      const execution = await prisma.execution.findFirst({
        where: { tenantId, id: executionId },
        select: { id: true, briefId: true, parentExecutionId: true },
      })
      if (execution?.briefId) {
        const brief = await prisma.brief.findFirst({
          where: { tenantId, id: execution.briefId },
          select: { id: true, key: true, phaseId: true, stepId: true },
        })
        if (brief) {
          const blockers = await findOpenDecisionBlockersForBrief(tenantId, {
            id: brief.id,
            runId,
            phaseId: brief.phaseId,
            stepId: brief.stepId,
          })
          if (blockers.length > 0) {
            const recipients = [
              ...new Set(
                [execution.id, execution.parentExecutionId].filter(
                  (id): id is string => Boolean(id)
                )
              ),
            ]
            await emitBlockerNotices(prisma, {
              tenantId,
              runId,
              brief: { id: brief.id, key: brief.key ?? brief.id },
              blockers,
              recipientExecutionIds: recipients,
              timestamp: now(),
            })
          }
        }
      }
      return null
    }
  }

  return cascadeImplementationStart(tenantId, runId, options)
}

export type GoalCascadeResult = {
  updated: boolean
  previousStatus: string | null
  nextStatus: string | null
}

/**
 * Rule 5 (Decision D03): Re-evaluates a Goal (`ms_`) from its non-deleted, non-archived member Issues.
 * - `open` -> `completed` when >= 1 member Issue exists, all are `completed` or `canceled`,
 *   and at least one is `completed`. Appends `GoalEvent` (actor system) and `goal.completed` outbox event.
 * - `completed` -> `open` when any non-deleted, non-archived member Issue is in a non-terminal state.
 *   Clears `completedAt` and appends `GoalEvent` (actor system).
 * - `canceled` Goals and Goals with 0 active Issues are never modified.
 */
export async function cascadeGoalStatus(
  tenantId: string,
  goalId: string,
  options: { organizationId?: string; allowReopen?: boolean } = {},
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
      where: { tenantId, goalId: goal.id, deletedAt: null, archivedAt: null },
      select: {
        id: true,
        workflowState: { select: { category: true } },
      },
    })
    const categories = members.map((member) => member.workflowState.category)
    const nextStatus = deriveNextGoalStatus(goal.status, categories, {
      allowReopen: options.allowReopen,
    })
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
      if (organizationId) {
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
  options: { organizationId?: string; allowReopen?: boolean } = {}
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
    allowReopen?: boolean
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
      if (!plan) return
      const hops = planCompletionHops(plan.status)
      if (hops.length === 0) return
      const pinnedRuns = await tx.run.findMany({
        where: { tenantId, planId: plan.id },
        select: { id: true, status: true, result: true },
      })
      if (!shouldCompletePlanFromRuns(plan.status, pinnedRuns)) return

      const finalStatus = hops[hops.length - 1]!
      await tx.plan.update({
        where: { id: plan.id },
        data: { status: finalStatus, updatedAt: timestamp },
      })
      let previous = effectivePlanStatus(plan.status)
      for (const next of hops) {
        await recordEntityEvent(tx, {
          tenantId,
          entityType: 'plan',
          entityId: plan.id,
          actor: SYSTEM_ACTOR,
          createdAt: timestamp,
          type: 'status_changed',
          from: previous,
          to: next,
          metadata: { runId: run.id },
        })
        previous = next
      }
      planCompleted = true
    })
  }

  let goalResult: GoalCascadeResult | null = null
  const shouldCascadeGoal = options.cascadeGoal ?? issueTransitioned
  if (shouldCascadeGoal) {
    goalResult = await cascadeGoalStatusForIssue(tenantId, run.issueId, {
      organizationId,
      allowReopen: options.allowReopen ?? false,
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
    log.warn({ tenantId, briefId, err: error }, 'cascade_brief_terminal_failed')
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

export async function cascadePhaseIssuePullRequestOpenedSafely(
  tenantId: string,
  issueIds: readonly string[]
): Promise<number> {
  try {
    return await cascadePhaseIssuePullRequestOpened(tenantId, issueIds)
  } catch (error) {
    log.warn(
      { tenantId, issueIds, err: error },
      'cascade_phase_issue_pull_request_opened_failed'
    )
    return 0
  }
}

export async function cascadeRunCompletedSafely(
  tenantId: string,
  runId: string,
  options: {
    organizationId?: string
    skipIssueTransition?: boolean
    cascadeGoal?: boolean
    allowReopen?: boolean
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
  options: { organizationId?: string; allowReopen?: boolean } = {}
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
  options: { organizationId?: string; allowReopen?: boolean } = {}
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

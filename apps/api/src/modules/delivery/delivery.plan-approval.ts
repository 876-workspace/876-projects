/**
 * The approval of a Goal or a Plan. A signed-in person records it in the web
 * app, or an orchestrator records the words the person said to it in a chat.
 * Its agreed Decisions are accepted in the same transaction.
 *
 * A chat approval is not a signature: 876 cannot prove the words, so every
 * text says that it came through a chat and through which session.
 */
import type {
  DeliveryApprovalResult,
  DeliveryApprovalState,
  RecordDeliveryApprovalInput,
} from '@876/projects'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { providers } from '../../providers/index.js'
import { ownerOf } from '../agent-sessions/agent-session.owner.js'
import { listOwnershipFacts } from '../agent-sessions/agent-session.repository.js'
import { effectivePlanStatus } from '../plans/plan-status.js'
import { evaluateLauncherProjectCeiling } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { reconcileAgentNotifications } from './delivery.agent-notifications.js'
import { isTerminalExecutionStatus } from './delivery.lifecycle.js'
import * as repository from './delivery.plan-approval.repository.js'
import type {
  ApprovalDecisionRow,
  ApprovalRow,
  ApprovalTarget,
} from './delivery.plan-approval.repository.js'
import { retrieveDecisionApproval } from './delivery.policy-repository.js'
import { serializeApproval } from './delivery.serializers.js'
import type { ServiceResult } from './delivery.service.js'
import { isOpenDecision } from './delivery.status-cascade.js'

const log = getLogger('delivery-plan-approval')

const HISTORY_LIMIT = 50

/** Who is asking, as the request proves it. Nothing here comes from the body. */
export type ApprovalCaller =
  | { kind: 'person'; userId: string }
  | {
      kind: 'session'
      sessionId: string
      /** Another session that the request names; it has to qualify as well. */
      actorSessionId: string | null
      /** The person the credential names, when it names one. */
      claimedUserId: string | null
    }
  | { kind: 'delegated' }
  | { kind: 'service' }

type Target = {
  tenantId: string
  projectId: string
  target: ApprovalTarget
  ended: boolean
  planRevisionId: string | null
  page: string
  noun: 'Plan' | 'Goal'
}

function timestamp() {
  return toDbUnixSeconds(nowUnixSeconds())
}

function planEnded(status: string | null): boolean {
  const effective = effectivePlanStatus(status)
  return effective === 'completed' || effective === 'superseded'
}

function goalEnded(goal: { status: string; deletedAt: bigint | null }) {
  return goal.status !== 'open' || goal.deletedAt !== null
}

/** The target as it stands under the locks of the approving transaction. */
async function lockedTarget(
  tx: Prisma.TransactionClient,
  tenantId: string,
  target: ApprovalTarget
): Promise<{ ended: boolean; planRevisionId: string | null }> {
  if ('planId' in target) {
    const plan = await repository.findPlanTarget(tenantId, target.planId, tx)
    return {
      ended: !plan || planEnded(plan.status),
      planRevisionId: plan?.currentRevisionId ?? null,
    }
  }
  const goal = await repository.findGoalTarget(tenantId, target.goalId, tx)
  return { ended: !goal || goalEnded(goal), planRevisionId: null }
}

async function resolveTarget(
  organizationId: string,
  target: ApprovalTarget
): Promise<ServiceResult<Target>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  if ('planId' in target) {
    const plan = await repository.findPlanTarget(tenant.id, target.planId)
    if (!plan) return { data: null, error: getError('projects/plan-not-found') }
    return {
      data: {
        tenantId: tenant.id,
        projectId: plan.projectId,
        target,
        ended: planEnded(plan.status),
        planRevisionId: plan.currentRevisionId,
        page: `/projects/${plan.projectId}/plans/${plan.id}`,
        noun: 'Plan',
      },
      error: null,
    }
  }
  const goal = await repository.findGoalTarget(tenant.id, target.goalId)
  if (!goal || goal.deletedAt !== null)
    return { data: null, error: getError('projects/goal-not-found') }
  return {
    data: {
      tenantId: tenant.id,
      projectId: goal.projectId,
      target,
      ended: goalEnded(goal),
      planRevisionId: null,
      page: `/goals/${goal.id}`,
      noun: 'Goal',
    },
    error: null,
  }
}

function refused(why: string, target: Target): ProjectsError {
  return getError('projects/plan-approval-refused', {
    reason: `${why} The person approves on the page of the ${target.noun}: ${target.page}`,
  })
}

/**
 * The person a chat approval is recorded for: the stored owner of a live
 * top-level session. Anything that cannot be read is a refusal.
 */
async function chatApprover(
  organizationId: string,
  target: Target,
  caller: Extract<ApprovalCaller, { kind: 'session' }>
): Promise<ServiceResult<string>> {
  const no = (why: string) => ({
    data: null,
    error: refused(why, target),
  })
  try {
    const ids = [
      ...new Set(
        [caller.sessionId, caller.actorSessionId].filter((id): id is string =>
          Boolean(id)
        )
      ),
    ]
    const sessions = await prisma.execution.findMany({
      where: { tenantId: target.tenantId, id: { in: ids } },
      select: {
        id: true,
        status: true,
        finishedAt: true,
        role: true,
        parentExecutionId: true,
        launchedByExecutionId: true,
        briefId: true,
      },
    })
    if (sessions.length !== ids.length)
      return no('This session is not known, so it cannot record an approval.')
    for (const session of sessions) {
      if (
        session.finishedAt !== null ||
        isTerminalExecutionStatus(session.status)
      )
        return no('This session has ended, so it cannot record an approval.')
      if (
        session.parentExecutionId !== null ||
        session.launchedByExecutionId !== null ||
        (session.briefId !== null && session.role !== 'orchestrator')
      )
        return no('A worker or sub-agent cannot record an approval.')
    }

    const [facts] = await listOwnershipFacts(target.tenantId, [
      caller.sessionId,
    ])
    const owner = facts ? ownerOf(facts, null) : null
    if (!owner)
      return no('876 does not know which person this session works for.')
    if (caller.claimedUserId && caller.claimedUserId !== owner)
      return no('This session works for another person.')

    const access = await evaluateLauncherProjectCeiling(
      organizationId,
      target.tenantId,
      target.projectId,
      { userId: owner },
      'write'
    )
    if (!access.allowed)
      return no('The person of this session may not edit this Plan.')

    const setting = await retrieveDecisionApproval(target.projectId)
    if (setting !== null && setting !== 'agent')
      return no('This project takes approvals only from a signed-in person.')
    return { data: owner, error: null }
  } catch (error) {
    log.warn(
      { sessionId: caller.sessionId, err: error },
      'chat_approval_rights_unreadable'
    )
    return no('The rights of this session could not be read.')
  }
}

async function coveredPlanIds(
  tenantId: string,
  target: ApprovalTarget,
  db?: Prisma.TransactionClient
): Promise<string[]> {
  return 'planId' in target
    ? [target.planId]
    : repository.listGoalPlanIds(tenantId, target.goalId, db)
}

function displayId(number: number | null): string | null {
  return number === null ? null : formatProjectDecisionNumber(number)
}

function decisionRef(decision: ApprovalDecisionRow) {
  return {
    id: decision.id,
    displayId: displayId(decision.number),
    title: decision.title,
  }
}

function namesDecision(
  entry: string | number,
  decision: ApprovalDecisionRow
): boolean {
  if (typeof entry === 'number') return decision.number === entry
  const text = entry.trim()
  if (decision.id === text || displayId(decision.number) === text) return true
  return /^\d+$/.test(text) && decision.number === Number(text)
}

function idTime(id: string): string {
  return id.slice(id.indexOf('_') + 1)
}

/** Ids order by creation time, which tells apart two records of one second. */
function addedAfter(
  decision: ApprovalDecisionRow,
  approval: Pick<ApprovalRow, 'id' | 'createdAt'>
): boolean {
  return (
    decision.createdAt > approval.createdAt ||
    (decision.createdAt === approval.createdAt &&
      idTime(decision.id) > idTime(approval.id))
  )
}

/**
 * The one way a Decision is accepted through an approval. It is not exported:
 * no route reaches it.
 */
async function acceptThroughApproval(
  tx: Prisma.TransactionClient,
  approval: ApprovalRow,
  decisions: readonly ApprovalDecisionRow[],
  planIds: readonly string[]
): Promise<string[]> {
  if (decisions.length === 0) return []
  const { tenantId, createdAt: at } = approval
  const ids = decisions.map((decision) => decision.id)
  for (const revision of new Set(decisions.map((d) => d.currentRevision))) {
    await tx.decision.updateMany({
      where: {
        tenantId,
        status: 'proposed',
        id: {
          in: decisions
            .filter((decision) => decision.currentRevision === revision)
            .map((decision) => decision.id),
        },
      },
      data: {
        status: 'accepted',
        decidedAt: at,
        decidedByUserId: approval.approvedByUserId,
        decidedByExecutionId: null,
        acceptedVia: 'approval',
        approvalId: approval.id,
        acceptedRevision: revision,
        updatedAt: at,
      },
    })
  }

  // A Decision of no Run is recorded on the first open Run of its Plan.
  const openRuns = await repository.listOpenPlanRuns(tenantId, planIds, tx)
  const runs = await tx.run.findMany({
    where: {
      tenantId,
      id: { in: decisions.flatMap((d) => (d.runId ? [d.runId] : [])) },
    },
    select: { id: true, projectId: true, issueId: true },
  })
  const runById = new Map(runs.map((run) => [run.id, run]))
  const events = decisions.flatMap((decision) => {
    const run = (decision.runId && runById.get(decision.runId)) || openRuns[0]
    if (!run) return []
    return [
      {
        id: generateId('deliveryEvent'),
        tenantId,
        projectId: run.projectId,
        issueId: run.issueId,
        runId: run.id,
        subjectType: 'decision',
        subjectId: decision.id,
        stepId: decision.runId === run.id ? decision.stepId : null,
        briefId: null,
        executionId: null,
        reportId: null,
        eventType: 'decision.accepted',
        actorType: 'user',
        actorUserId: approval.approvedByUserId,
        actorExecutionId: null,
        metadata: {
          fromStatus: 'proposed',
          toStatus: 'accepted',
          approvalId: approval.id,
        },
        occurredAt: at,
        createdAt: at,
      },
    ]
  })
  if (events.length > 0) await tx.deliveryEvent.createMany({ data: events })

  // The notices that asked for this approval are answered now.
  await tx.executionNotice.updateMany({
    where: {
      tenantId,
      kind: 'decision.blocked',
      seenAt: null,
      OR: [
        ...ids.map((id) => `decision-blocker:${id}:`),
        ...openRuns.map((run) => `decision-approval-missing:${run.id}:`),
      ].map((prefix) => ({ dedupeKey: { startsWith: prefix } })),
    },
    data: { seenAt: at },
  })
  return [...new Set(runs.map((run) => run.id))]
}

async function personNames(
  organizationId: string,
  userIds: readonly string[]
): Promise<Map<string, string>> {
  const wanted = new Set(userIds)
  if (wanted.size === 0) return new Map()
  try {
    const members = await providers.identity
      .createHostWorkspaceClient()
      .members.list(organizationId)
    if (members.error) return new Map()
    return new Map(
      members.data.data.flatMap((person) => {
        const name = [person.first_name, person.last_name]
          .filter(Boolean)
          .join(' ')
          .trim()
        return wanted.has(person.user_id) && name
          ? [[person.user_id, name] as const]
          : []
      })
    )
  } catch (error) {
    log.warn(
      { error_name: error instanceof Error ? error.name : typeof error },
      'approval_names_unavailable'
    )
    return new Map()
  }
}

async function serializeWithDecisions(
  organizationId: string,
  tenantId: string,
  rows: readonly ApprovalRow[]
) {
  const [decisions, names] = await Promise.all([
    repository.listApprovedDecisions(
      tenantId,
      rows.map((row) => row.id)
    ),
    personNames(
      organizationId,
      rows.map((row) => row.approvedByUserId)
    ),
  ])
  return rows.map((row) =>
    serializeApproval(
      row,
      names.get(row.approvedByUserId) ?? null,
      decisions.filter((decision) => decision.approvalId === row.id)
    )
  )
}

function sameCovers(
  row: ApprovalRow,
  covers: { decisions: boolean; merges: boolean; deploy: boolean }
) {
  return (
    row.coversDecisions === covers.decisions &&
    row.coversMerges === covers.merges &&
    row.coversDeploy === covers.deploy
  )
}

export async function recordApproval(
  organizationId: string,
  targetRef: ApprovalTarget,
  caller: ApprovalCaller,
  input: RecordDeliveryApprovalInput
): Promise<ServiceResult<DeliveryApprovalResult>> {
  const resolved = await resolveTarget(organizationId, targetRef)
  if (resolved.error !== null) return resolved
  const target = resolved.data
  const no = (why: string) => ({ data: null, error: refused(why, target) })

  if (caller.kind === 'delegated')
    return no('A delegated credential cannot record an approval.')
  if (caller.kind === 'service')
    return no(
      'An approval needs the signed-in person, or the session that the person is talking to.'
    )

  const via = caller.kind === 'person' ? 'web' : 'chat'
  const covers = {
    decisions: input.covers?.decisions ?? input.covers === undefined,
    merges: input.covers?.merges ?? false,
    deploy: input.covers?.deploy ?? false,
  }
  const statement = input.statement?.trim() || null
  let approvedByUserId: string
  if (caller.kind === 'session') {
    if (target.noun === 'Goal')
      return no('Words in a chat approve one Plan, never a Goal.')
    if (covers.merges || covers.deploy || !covers.decisions)
      return no(
        'Words in a chat approve Decisions only. Merges and deploy need the button in the web app.'
      )
    if (!statement)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'statement',
          message: 'Pass the exact words of the person in statement.',
        }),
      }
    const approver = await chatApprover(organizationId, target, caller)
    if (approver.error !== null) return approver
    approvedByUserId = approver.data
  } else {
    if (!covers.decisions && !covers.merges && !covers.deploy)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'covers',
          message: 'Choose what to approve: Decisions, merges or deploy.',
        }),
      }
    approvedByUserId = caller.userId
  }

  const ended = () => ({
    data: null,
    error: getError('projects/plan-approval-ended', {
      reason: `This ${target.noun} has ended, so there is nothing left to approve.`,
    }),
  })
  if (target.ended) return ended()

  const outcome = await prisma.$transaction(async (tx) => {
    const { tenantId } = target
    const planIds = await coveredPlanIds(tenantId, targetRef, tx)
    await repository.lockApprovalTarget(tx, tenantId, targetRef, planIds)
    const current = await lockedTarget(tx, tenantId, targetRef)
    if (current.ended) return { error: ended().error }

    await repository.lockDecisions(
      tx,
      tenantId,
      (await repository.listPlanScopeDecisions(tenantId, planIds, tx)).map(
        (decision) => decision.id
      )
    )
    // Read again under the locks: another approval may just have committed.
    const scope = await repository.listPlanScopeDecisions(tenantId, planIds, tx)

    const except = input.except ?? []
    const unknown = except.filter(
      (entry) => !scope.some((decision) => namesDecision(entry, decision))
    )
    if (unknown.length > 0)
      return {
        error: getError('projects/invalid-request', {
          param: 'except',
          message: `No Decision of this ${target.noun} is ${unknown.join(', ')}. Use the id or the number that 876 shows.`,
        }),
      }

    const proposed = scope.filter((decision) => decision.status === 'proposed')
    const gitOwned = await repository.listGitOwnedDecisionIds(
      tenantId,
      proposed.map((decision) => decision.id),
      tx
    )
    const acceptable: ApprovalDecisionRow[] = []
    const stayed: DeliveryApprovalResult['stayed'] = []
    for (const decision of proposed) {
      const reason = isOpenDecision(decision)
        ? 'open-question'
        : except.some((entry) => namesDecision(entry, decision))
          ? 'excepted'
          : decision.provenance === 'git' || gitOwned.has(decision.id)
            ? 'git-owned'
            : !covers.decisions
              ? 'not-covered'
              : null
      if (reason) stayed.push({ ...decisionRef(decision), reason })
      else acceptable.push(decision)
    }

    const active = await repository.findActiveApproval(tenantId, targetRef, tx)
    if (
      active &&
      acceptable.length === 0 &&
      active.via === via &&
      active.approvedByUserId === approvedByUserId &&
      active.statement === statement &&
      sameCovers(active, covers)
    )
      return { approval: active, accepted: [], stayed, unchanged: true }

    const at = timestamp()
    if (active)
      await tx.deliveryApproval.update({
        where: { id: active.id },
        data: {
          endedAt: at,
          endedByUserId: approvedByUserId,
          endReason: 'replaced',
        },
      })
    const approval = await tx.deliveryApproval.create({
      data: {
        id: generateId('deliveryApproval'),
        tenantId,
        projectId: target.projectId,
        ...repository.targetWhere(targetRef),
        planRevisionId: current.planRevisionId,
        coversDecisions: covers.decisions,
        coversMerges: covers.merges,
        coversDeploy: covers.deploy,
        via,
        approvedByUserId,
        recordedByExecutionId:
          caller.kind === 'session' ? caller.sessionId : null,
        statement,
        createdAt: at,
      },
    })
    const runIds = await acceptThroughApproval(
      tx,
      approval,
      acceptable,
      planIds
    )
    return {
      approval,
      accepted: acceptable.map((decision) => ({
        ...decisionRef(decision),
        revision: decision.currentRevision,
      })),
      stayed,
      unchanged: false,
      runIds,
    }
  })
  if ('error' in outcome) return { data: null, error: outcome.error! }

  // A resolved Decision no longer waits on anyone.
  for (const runId of outcome.runIds ?? [])
    await reconcileAgentNotifications(target.tenantId, runId)
  const [approval] = await serializeWithDecisions(
    organizationId,
    target.tenantId,
    [outcome.approval]
  )
  return {
    data: {
      object: 'projects.delivery-approval-result',
      approval: approval!,
      accepted: outcome.accepted,
      stayed: outcome.stayed,
      unchanged: outcome.unchanged,
    },
    error: null,
  }
}

/** The active approval of a Plan: its own, or a later one of its Goal. */
async function activeForPlan(tenantId: string, planId: string) {
  const goalIds = await repository.listPlanGoalIds(tenantId, planId)
  const found = await Promise.all([
    repository.findActiveApproval(tenantId, { planId }),
    ...goalIds.map(async (goalId) => {
      const goal = await repository.findGoalTarget(tenantId, goalId)
      return goal && goal.deletedAt === null && goal.status === 'open'
        ? repository.findActiveApproval(tenantId, { goalId })
        : null
    }),
  ])
  return (
    found
      .filter((row): row is ApprovalRow => row !== null)
      .sort((a, b) => (idTime(a.id) < idTime(b.id) ? 1 : -1))[0] ?? null
  )
}

function count(amount: number, noun: string) {
  return `${amount} ${noun}${amount === 1 ? '' : 's'}`
}

function approvalSentence(
  approval: ApprovalRow,
  name: string | null,
  scope: readonly ApprovalDecisionRow[]
): string {
  const covered: string[] = []
  const missing: string[] = []
  if (approval.coversDecisions)
    covered.push(
      count(
        scope.filter((decision) => decision.acceptedVia === 'approval').length,
        'Decision'
      )
    )
  else missing.push('Decisions')
  if (approval.coversMerges) covered.push('merges')
  else missing.push('merges')
  if (approval.coversDeploy) covered.push('deploy')
  else missing.push('deploy')
  const added = scope.filter(
    (decision) =>
      decision.status === 'proposed' &&
      !isOpenDecision(decision) &&
      addedAfter(decision, approval)
  ).length
  const date = new Date(Number(approval.createdAt) * 1000)
    .toISOString()
    .slice(0, 10)
  return [
    `Approved by ${name ?? approval.approvedByUserId} on ${date} ${approval.via === 'chat' ? 'in chat' : 'in the web app'}: ${covered.join(', ')}.`,
    `New since then: ${added}.`,
    missing.length ? `Not approved: ${missing.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * The line that agents read about a Plan. Null for a Plan that has ended with
 * no approval in force, or that does not exist.
 */
export async function approvalLineForPlan(
  organizationId: string,
  planId: string
): Promise<string | null> {
  try {
    const resolved = await resolveTarget(organizationId, { planId })
    if (resolved.error !== null || resolved.data.ended) return null
    const { tenantId, projectId, page } = resolved.data
    const approval = await activeForPlan(tenantId, planId)
    if (!approval) {
      const setting = await retrieveDecisionApproval(projectId)
      return setting === 'human'
        ? `This plan has no approval yet. The person approves it with "Approve plan" on its page: ${page}`
        : 'This plan has no approval yet. When the person approves it, record it with plan.approve in the same turn.'
    }
    const [scope, names] = await Promise.all([
      repository.listPlanScopeDecisions(tenantId, [planId]),
      personNames(organizationId, [approval.approvedByUserId]),
    ])
    return approvalSentence(
      approval,
      names.get(approval.approvedByUserId) ?? null,
      scope
    )
  } catch (error) {
    log.warn({ planId, err: error }, 'approval_line_unreadable')
    return 'The approval of this plan could not be read. Treat it as not approved.'
  }
}

/** What an import adds to its answer when Decisions came after an approval. */
export async function decisionsAddedSinceApproval(
  organizationId: string,
  planId: string
): Promise<string | null> {
  const line = await approvalLineForPlan(organizationId, planId)
  return line && /New since then: [1-9]/.test(line) ? line : null
}

/** The approvals of a Goal or a Plan, and what approving it now would accept. */
export async function approvalState(
  organizationId: string,
  targetRef: ApprovalTarget
): Promise<ServiceResult<DeliveryApprovalState>> {
  const resolved = await resolveTarget(organizationId, targetRef)
  if (resolved.error !== null) return resolved
  const { tenantId, ended } = resolved.data
  const [rows, planIds] = await Promise.all([
    repository.listApprovals(tenantId, targetRef, HISTORY_LIMIT),
    coveredPlanIds(tenantId, targetRef),
  ])
  const [scope, approvals] = await Promise.all([
    repository.listPlanScopeDecisions(tenantId, planIds),
    serializeWithDecisions(organizationId, tenantId, rows),
  ])
  const proposed = scope.filter((decision) => decision.status === 'proposed')
  const gitOwned = await repository.listGitOwnedDecisionIds(
    tenantId,
    proposed.map((decision) => decision.id)
  )
  const active = ended ? null : (rows.find((row) => !row.endedAt) ?? null)
  const agreed = proposed.filter(
    (decision) =>
      !isOpenDecision(decision) &&
      decision.provenance !== 'git' &&
      !gitOwned.has(decision.id)
  )
  return {
    data: {
      object: 'projects.delivery-approval-state',
      active: approvals.find((approval) => approval.id === active?.id) ?? null,
      approvals,
      pending: ended ? [] : agreed.map(decisionRef),
      open: ended ? [] : proposed.filter(isOpenDecision).map(decisionRef),
      newSinceApproval: active
        ? agreed.filter((decision) => addedAfter(decision, active)).length
        : 0,
      ended,
    },
    error: null,
  }
}

async function findApproval(organizationId: string, approvalId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  const row = tenant
    ? await repository.findApproval(tenant.id, approvalId)
    : null
  return tenant && row ? { tenantId: tenant.id, row } : null
}

export async function retrieveApproval(
  organizationId: string,
  approvalId: string
) {
  const found = await findApproval(organizationId, approvalId)
  if (!found)
    return {
      data: null,
      error: getError('projects/plan-approval-not-found'),
    }
  const [approval] = await serializeWithDecisions(
    organizationId,
    found.tenantId,
    [found.row]
  )
  return { data: approval!, error: null }
}

/** Ends an approval. Accepted Decisions stay accepted. */
export async function withdrawApproval(
  organizationId: string,
  approvalId: string,
  caller: ApprovalCaller
) {
  const found = await findApproval(organizationId, approvalId)
  if (!found)
    return {
      data: null,
      error: getError('projects/plan-approval-not-found'),
    }
  if (caller.kind !== 'person')
    return {
      data: null,
      error: getError('projects/plan-approval-refused', {
        reason:
          'Only a signed-in person can withdraw an approval, in the web app.',
      }),
    }
  // Guarded, so that an approval that ended in the meantime keeps its ending.
  await prisma.deliveryApproval.updateMany({
    where: { tenantId: found.tenantId, id: approvalId, endedAt: null },
    data: {
      endedAt: timestamp(),
      endedByUserId: caller.userId,
      endReason: 'withdrawn',
    },
  })
  const current = await retrieveApproval(organizationId, approvalId)
  if (current.error !== null) return current
  if (current.data.endReason !== 'withdrawn')
    return {
      data: null,
      error: getError('projects/plan-approval-ended', {
        reason: `This approval already ended as ${current.data.endReason}.`,
      }),
    }
  return current
}

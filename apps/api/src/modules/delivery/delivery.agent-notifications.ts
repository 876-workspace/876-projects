import { isTerminalRun } from '@876/projects/contracts'
import type { AgentWorkState } from '../agent-sessions/agent-session.work-state.js'

import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import {
  completeNotifications,
  createNotificationRecord,
} from '../automation/index.js'
import {
  resolveAgentWorkState,
  type AgentWorkStateInput,
} from '../agent-sessions/agent-session.work-state.js'
import { TERMINAL_RUN_STATUSES } from './delivery.lifecycle.js'

const log = getLogger('delivery-agent-notifications')

/** The Inbox kinds an agent change can create. Only changes that need a person (D04). */
export const AGENT_NOTIFICATION_KINDS = [
  'agent.needs-input',
  'agent.needs-approval',
  'agent.failed',
  'agent.stale',
  'agent.ready-for-review',
] as const
export type AgentNotificationKind = (typeof AGENT_NOTIFICATION_KINDS)[number]

const KIND_BY_STATE: Partial<Record<AgentWorkState, AgentNotificationKind>> = {
  'needs-input': 'agent.needs-input',
  'needs-approval': 'agent.needs-approval',
  failed: 'agent.failed',
  stale: 'agent.stale',
  'ready-for-review': 'agent.ready-for-review',
}

/**
 * These ask the person to act, so they leave the Inbox on their own once the
 * Run moves past them. Failed and ready-for-review stay until cleared (D05).
 */
const AUTO_DONE_KINDS: readonly AgentNotificationKind[] = [
  'agent.needs-input',
  'agent.needs-approval',
  'agent.stale',
]

const TITLES: Record<AgentNotificationKind, string> = {
  'agent.needs-input': 'An agent is waiting for your input',
  'agent.needs-approval': 'An agent is waiting for your approval',
  'agent.failed': 'An agent run failed',
  'agent.stale': 'An agent stopped responding',
  'agent.ready-for-review': 'An agent finished work for your review',
}

export function agentNotificationKind(
  state: AgentWorkState | null
): AgentNotificationKind | null {
  return (state && KIND_BY_STATE[state]) ?? null
}

/** `run:<runId>:<kind>:<ref>`; a retry resolves to the existing item. */
export function agentNotificationDedupeKey(
  runId: string,
  kind: AgentNotificationKind,
  ref: string
): string {
  return `run:${runId}:${kind}:${ref}`
}

const OPEN_DECISION = {
  status: 'proposed',
  OR: [
    { kind: 'open-question' },
    { title: { startsWith: 'OPEN:' } },
    { bodyMarkdown: { startsWith: 'OPEN:' } },
  ],
}

type ReconcileOptions = {
  /** Unix seconds. */
  now?: number
  /** Executions with fresh presence; loaded once per call when omitted. */
  activeExecutionIds?: ReadonlySet<string>
}

async function loadActiveExecutionIds(
  tenantId: string,
  createdByUserId: string | undefined,
  now: number
): Promise<Set<string>> {
  // Loaded lazily: agent-sessions imports this module's package.
  const { listActiveAgentSessions } = await import(
    '../agent-sessions/agent-session.service.js'
  )
  const active = await listActiveAgentSessions({
    tenantId,
    ...(createdByUserId ? { createdByUserId } : {}),
    now,
  })
  return new Set(active.map((execution) => execution.id))
}

/**
 * Brings one Run's Inbox items in line with the Run: creates the item for its
 * current agent state when that state needs a person, and marks items whose
 * condition has passed done. Idempotent, so every transition point can call it
 * and a retry never adds a second item. Never throws.
 */
export async function reconcileAgentNotifications(
  tenantId: string,
  runId: string,
  options: ReconcileOptions = {}
): Promise<AgentNotificationKind | null> {
  try {
    const now = options.now ?? nowUnixSeconds()
    const run = await prisma.run.findFirst({
      where: { tenantId, id: runId },
      select: {
        id: true,
        status: true,
        completedAt: true,
        createdByUserId: true,
        issue: { select: { id: true, identifier: true, title: true } },
        executions: {
          orderBy: [
            { startedAt: { sort: 'desc', nulls: 'last' } },
            { createdAt: 'desc' },
          ],
          take: 1,
          select: { id: true, status: true },
        },
        decisions: { where: OPEN_DECISION, select: { id: true }, take: 1 },
      },
    })
    if (!run?.createdByUserId) return null
    const latest = run.executions[0] ?? null
    const decision = run.decisions[0] ?? null
    // The resolver reads this only for a finished Run.
    const issueClosedByAgent =
      isTerminalRun(run) &&
      (
        await prisma.issueEvent.findFirst({
          where: { tenantId, issueId: run.issue.id, type: 'closed' },
          orderBy: { createdAt: 'desc' },
          select: { actorType: true },
        })
      )?.actorType === 'agent'
    const activeExecutionIds =
      options.activeExecutionIds ??
      (latest?.status === 'running'
        ? await loadActiveExecutionIds(tenantId, run.createdByUserId, now)
        : new Set<string>())
    const input: AgentWorkStateInput = {
      runStatus: run.status,
      runCompletedAt: run.completedAt === null ? null : Number(run.completedAt),
      latestExecution: latest,
      activeExecutionIds,
      hasOpenDecision: decision !== null,
      issueClosedByAgent,
      now,
    }
    const kind = agentNotificationKind(resolveAgentWorkState(input))

    if (kind) {
      // One item per transition: a Decision for approvals, an Execution otherwise.
      const ref =
        kind === 'agent.needs-approval'
          ? (decision?.id ?? latest?.id ?? 'run')
          : (latest?.id ?? 'run')
      await createNotificationRecord(tenantId, {
        userId: run.createdByUserId,
        kind,
        title: `${run.issue.identifier}: ${TITLES[kind]}`,
        subjectType: 'run',
        subjectId: run.id,
        dedupeKey: agentNotificationDedupeKey(run.id, kind, ref),
        actorType: 'agent',
        actorId: latest?.id ?? null,
        groupKey: `run:${run.id}`,
      })
    }
    for (const stale of AUTO_DONE_KINDS)
      if (stale !== kind)
        await completeNotifications(tenantId, `run:${run.id}:${stale}:`, [stale])
    return kind
  } catch (error) {
    // The Inbox must never fail the delivery write that called it.
    log.warn({ tenantId, runId, error }, 'agent notification failed')
    return null
  }
}

/**
 * Presence expiring writes nothing, so a Run that went quiet is found here:
 * every non-terminal Run with a running Execution is reconciled. Called from
 * the automation worker's periodic drain.
 */
export async function sweepAgentNotifications(
  tenantId: string,
  now: number = nowUnixSeconds()
): Promise<number> {
  try {
    const runs = await prisma.run.findMany({
      where: {
        tenantId,
        createdByUserId: { not: null },
        status: { notIn: [...TERMINAL_RUN_STATUSES] },
        OR: [
          { executions: { some: { status: 'running' } } },
          { decisions: { some: OPEN_DECISION } },
        ],
      },
      select: { id: true },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    })
    if (runs.length === 0) return 0
    const activeExecutionIds = await loadActiveExecutionIds(
      tenantId,
      undefined,
      now
    )
    let emitted = 0
    for (const run of runs)
      if (
        await reconcileAgentNotifications(tenantId, run.id, {
          now,
          activeExecutionIds,
        })
      )
        emitted += 1
    return emitted
  } catch (error) {
    log.warn({ tenantId, error }, 'agent notification sweep failed')
    return 0
  }
}


/** The periodic drain's entry point: sweeps every Projects tenant. */
export async function sweepAllAgentNotifications(
  now: number = nowUnixSeconds()
): Promise<void> {
  try {
    const tenants = await prisma.tenant.findMany({ select: { id: true } })
    for (const tenant of tenants) await sweepAgentNotifications(tenant.id, now)
  } catch (error) {
    log.warn({ error }, 'agent notification sweep failed')
  }
}

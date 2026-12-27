/**
 * D01: a Run closes by itself once nothing is left to do on it. Its own Issue
 * and every Issue its steps and Briefs name are closed, no session of it is
 * running. A merged PR can account for unfinished Briefs.
 */
import type {
  CloseFinishedRunOutcome,
  ClosedRun,
} from '@876/projects/contracts'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { getLogger } from '../../platform/logger.js'
import { resolveResultCompletionBlockers } from './delivery.completion.js'
import { readRunCompletionState } from './delivery.finalization-repository.js'
import { completeRun } from './delivery.finalization-service.js'
import {
  isTerminalRunStatus,
  TRANSITIONS_TO_VERIFYING,
} from './delivery.lifecycle.js'
import { cascadePhasesOfIssuesSafely } from './delivery.status-cascade.js'
import * as repository from './delivery.run-auto-close.repository.js'
import {
  requireDeliveryEnabled,
  resolveEnabledTenant,
  updateRun,
} from './delivery.service.js'

const log = getLogger('delivery-auto-close')

const SUMMARIES = {
  completed:
    'Closed by the server: its Issue and every Issue named by its steps and Briefs are closed, and no session or Brief was open.',
  issueCanceled:
    'Closed by the server as canceled: its Issue is canceled and no session or Brief was open.',
  neverRan:
    'Closed by the server as canceled: its Issue is done and nothing ever ran on it.',
}

export type RunClosureFacts = {
  ownIssue: { id: string; key: string; done: boolean; canceled: boolean }
  /** Keys of the Issues that steps and Briefs name and that are still open. */
  openNamedIssues: string[]
  runningSessionIds: string[]
  lastActivityAt: number
  mergedPrUrl?: string
  openBriefIds: string[]
  executionCount: number
}

export type RunClosureDecision =
  | { action: 'completed' | 'canceled'; summary: string }
  | {
      action: 'open'
      reason: 'issue-open' | 'session-running' | 'brief-open'
      ids: string[]
    }

const DAY_SECONDS = 24 * 60 * 60

export function decideRunClosure(
  facts: RunClosureFacts,
  now = nowUnixSeconds()
): RunClosureDecision {
  const { ownIssue } = facts
  const openIssues = [
    ...(ownIssue.done || ownIssue.canceled ? [] : [ownIssue.key]),
    ...facts.openNamedIssues,
  ]
  if (openIssues.length)
    return { action: 'open', reason: 'issue-open', ids: openIssues }
  const silent = facts.lastActivityAt <= now - DAY_SECONDS
  if (facts.runningSessionIds.length && !silent)
    return {
      action: 'open',
      reason: 'session-running',
      ids: facts.runningSessionIds,
    }
  if (facts.openBriefIds.length && !facts.mergedPrUrl && !silent)
    return { action: 'open', reason: 'brief-open', ids: facts.openBriefIds }
  if (silent && (facts.runningSessionIds.length || facts.openBriefIds.length))
    return {
      action:
        ownIssue.canceled || !facts.executionCount ? 'canceled' : 'completed',
      summary: 'All Issues closed and no session activity for 24 hours.',
    }
  if (ownIssue.canceled)
    return { action: 'canceled', summary: SUMMARIES.issueCanceled }
  if (!facts.executionCount)
    return { action: 'canceled', summary: SUMMARIES.neverRan }
  return {
    action: 'completed',
    summary: facts.mergedPrUrl
      ? `All Issues closed and no sessions running after merge of ${facts.mergedPrUrl}.`
      : SUMMARIES.completed,
  }
}

/**
 * Decides one open Run and, unless `dryRun`, closes it through `completeRun`.
 * Null when the Run is missing or already closed.
 */
export async function closeRunIfFinished(
  tenant: { id: string; organizationId: string },
  runId: string,
  options: { dryRun?: boolean } = {}
): Promise<CloseFinishedRunOutcome | null> {
  const facts = await repository.readRunClosureFacts(tenant.id, runId)
  if (!facts || isTerminalRunStatus(facts.status)) return null
  const base = {
    runId,
    issueId: facts.ownIssue.id,
    issueKey: facts.ownIssue.key,
  }
  const now = nowUnixSeconds()
  let decision = decideRunClosure(facts, now)
  if (decision.action === 'open') return { ...base, ...decision }

  // Ask what `completeRun` would refuse before the Run is moved at all.
  const state = await readRunCompletionState(tenant.id, facts.projectId, runId)
  if (!state) return null
  const blockers = resolveResultCompletionBlockers(
    { ...state, run: { ...state.run, status: 'verifying' } },
    decision.action
    // Server completion records open tasks as unfinished work.
  ).filter(
    (blocker) =>
      blocker.kind !== 'tasks' &&
      blocker.kind !== 'briefs' &&
      !(facts.runningSessionIds.length && blocker.kind === 'executions')
  )
  if (blockers.length)
    return {
      ...base,
      action: 'open',
      reason: 'completion-blocked',
      ids: blockers.map((blocker) => blocker.kind),
    }
  if (options.dryRun) return { ...base, action: decision.action, ids: [] }

  if (facts.runningSessionIds.length) {
    await repository.retireSilentSessions(
      tenant.id,
      runId,
      toDbUnixSeconds(now),
      toDbUnixSeconds(now - DAY_SECONDS)
    )
    // Re-read every gate after locking. A heartbeat or a new worker may have won.
    const current = await repository.readRunClosureFacts(tenant.id, runId)
    if (!current || isTerminalRunStatus(current.status)) return null
    if (current.runningSessionIds.length)
      return {
        ...base,
        action: 'open',
        reason: 'session-running',
        ids: current.runningSessionIds,
      }
    decision = decideRunClosure(current, now)
    if (decision.action === 'open') return { ...base, ...decision }
  }

  const refused = (code: string): CloseFinishedRunOutcome => ({
    ...base,
    action: 'open',
    reason: 'refused',
    ids: [code],
  })
  // Only a successful result has to pass through `verifying`.
  if (decision.action === 'completed')
    for (const status of TRANSITIONS_TO_VERIFYING[facts.status] ?? []) {
      const moved = await updateRun(
        tenant.organizationId,
        runId,
        { status },
        true
      )
      if (moved.error) return refused(moved.error.code)
    }
  const completed = await completeRun(
    tenant.organizationId,
    runId,
    {
      result: decision.action,
      completionSummary: decision.summary,
      ...(facts.openBriefIds.length
        ? { openBriefsReason: decision.summary }
        : {}),
    },
    null,
    false,
    undefined,
    true
  )
  if (completed.error) return refused(completed.error.code)
  return { ...base, action: decision.action, ids: [] }
}

async function closeEach(
  tenant: { id: string; organizationId: string },
  runIds: readonly string[]
): Promise<ClosedRun[]> {
  const closed: ClosedRun[] = []
  for (const runId of runIds) {
    try {
      const outcome = await closeRunIfFinished(tenant, runId)
      if (outcome && outcome.action !== 'open')
        closed.push({ id: runId, result: outcome.action })
      else if (outcome?.reason === 'refused')
        log.warn(
          { runId, codes: outcome.ids },
          'delivery.run_auto_close_refused'
        )
    } catch (error) {
      log.warn({ runId, err: error }, 'delivery.run_auto_close_failed')
    }
  }
  return closed
}

/**
 * After Issues closed: the plan phases that name them, then the open Runs of
 * those Issues and the Runs whose steps or Briefs name them. Never throws; the
 * Issue change already committed.
 */
export async function closeRunsForIssuesSafely(
  organizationId: string,
  issueIds: readonly string[],
  exceptRunIds: readonly string[] = []
): Promise<ClosedRun[]> {
  if (!issueIds.length) return []
  try {
    const tenant = await resolveEnabledTenant(organizationId)
    if (tenant.error) return []
    // Phases first: a Brief its Issues completed no longer holds a Run open.
    await cascadePhasesOfIssuesSafely(tenant.data.id, issueIds)
    const runIds = await repository.listOpenRunIdsNamingIssues(tenant.data.id, [
      ...issueIds,
    ])
    return await closeEach(
      { id: tenant.data.id, organizationId },
      runIds.filter((id) => !exceptRunIds.includes(id))
    )
  } catch (error) {
    log.warn({ issueIds, err: error }, 'delivery.run_auto_close_failed')
    return []
  }
}

/**
 * After sessions ended: the Runs they were on that now have no running session
 * and whose Issue is closed. Never throws.
 */
export async function closeRunsOfEndedSessionsSafely(
  tenantId: string,
  executionIds: readonly string[]
): Promise<void> {
  if (!executionIds.length) return
  try {
    const rows = await repository.listIdleRunsOfSessions(tenantId, [
      ...executionIds,
    ])
    for (const row of rows)
      await closeEach(
        { id: tenantId, organizationId: row.tenant.organizationId },
        [row.id]
      )
  } catch (error) {
    log.warn({ executionIds, err: error }, 'delivery.run_auto_close_failed')
  }
}

// The hourly Worker trigger visits tenants even after their last session ended.
export async function sweepFinishedRuns() {
  let after: string | undefined
  for (;;) {
    const tenants = await repository.listTenantsWithFinishedIssues(after)
    if (!tenants.length) return
    for (const tenant of tenants) {
      try {
        if (await requireDeliveryEnabled(tenant.id)) continue
        const ids = await repository.takeOldestRuns(
          tenant.id,
          toDbUnixSeconds(nowUnixSeconds())
        )
        await closeEach(tenant, ids)
      } catch (error) {
        log.warn(
          { tenantId: tenant.id, err: error },
          'delivery.run_auto_close_failed'
        )
      }
    }
    after = tenants.at(-1)?.id
  }
}

/** One page of the organization's open Runs, each closed or reported. */
export async function closeFinishedRuns(
  organizationId: string,
  input: { dryRun?: boolean; limit: number; cursor?: string }
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const rows = await repository.listOpenRunPage(
    tenant.data.id,
    input.limit + 1,
    input.cursor
  )
  const page = rows.slice(0, input.limit)
  const runs: CloseFinishedRunOutcome[] = []
  for (const row of page) {
    try {
      const outcome = await closeRunIfFinished(
        { id: tenant.data.id, organizationId },
        row.id,
        { dryRun: input.dryRun }
      )
      if (outcome) runs.push(outcome)
    } catch (error) {
      log.warn({ runId: row.id, err: error }, 'delivery.run_auto_close_failed')
      runs.push({
        runId: row.id,
        issueId: row.issueId,
        issueKey: row.issue.identifier,
        action: 'open',
        reason: 'refused',
        ids: [],
      })
    }
  }
  return {
    data: {
      runs,
      nextCursor: rows.length > input.limit ? (page.at(-1)?.id ?? null) : null,
    },
    error: null,
  }
}

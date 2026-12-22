import { sameAccountRef, type AgentSession, type ExecutionReport } from '@876/projects'
import {
  formatDuration,
  type DaemonEvent,
  type DaemonProcessSummary,
  type WaitReason,
} from '@876/projects/agent-daemon'
import { CATALOG_LAUNCH_IDS } from '@876/projects/ai-catalog/seed'
import type { AgentRouteHealth } from '@876/projects/route-health'

import { createBucketMap, readBucketOverrides, type BucketMap } from './buckets.js'
import { isRouteSuspended } from './route-suspension.js'
import { bucketStatus, UsageLedger, type LedgerRow } from './usage-ledger.js'

/** Normalizes a catalog harness key (e.g. `antigravity`, `claude-code`, `codex-cli`) to its launch harness id. */
export function normalizeLaunchHarness(harness: string): string {
  return CATALOG_LAUNCH_IDS[harness] ?? harness
}

/** Default silence period after which `eight76 wait` treats a worker as stalled. */
export const DEFAULT_WAIT_INACTIVITY_MS = 10 * 60_000

const TERMINAL_STATUSES = new Set([
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
])
const SYNTHETIC_RECOVERY_TITLE = /^Recovery report \(synthetic\)/

/**
 * Parses milliseconds (`"5000"`, `"0"`) or a short duration (`"30s"`, `"5m"`,
 * `"1h"`, `"500ms"`). Returns null when invalid or negative.
 */
export function parseWaitDurationMs(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const ms = Number(trimmed)
    return Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null
  }
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/i.exec(trimmed)
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount < 0) return null
  const unit = match[2]!.toLowerCase()
  const factor =
    unit === 'ms' ? 1 : unit === 's' ? 1000 : unit === 'm' ? 60_000 : 3_600_000
  return Math.round(amount * factor)
}

export type AccountQuotaCheckInput = {
  harness: string
  accountRef: string
  model?: string | null
  /** Unix seconds; ignore exhaustions observed strictly before this time. */
  sinceSec: number
}

export type AccountQuotaCheckResult = {
  exhausted: boolean
  observedAt?: number
  resetsAt?: number | null
  detail?: string | null
  bucket?: string
}

export type AccountQuotaChecker = (
  scope: AccountQuotaCheckInput
) => Promise<AccountQuotaCheckResult | null>

export function formatAccountQuotaDetail(
  harness: string,
  bucket: string,
  resetsAt: number | null | undefined
): string {
  const scope = bucket && bucket !== harness ? `${harness}/${bucket}` : harness
  const reset =
    resetsAt !== null && resetsAt !== undefined && Number.isFinite(resetsAt)
      ? ` (resets at ${new Date(resetsAt * 1000).toISOString().replace(':00.000Z', 'Z')})`
      : ''
  return `Account quota exhausted for ${scope}${reset}.`
}

/**
 * Checks whether an account+bucket hit its quota limit at or after `sinceSec`,
 * using both usage ledger readings and recorded quota route suspensions.
 */
export function evaluateAccountQuota(
  rows: readonly LedgerRow[],
  routes: readonly AgentRouteHealth[],
  scope: AccountQuotaCheckInput,
  nowSec: number,
  buckets: BucketMap = createBucketMap()
): AccountQuotaCheckResult {
  const harness = normalizeLaunchHarness(scope.harness)
  const bucket = buckets.bucketOf(harness, scope.model)
  const quotaRoutes = routes
    .filter((route) => route.reason === 'quota')
    .sort((a, b) => b.observedAt - a.observedAt)
  const routeCheck = isRouteSuspended(
    harness,
    scope.accountRef,
    scope.model ?? null,
    quotaRoutes,
    nowSec,
    buckets
  )
  const status = bucketStatus(
    rows,
    {
      harnessKey: harness,
      accountRef: scope.accountRef,
      bucket,
      model: scope.model ?? null,
    },
    nowSec
  )
  const routeActive =
    routeCheck.suspended &&
    routeCheck.record !== undefined &&
    routeCheck.record.observedAt >= scope.sinceSec &&
    (status.state !== 'available' ||
      status.observedAt === null ||
      routeCheck.record.observedAt >= status.observedAt)
  if (routeActive && routeCheck.record) {
    return {
      exhausted: true,
      observedAt: routeCheck.record.observedAt,
      resetsAt: routeCheck.record.resetAt,
      detail:
        routeCheck.record.detail ??
        formatAccountQuotaDetail(harness, bucket, routeCheck.record.resetAt),
      bucket,
    }
  }
  if (
    status.state === 'exhausted' &&
    status.observedAt !== null &&
    status.observedAt >= scope.sinceSec
  ) {
    return {
      exhausted: true,
      observedAt: status.observedAt,
      resetsAt: status.resetsAt,
      detail: formatAccountQuotaDetail(harness, bucket, status.resetsAt),
      bucket,
    }
  }
  return { exhausted: false, bucket }
}

/** Reads the local usage ledger cache without making network or CLI calls. */
export function createLocalAccountQuotaChecker(
  homeDir: string,
  nowSec: () => number = () => Math.floor(Date.now() / 1000)
): AccountQuotaChecker {
  const ledger = new UsageLedger({ homeDir })
  return async (scope) => {
    try {
      const [rows, routes] = await Promise.all([
        ledger.cached(),
        ledger.routes(),
      ])
      if (rows.length === 0 && routes.length === 0) return { exhausted: false }
      const buckets = createBucketMap(readBucketOverrides(homeDir))
      return evaluateAccountQuota(rows, routes, scope, nowSec(), buckets)
    } catch {
      return null
    }
  }
}

/** Whether a route health scopeKey (`harness|accountRef|model[|bucket]`) covers a worker's route. */
export function routeScopeMatchesWorker(
  scopeKey: string,
  worker: {
    harness: string
    accountRef: string | null | undefined
    model: string | null | undefined
  },
  buckets: BucketMap = createBucketMap()
): boolean {
  const parts = scopeKey.split('|')
  if (parts.length < 3) return false
  const [rawHarness, accountRef, model, bucket] = parts
  const harness = normalizeLaunchHarness(rawHarness ?? '')
  const workerHarness = normalizeLaunchHarness(worker.harness)
  if (harness !== workerHarness) return false
  if (
    accountRef &&
    accountRef !== '*' &&
    !sameAccountRef(accountRef, worker.accountRef)
  )
    return false
  const workerBucket = buckets.bucketOf(workerHarness, worker.model)
  if (bucket && bucket !== '*') return bucket === workerBucket
  if (model && model !== '*') {
    return (
      model === worker.model ||
      buckets.bucketOf(workerHarness, model) === workerBucket
    )
  }
  return true
}

export function parseIsoMs(value: string | null | undefined): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

/**
 * Latest real worker activity timestamp (ms). Deliberately ignores
 * `processHeartbeatAt`, which advances even while a worker is stalled.
 */
export function latestWorkerActivityMs(
  local: DaemonProcessSummary | null,
  session: AgentSession | null,
  previousMs: number | undefined,
  fallbackMs: number
): number {
  const candidates = [
    local?.lastActivityAt ?? null,
    local?.startedAt ?? null,
    parseIsoMs(session?.lastActivityAt),
    parseIsoMs(session?.runtimeSummary?.lastActivityAt),
    parseIsoMs(session?.activity?.at),
    parseIsoMs(session?.startedAt),
    previousMs ?? null,
  ].filter((value): value is number => value !== null && Number.isFinite(value))
  return candidates.length > 0 ? Math.max(...candidates) : fallbackMs
}

export function waitReasonFor(
  event: Pick<DaemonEvent, 'runtimeStatus' | 'endReason' | 'waitReason'>
): WaitReason | undefined {
  if (event.waitReason) return event.waitReason
  if (event.endReason === 'usage-limit') return 'quota-exhausted'
  if (event.endReason === 'lost' || event.runtimeStatus === 'lost')
    return 'process-gone'
  return undefined
}

/** Returns a `report-final` wait event once a worker has filed a non-recovery final report. */
export function finalReportEvent(
  session: AgentSession | null,
  fallbackReports?: readonly ExecutionReport[] | null,
  executionId?: string,
  parentId?: string | null
): DaemonEvent | null {
  const sessionReport = session?.report
  if (
    session &&
    sessionReport &&
    sessionReport.status === 'final' &&
    !SYNTHETIC_RECOVERY_TITLE.test(sessionReport.title ?? '')
  ) {
    const ended = session.endedAt != null || session.state === 'ended'
    const terminalStatus =
      session.processStatus && TERMINAL_STATUSES.has(session.processStatus)
        ? (session.processStatus as DaemonEvent['runtimeStatus'])
        : null
    return {
      seq: 0,
      executionId: session.id,
      parentExecutionId: session.parentId ?? parentId ?? null,
      runtimeStatus: terminalStatus ?? (ended ? 'exited' : 'reported'),
      endReason:
        (session.endReason?.reason as DaemonEvent['endReason']) ??
        (sessionReport.result === 'completed' ? 'completed' : null),
      waitReason: 'report-final',
      ...(sessionReport.summary ? { endDetail: sessionReport.summary } : {}),
      reportId: sessionReport.id,
    }
  }
  if (session?.report === undefined && fallbackReports?.length) {
    const report = fallbackReports.find(
      (item) => item.kind !== 'recovery' && item.status === 'final'
    )
    if (report) {
      const ended =
        session !== null &&
        (session.endedAt != null || session.state === 'ended')
      const terminalStatus =
        session?.processStatus && TERMINAL_STATUSES.has(session.processStatus)
          ? (session.processStatus as DaemonEvent['runtimeStatus'])
          : null
      return {
        seq: 0,
        executionId: session?.id ?? executionId ?? report.executionId,
        parentExecutionId: session?.parentId ?? parentId ?? null,
        runtimeStatus: terminalStatus ?? (ended ? 'exited' : 'reported'),
        endReason:
          (session?.endReason?.reason as DaemonEvent['endReason']) ??
          (report.result === 'completed' ? 'completed' : null),
        waitReason: 'report-final',
        ...(report.summary ? { endDetail: report.summary } : {}),
        reportId: report.id,
      }
    }
  }
  return null
}

export function quotaWaitEvent(input: {
  executionId: string
  parentExecutionId: string | null
  runtimeStatus?: DaemonEvent['runtimeStatus']
  detail?: string | null
  reportId: string | null
}): DaemonEvent {
  return {
    seq: 0,
    executionId: input.executionId,
    parentExecutionId: input.parentExecutionId,
    runtimeStatus: input.runtimeStatus ?? 'stalled',
    endReason: 'usage-limit',
    waitReason: 'quota-exhausted',
    endDetail: input.detail ?? 'Account quota exhausted.',
    reportId: input.reportId,
  }
}

export function processGoneEvent(input: {
  executionId: string
  parentExecutionId: string | null
  detail?: string | null
  reportId: string | null
}): DaemonEvent {
  return {
    seq: 0,
    executionId: input.executionId,
    parentExecutionId: input.parentExecutionId,
    runtimeStatus: 'lost',
    endReason: 'lost',
    waitReason: 'process-gone',
    endDetail: input.detail ?? 'Worker process is no longer running.',
    reportId: input.reportId,
  }
}

export function inactivityTimeoutEvent(input: {
  executionId: string
  parentExecutionId: string | null
  idleMs: number
  limitMs: number
  reportId: string | null
}): DaemonEvent {
  return {
    seq: 0,
    executionId: input.executionId,
    parentExecutionId: input.parentExecutionId,
    runtimeStatus: 'stalled',
    endReason: null,
    waitReason: 'inactivity-timeout',
    endDetail: `No worker activity for ${formatDuration(input.idleMs)} (limit ${formatDuration(input.limitMs)}).`,
    reportId: input.reportId,
  }
}

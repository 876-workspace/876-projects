import type { DelegationApi } from './delegations.js'
import { LAUNCH_SETTLE_MS } from './exit-reasons.js'
import { projectsRequestDeadline } from './offline-executions.js'
import { redactSecrets } from './redact.js'
import { parseWaitDurationMs } from './wait-health.js'

export const DEFAULT_CONFIRM_TIMEOUT_MS = 30_000
export const CONFIRM_POLL_MS = 500

/** `--confirm-timeout` of `run` and `delegate`; null when it does not parse. */
export function parseConfirmTimeout(
  value: string | null | undefined
): number | null {
  return value ? parseWaitDurationMs(value) : null
}

export const CONFIRM_TIMEOUT_USAGE =
  '--confirm-timeout needs a duration such as 30s or 2m, or 0 to turn the check off.'

const FAILED_STATUSES = new Set([
  'startup_failed',
  'exited',
  'lost',
  'cancelled',
])

export type LaunchConfirmation =
  | {
      status: 'running'
      pid: number
      machine: string | null
      confirmedAt: string
    }
  /** It ended at once, after filing its own report. */
  | { status: 'finished' }
  | { status: 'failed'; reason: string }
  | { status: 'unconfirmed'; waitedMs: number; lastStatus?: string }
  | { status: 'skipped' }

type SessionLike = {
  state?: string
  endReason?: { reason: string; detail: string | null } | null
  launchFailed?: boolean
  processStatus?: string | null
  runtime?: { pid?: number | null; machineId?: string | null } | null
  report?: { synthetic?: boolean } | null
  summary?: string | null
  title?: string
}

export type RetrieveSession = () => Promise<
  | {
      data?: SessionLike | null
      error?: unknown
    }
  | null
  | undefined
>

function failureReason(session: SessionLike): string {
  const end = session.endReason
  if (end?.detail) return `${end.reason}: ${end.detail}`
  if (end?.reason) return String(end.reason)
  if (session.summary) return session.summary
  if (session.launchFailed || session.processStatus === 'startup_failed')
    return 'startup-failed: The worker ended before it connected. The launcher reported no detail.'
  if (session.title) return session.title
  return session.processStatus ?? 'the worker ended before it ran'
}

function pidExists(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * Polls the execution (read-only) until its process is running, it failed to
 * start, or `timeoutMs` passes. With `settleMs` a running worker is watched
 * that much longer, so one that ends at once without a report counts as
 * failed. `timeoutMs` 0 turns the check off.
 */
export async function confirmLaunch(options: {
  retrieve: RetrieveSession
  timeoutMs: number
  local: boolean
  settleMs?: number
  pollMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  pidAlive?: (pid: number) => boolean
}): Promise<LaunchConfirmation> {
  if (options.timeoutMs <= 0) return { status: 'skipped' }
  const now = options.now ?? Date.now
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const alive = options.pidAlive ?? pidExists
  const pollMs = options.pollMs ?? CONFIRM_POLL_MS
  const settleMs = options.settleMs ?? 0
  const started = now()
  let running: Extract<LaunchConfirmation, { status: 'running' }> | null = null
  let runningAt = 0
  let lastStatus: string | undefined
  const stillAlive = () =>
    running !== null && (!options.local || alive(running.pid))
  for (;;) {
    let result: Awaited<ReturnType<RetrieveSession>> = null
    try {
      result = await options.retrieve()
    } catch {
      result = null
    }
    const session = result?.data
    if (session) {
      const status = session.processStatus ?? null
      lastStatus = status ?? session.state
      const pid = session.runtime?.pid ?? null
      if (
        session.launchFailed ||
        (status && FAILED_STATUSES.has(status)) ||
        session.state === 'ended'
      ) {
        if (session.report && !session.report.synthetic)
          return running ?? { status: 'finished' }
        return {
          status: 'failed',
          reason: redactSecrets(failureReason(session)),
        }
      }
      const hasStarted = status === 'running' || status === 'connected'
      if (hasStarted && pid && (!options.local || alive(pid))) {
        if (!running) {
          runningAt = now()
          running = {
            status: 'running',
            pid,
            machine: session.runtime?.machineId ?? null,
            confirmedAt: new Date(runningAt).toISOString(),
          }
        }
        if (now() - runningAt >= settleMs) return running
      }
    }
    const elapsed = now() - started
    const limit = options.timeoutMs + (running ? settleMs : 0)
    if (elapsed + pollMs > limit) {
      return running && stillAlive()
        ? running
        : {
            status: 'unconfirmed',
            waitedMs: elapsed,
            ...(lastStatus ? { lastStatus } : {}),
          }
    }
    await sleep(pollMs)
  }
}

export type ConfirmClock = Pick<
  Parameters<typeof confirmLaunch>[0],
  'now' | 'sleep' | 'pidAlive' | 'pollMs'
>

/** The one start check of `run` and `delegate`, read from the launch's session. */
export async function checkLaunch(input: {
  api: DelegationApi
  executionId: string
  local: boolean
  timeoutMs: number
  clock?: ConfirmClock
}): Promise<LaunchConfirmation> {
  const sessions = input.api.projects?.agentSessions
  if (typeof sessions?.retrieve !== 'function') return { status: 'skipped' }
  return confirmLaunch({
    ...input.clock,
    local: input.local,
    timeoutMs: input.timeoutMs,
    settleMs: LAUNCH_SETTLE_MS,
    retrieve: () =>
      sessions.retrieve(
        input.api.organizationId,
        input.executionId,
        projectsRequestDeadline()
      ),
  })
}

export function unconfirmedWarning(
  executionId: string,
  waitedMs: number
): string {
  return `Start of ${executionId} not confirmed after ${Math.round(waitedMs / 1000)}s; check eight76 children.`
}

/** The rights a launch holds beyond a plain worker's, as one output line. */
export function rightsLine(
  extraCapabilities: readonly string[] | undefined
): string | null {
  return extraCapabilities?.length
    ? `Rights beyond a plain worker: ${extraCapabilities.join(', ')}.`
    : null
}

/** Short: a person or an agent waits for the refusal behind these. */
const END_RETRY_DELAYS_MS = [200, 600, 1200] as const

export type StoredEnd = { ok: true } | { ok: false; error: string }

/** What the caller reads when Projects never took the end of a launch. */
export function endNotStoredLine(executionId: string, error: string): string {
  return `Projects did not store the end of ${executionId}, so it still reads as open: ${error}`
}

/**
 * Writes the end of a launch, and tries again when Projects refuses or cannot
 * be reached.
 */
export async function storeLaunchEnd(
  write: () => Promise<
    { error?: { message?: string } | null } | null | undefined
  >,
  delaysMs: readonly number[] = END_RETRY_DELAYS_MS
): Promise<StoredEnd> {
  let failure = ''
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    if (attempt > 0)
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt - 1]))
    try {
      const result = await write()
      if (!result?.error) return { ok: true }
      failure = result.error.message || 'Projects returned an error'
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }
  }
  return { ok: false, error: redactSecrets(failure).slice(0, 300) }
}

/**
 * Ends the execution of a launch that was refused after it was created, so it
 * never stays open under its launcher. A reason the daemon recorded first stays.
 */
export async function markLaunchFailed(
  api: DelegationApi,
  executionId: string,
  /** Absent for an independent launch. */
  parentExecutionId: string | null | undefined,
  detail: string,
  retryDelaysMs?: readonly number[]
): Promise<StoredEnd> {
  return storeLaunchEnd(
    async () =>
      api.projects?.delivery?.delegation?.runtimeUpdate?.(
        api.organizationId,
        executionId,
        {
          ...(parentExecutionId
            ? { parentExecutionId, status: 'failed' as const }
            : {}),
          runtimeStatus: 'startup_failed',
          endReason: 'startup-failed',
          endDetail: redactSecrets(detail).slice(0, 300),
        }
      ),
    retryDelaysMs
  )
}

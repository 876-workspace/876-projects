export const DEFAULT_CONFIRM_TIMEOUT_MS = 30_000
export const CONFIRM_POLL_MS = 500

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
  | { status: 'failed'; reason: string }
  | { status: 'unconfirmed'; waitedMs: number }
  | { status: 'skipped' }

type SessionLike = {
  state?: string
  endReason?: { reason: string; detail: string | null } | null
  launchFailed?: boolean
  processStatus?: string | null
  runtime?: { pid?: number | null; machineId?: string | null } | null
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
 * start, or `timeoutMs` passes. `timeoutMs` 0 turns the check off.
 */
export async function confirmLaunch(options: {
  retrieve: RetrieveSession
  timeoutMs: number
  local: boolean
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
  const started = now()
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
      const pid = session.runtime?.pid ?? null
      if (
        session.launchFailed ||
        (status && FAILED_STATUSES.has(status)) ||
        session.state === 'ended'
      ) {
        return { status: 'failed', reason: failureReason(session) }
      }
      const hasStarted = status === 'running' || status === 'connected'
      if (hasStarted && pid && (!options.local || alive(pid))) {
        return {
          status: 'running',
          pid,
          machine: session.runtime?.machineId ?? null,
          confirmedAt: new Date(now()).toISOString(),
        }
      }
    }
    const elapsed = now() - started
    if (elapsed + pollMs > options.timeoutMs) {
      return { status: 'unconfirmed', waitedMs: elapsed }
    }
    await sleep(pollMs)
  }
}

/** Advisory only: observing a missed start never closes or restarts a worker. */
export const DEFAULT_STARTUP_NOTICE_MS = 120_000

export type WorkerStartupNotice = {
  phase: 'queued' | 'starting'
  since: number
  elapsedMs: number
  reasonCode: string
  detail: string
  queuePosition?: number
}

export function workerStartupNotice(input: {
  phase: WorkerStartupNotice['phase']
  since: number | null
  now: number
  deadlineMs?: number
  reasonCode?: string | null
  detail?: string | null
  queuePosition?: number | null
  observerRefused?: boolean
}): WorkerStartupNotice | null {
  const deadline = input.deadlineMs ?? DEFAULT_STARTUP_NOTICE_MS
  const since = input.since
  if (
    !Number.isFinite(deadline) ||
    deadline <= 0 ||
    since === null ||
    !Number.isFinite(since)
  )
    return null
  const elapsedMs = input.now - since
  if (!Number.isFinite(elapsedMs) || elapsedMs < deadline) return null
  if (input.phase === 'queued') {
    return {
      phase: input.phase,
      since,
      elapsedMs,
      reasonCode: input.reasonCode || 'admission-not-confirmed',
      detail:
        input.detail?.trim() ||
        'Waiting for admission; no queue reason has been reported.',
      ...(input.queuePosition && input.queuePosition > 0
        ? { queuePosition: input.queuePosition }
        : {}),
    }
  }
  return {
    phase: input.phase,
    since,
    elapsedMs,
    reasonCode: input.observerRefused
      ? 'observer-refused'
      : 'observer-not-seen',
    detail: input.observerRefused
      ? 'The worker process started, but its 876 observer was refused. No work has been confirmed.'
      : 'The process started, but no observer connection or worker output has been confirmed.',
  }
}

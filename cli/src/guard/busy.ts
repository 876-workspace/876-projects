export const MIN_RETRY_AFTER_SEC = 60

export type HostBusyHolder = {
  command: string
  pid: number | null
  rssMb: number
  elapsedMs: number
  who?: string | null
  p90DurationMs?: number | null
}

export type HostBusyBlockInput = {
  machine: string
  jobClass: string
  key: string
  waitedMs: number
  retryAfterSec?: number | null
  holder?: HostBusyHolder | null
  reason?: string | null
}

/** Format an elapsed duration concisely (e.g. `45s`, `3m`, `1h 5m`). */
export function formatElapsedAge(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remMinutes = minutes % 60
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`
}

/**
 * Compute `retry-after` seconds as the holder key's p90 duration minus its
 * elapsed time, rounded up, with a 60 s floor.
 */
export function computeRetryAfterSec(input: {
  p90DurationMs?: number | null
  elapsedMs?: number | null
  minSec?: number
}): number {
  const minSec = Math.max(1, Math.ceil(input.minSec ?? MIN_RETRY_AFTER_SEC))
  if (
    input.p90DurationMs === null ||
    input.p90DurationMs === undefined ||
    !Number.isFinite(input.p90DurationMs) ||
    input.p90DurationMs <= 0
  ) {
    return minSec
  }
  const elapsedMs = Math.max(
    0,
    Number.isFinite(input.elapsedMs ?? 0) ? (input.elapsedMs ?? 0) : 0
  )
  const remainingSec = Math.ceil((input.p90DurationMs - elapsedMs) / 1000)
  return Math.max(minSec, remainingSec)
}

function sanitizeHeaderField(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/\s+/g, '-')
  return cleaned || fallback
}

function formatHolderLine(
  holder: HostBusyHolder | null | undefined,
  reason: string | null | undefined
): string {
  if (!holder) {
    return `holder: none (${reason?.trim() || 'host capacity limit'})`
  }
  const command = holder.command.trim() || 'unknown'
  const pidPart = holder.pid !== null && holder.pid > 0 ? `pid ${holder.pid}` : 'pid unknown'
  const gb = (Math.max(0, holder.rssMb) / 1024).toFixed(1)
  const age = formatElapsedAge(holder.elapsedMs)
  const who = holder.who?.trim() || 'unattributed'
  return `holder: ${command} (${pidPart}, ${gb} GB, running ${age}, ${who})`
}

/** Format the fixed 5-line stderr block printed when heavy admission times out. */
export function formatHostBusyBlock(input: HostBusyBlockInput): string {
  const machine = sanitizeHeaderField(input.machine, 'localhost')
  const jobClass = sanitizeHeaderField(input.jobClass, 'check')
  const key = sanitizeHeaderField(input.key, 'heavy')
  const waitedSec = Math.max(0, Math.round(input.waitedMs / 1000))
  const retryAfterSec =
    input.retryAfterSec !== null &&
    input.retryAfterSec !== undefined &&
    Number.isFinite(input.retryAfterSec)
      ? Math.max(MIN_RETRY_AFTER_SEC, Math.ceil(input.retryAfterSec))
      : computeRetryAfterSec({
          p90DurationMs: input.holder?.p90DurationMs,
          elapsedMs: input.holder?.elapsedMs,
        })
  return [
    `876-host-busy: machine=${machine} class=${jobClass} key=${key} waited=${waitedSec}s retry-after=${retryAfterSec}s`,
    formatHolderLine(input.holder, input.reason),
    'This command did NOT run. Do not retry it right away and do not start another heavy command.',
    'Do other work that does not compile, test or build, then run the same command again after retry-after.',
    'If you have nothing else to do, stop and report this check as: could-not-run-here: host busy.',
  ].join('\n')
}

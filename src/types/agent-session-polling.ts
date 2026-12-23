export type LiveFreshness =
  'fresh' | 'refreshing' | 'stale' | 'offline' | 'error'
export type RefreshReason =
  | 'mount'
  | 'poll'
  | 'visibility'
  | 'focus'
  | 'pageshow'
  | 'online'
  | 'gap'
  | 'watchdog'
  | 'manual'

export type LiveSnapshotRequest = {
  signal: AbortSignal
  etag: string | null
  hard: boolean
}

export type LiveSnapshotResult<T> =
  | { kind: 'ok'; data: T; etag: string | null; serverNow: number }
  | { kind: 'not-modified'; etag: string | null; serverNow: number }
  | { kind: 'auth'; status: number }
  | { kind: 'error'; status?: number; cause?: 'invalid-response' | 'server' }

export type LiveRefreshDiagnostics = {
  requestId: number
  reason: RefreshReason | null
  lastAttemptAt: number | null
  lastSuccessAt: number | null
  inFlightSince: number | null
  freshness: LiveFreshness
  authRequired: boolean
  failure:
    'auth' | 'timeout' | 'transport' | 'invalid-response' | 'server' | null
  status: number | null
  /** Consecutive failed requests; a refusal (403) is not one. */
  failures: number
}

export type LiveRefreshUpdate<T> = LiveRefreshDiagnostics & {
  data?: T
  serverNow?: number
}

export type LiveRefreshEvent = {
  event: 'attempt' | 'success' | 'failure' | 'timeout' | 'gap' | 'watchdog'
  requestId: number
  reason: RefreshReason | null
  durationMs?: number
  status?: number
}

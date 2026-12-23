import type {
  LiveFreshness,
  LiveRefreshDiagnostics,
  LiveRefreshEvent,
  LiveRefreshUpdate,
  LiveSnapshotRequest,
  LiveSnapshotResult,
  RefreshReason,
} from '@/types/agent-session-polling'

export const LIVE_REQUEST_TIMEOUT_MS = 10_000
const COALESCE_MS = 75
const GAP_MS = 4_000

type Slot = {
  id: number
  controller: AbortController
  startedAt: number
  timeout: ReturnType<typeof setTimeout>
}

export class LiveRefreshController<T> {
  private slot: Slot | null = null
  private etag: string | null = null
  private poll: ReturnType<typeof setTimeout> | undefined
  private coalesce: ReturnType<typeof setTimeout> | undefined
  private pending: RefreshReason | null = null
  private disposed = false
  private paused = false
  private lastTick = Date.now()
  private lastSuccessMs: number | null = null
  private state: LiveRefreshDiagnostics

  constructor(
    private deps: {
      fetchSnapshot(args: LiveSnapshotRequest): Promise<LiveSnapshotResult<T>>
      apply(update: LiveRefreshUpdate<T>): void
      intervalMs(): number
      /** Delays after consecutive failures; the normal interval applies after the last. */
      retryDelaysMs?: readonly number[]
      visible(): boolean
      online(): boolean
      observe?(event: LiveRefreshEvent): void
      initialFreshness: LiveFreshness
      initialServerNow: number | null
    }
  ) {
    this.state = {
      requestId: 0,
      reason: null,
      lastAttemptAt: null,
      inFlightSince: null,
      lastSuccessAt: deps.initialServerNow,
      freshness: deps.initialFreshness,
      authRequired: false,
      failure: deps.initialFreshness === 'error' ? 'server' : null,
      status: null,
      failures: 0,
    }
    if (deps.initialServerNow !== null) this.lastSuccessMs = Date.now()
  }

  private publish(patch: Partial<LiveRefreshUpdate<T>>) {
    const { data, serverNow, ...diagnostics } = patch
    this.state = { ...this.state, ...diagnostics }
    this.deps.apply({
      ...this.state,
      ...(data !== undefined ? { data } : {}),
      ...(serverNow !== undefined ? { serverNow } : {}),
    })
  }

  retire() {
    const old = this.slot
    this.slot = null
    if (!old) return
    clearTimeout(old.timeout)
    old.controller.abort()
  }

  request(reason: RefreshReason) {
    if (this.disposed) return
    // Focus can precede visibilitychange. Remember that refresh until usable.
    if (reason !== 'poll') this.paused = false
    if (
      reason !== 'poll' &&
      this.pending === 'poll' &&
      this.coalesce !== undefined
    ) {
      clearTimeout(this.coalesce)
      this.coalesce = undefined
    }
    if (this.pending === null || this.pending === 'poll') this.pending = reason
    if (this.coalesce !== undefined) return
    this.coalesce = setTimeout(
      () => {
        this.coalesce = undefined
        const next = this.pending
        this.pending = null
        if (next !== null) void this.run(next)
      },
      reason === 'poll' ? 0 : COALESCE_MS
    )
  }

  private async run(reason: RefreshReason) {
    if (this.disposed || this.paused || !this.deps.visible()) {
      if (!this.disposed && !this.paused && reason !== 'poll')
        this.pending = reason
      return
    }
    const hard = reason !== 'poll' || this.state.freshness !== 'fresh'
    if (this.slot && reason === 'poll') return
    this.retire()
    clearTimeout(this.poll)
    this.poll = undefined
    const id = this.state.requestId + 1
    const controller = new AbortController()
    const slot: Slot = {
      id,
      controller,
      startedAt: Date.now(),
      timeout: setTimeout(
        () => this.expire(id, 'timeout'),
        LIVE_REQUEST_TIMEOUT_MS
      ),
    }
    this.slot = slot
    this.publish({
      requestId: id,
      reason,
      lastAttemptAt: slot.startedAt,
      inFlightSince: slot.startedAt,
      freshness: 'refreshing',
    })
    if (reason !== 'poll')
      this.deps.observe?.({ event: 'attempt', requestId: id, reason })
    const current = () => !this.disposed && this.slot?.id === id
    try {
      const result = await this.deps.fetchSnapshot({
        signal: controller.signal,
        etag: hard ? null : this.etag,
        hard,
      })
      if (!current()) return
      if (result.kind === 'ok' || result.kind === 'not-modified') {
        // An unconditional request cannot validate a body we do not own.
        if (result.kind === 'not-modified' && (hard || this.etag === null)) {
          this.publish({
            freshness: 'error',
            failure: 'invalid-response',
            status: 304,
            failures: this.state.failures + 1,
          })
          return
        }
        this.etag = result.etag
        this.lastSuccessMs = Date.now()
        this.publish({
          data: result.kind === 'ok' ? result.data : undefined,
          serverNow: result.serverNow,
          lastSuccessAt: result.serverNow,
          freshness: 'fresh',
          authRequired: false,
          failure: null,
          status: result.kind === 'ok' ? 200 : 304,
          failures: 0,
        })
        if (reason !== 'poll')
          this.deps.observe?.({
            event: 'success',
            requestId: id,
            reason,
            durationMs: Date.now() - slot.startedAt,
          })
      } else {
        this.publish({
          freshness: this.deps.online() ? 'error' : 'offline',
          authRequired: result.kind === 'auth',
          failure: result.kind === 'auth' ? 'auth' : (result.cause ?? 'server'),
          status: result.status ?? null,
          // A refusal is an answer, so it waits out the normal interval.
          failures:
            result.kind === 'auth' && result.status === 403
              ? 0
              : this.state.failures + 1,
        })
        this.deps.observe?.({
          event: 'failure',
          requestId: id,
          reason,
          status: result.status,
          durationMs: Date.now() - slot.startedAt,
        })
      }
    } catch {
      if (!current()) return
      this.publish({
        freshness: this.deps.online() ? 'error' : 'offline',
        failure: 'transport',
        status: null,
        failures: this.state.failures + 1,
      })
      this.deps.observe?.({
        event: 'failure',
        requestId: id,
        reason,
        durationMs: Date.now() - slot.startedAt,
      })
    } finally {
      // Retired work has no authority over data OR the newer poll schedule.
      if (current()) {
        clearTimeout(slot.timeout)
        this.slot = null
        this.publish({ inFlightSince: null })
        this.schedule()
      }
    }
  }

  private expire(id: number, event: 'timeout' | 'watchdog') {
    if (this.disposed || this.slot?.id !== id) return
    const durationMs = Date.now() - this.slot.startedAt
    this.retire()
    this.publish({
      inFlightSince: null,
      freshness: this.deps.online() ? 'stale' : 'offline',
      failure: 'timeout',
      status: null,
      failures: this.state.failures + 1,
    })
    this.deps.observe?.({
      event,
      requestId: id,
      reason: this.state.reason,
      durationMs,
    })
    this.schedule()
  }

  private schedule() {
    clearTimeout(this.poll)
    this.poll = undefined
    if (this.disposed || this.paused || !this.deps.visible()) return
    const base =
      this.deps.retryDelaysMs?.[this.state.failures - 1] ??
      this.deps.intervalMs()
    this.poll = setTimeout(
      () => {
        this.poll = undefined
        this.request('poll')
      },
      base + Math.random() * base * 0.1
    )
  }

  tick() {
    const time = Date.now()
    const gap = time - this.lastTick
    this.lastTick = time
    if (this.disposed || !this.deps.visible()) return
    if (gap > GAP_MS) {
      this.deps.observe?.({
        event: 'gap',
        requestId: this.state.requestId,
        reason: 'gap',
        durationMs: gap,
      })
      this.request('gap')
    } else if (this.paused) {
      this.request('visibility')
    } else if (
      this.slot &&
      time - this.slot.startedAt > LIVE_REQUEST_TIMEOUT_MS + 2000
    ) {
      this.expire(this.slot.id, 'watchdog')
      this.request('watchdog')
    } else if (this.pending !== null && this.coalesce === undefined) {
      this.request(this.pending)
    } else if (
      !this.slot &&
      this.poll === undefined &&
      this.coalesce === undefined &&
      time - (this.lastSuccessMs ?? 0) >
        Math.max(3 * this.deps.intervalMs(), 30_000)
    ) {
      this.request('watchdog')
    }
  }

  onHidden() {
    if (this.disposed) return
    this.paused = true
    this.retire()
    clearTimeout(this.poll)
    clearTimeout(this.coalesce)
    this.poll = this.coalesce = undefined
    this.pending = null
    this.publish({ freshness: 'stale', inFlightSince: null })
  }

  adoptSeed(serverNow: number) {
    if (this.disposed || serverNow <= (this.state.lastSuccessAt ?? 0))
      return false
    this.retire()
    this.etag = null
    this.lastSuccessMs = Date.now()
    this.publish({
      lastSuccessAt: serverNow,
      serverNow,
      freshness: 'fresh',
      authRequired: false,
      inFlightSince: null,
      failure: null,
      status: null,
      failures: 0,
    })
    this.request('manual')
    return true
  }

  dispose() {
    this.disposed = true
    this.retire()
    clearTimeout(this.poll)
    clearTimeout(this.coalesce)
    this.pending = null
  }
}

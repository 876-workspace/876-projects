import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  LiveSnapshotResult,
  LiveRefreshUpdate,
  LiveSnapshotRequest,
} from '@/types/agent-session-polling'
import { LiveRefreshController } from './live-refresh-controller.js'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const success = (
  data = ['live'],
  serverNow = 1000
): LiveSnapshotResult<string[]> => ({
  kind: 'ok',
  data,
  serverNow,
  etag: '"current"',
})
function setup(options: { retryDelaysMs?: readonly number[] } = {}) {
  const fetchSnapshot = vi
    .fn<
      (request: LiveSnapshotRequest) => Promise<LiveSnapshotResult<string[]>>
    >()
    .mockResolvedValue(success())
  const apply = vi.fn<(update: LiveRefreshUpdate<string[]>) => void>()
  const visible = vi.fn().mockReturnValue(true)
  const online = vi.fn().mockReturnValue(true)
  const intervalMs = vi.fn().mockReturnValue(5000)
  const c = new LiveRefreshController({
    fetchSnapshot,
    apply,
    visible,
    online,
    intervalMs,
    initialFreshness: 'fresh',
    initialServerNow: 1000,
    ...options,
  })
  return {
    c,
    fetchSnapshot,
    apply,
    visible,
    online,
    intervalMs,
    state: () => apply.mock.lastCall![0],
  }
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  vi.spyOn(Math, 'random').mockReturnValue(0)
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('releases a never-settling request on hide and starts a new hard request', async () => {
  const s = setup()
  s.fetchSnapshot.mockReturnValueOnce(new Promise(() => {}))
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  const signal = s.fetchSnapshot.mock.calls[0]![0].signal
  s.visible.mockReturnValue(false)
  s.c.onHidden()
  expect(signal.aborted).toBe(true)
  expect(s.state().inFlightSince).toBeNull()
  s.visible.mockReturnValue(true)
  s.c.request('visibility')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(2)
  expect(s.state().freshness).toBe('fresh')
})
it('timeout recovers without any events or promise settlement', async () => {
  const s = setup()
  s.fetchSnapshot.mockReturnValueOnce(new Promise(() => {}))
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(10_075)
  expect(s.state()).toMatchObject({ freshness: 'stale', inFlightSince: null })
  expect(s.fetchSnapshot.mock.calls[0]![0].signal.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(5001)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(2)
  expect(s.fetchSnapshot.mock.calls[1]![0]).toMatchObject({
    hard: true,
    etag: null,
  })
  expect(s.state().freshness).toBe('fresh')
})
it('retired responses cannot change data, clock, ETag or the poll schedule', async () => {
  const s = setup()
  const old = deferred<LiveSnapshotResult<string[]>>()
  s.fetchSnapshot.mockReturnValueOnce(old.promise)
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  s.c.request('focus')
  await vi.advanceTimersByTimeAsync(75)
  const calls = s.apply.mock.calls.length
  old.resolve({ kind: 'ok', data: [], serverNow: 1, etag: '"old"' })
  await Promise.resolve()
  expect(s.apply).toHaveBeenCalledTimes(calls)
  await vi.advanceTimersByTimeAsync(5001)
  expect(s.fetchSnapshot.mock.calls[2]![0]).toMatchObject({
    hard: false,
    etag: '"current"',
  })
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(3)
})
it('coalesces event storms and cancels coalesced work on hide/dispose', async () => {
  const s = setup()
  s.c.request('pageshow')
  s.c.request('visibility')
  s.c.request('focus')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(1)
  s.c.request('focus')
  s.c.onHidden()
  await vi.advanceTimersByTimeAsync(100)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(1)
  s.c.request('visibility')
  s.c.dispose()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(1)
})
it('keeps focus refresh owed until the document actually becomes visible', async () => {
  const s = setup()
  s.visible.mockReturnValue(false)
  s.c.request('focus')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot).not.toHaveBeenCalled()
  s.visible.mockReturnValue(true)
  s.c.tick()
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(1)
})
it('detects a suspended timer gap even without browser lifecycle events', async () => {
  const s = setup()
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  vi.setSystemTime(Date.now() + 60_000)
  s.c.tick()
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(2)
  expect(s.state().reason).toBe('gap')
})
it('recovers a hidden controller from a timer gap even if the visible event is lost', async () => {
  const s = setup()
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  s.c.onHidden()
  s.visible.mockReturnValue(false)
  vi.setSystemTime(Date.now() + 60_000)
  s.visible.mockReturnValue(true)
  s.c.tick()
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(2)
  expect(s.state().reason).toBe('gap')
})
it('watchdog retires overdue work when the timeout callback has not run', async () => {
  const s = setup()
  s.fetchSnapshot.mockReturnValue(new Promise(() => {}))
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  // Repeated ticks keep the gap small while the timeout callback is withheld.
  vi.clearAllTimers()
  for (let i = 0; i < 13; i++) {
    vi.setSystemTime(Date.now() + 1000)
    s.c.tick()
  }
  expect(s.state().freshness).toBe('stale')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(2)
})
it('uses conditional fresh polls, recalibrates 304, and forces an unconditional resume', async () => {
  const s = setup()
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  s.fetchSnapshot.mockResolvedValueOnce({
    kind: 'not-modified',
    etag: '"current"',
    serverNow: 1010,
  })
  await vi.advanceTimersByTimeAsync(5001)
  expect(s.fetchSnapshot.mock.calls[1]![0]).toMatchObject({
    etag: '"current"',
    hard: false,
  })
  expect(s.state()).toMatchObject({ freshness: 'fresh', lastSuccessAt: 1010 })
  expect(
    s.apply.mock.calls.some(
      ([update]) => update.data !== undefined && update.data.length === 0
    )
  ).toBe(false)
  s.c.request('pageshow')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.fetchSnapshot.mock.calls[2]![0]).toMatchObject({
    etag: null,
    hard: true,
  })
})
it('never lets ordinary polls supersede active work and reads cadence at scheduling time', async () => {
  const s = setup()
  const pending = deferred<LiveSnapshotResult<string[]>>()
  s.fetchSnapshot.mockReturnValueOnce(pending.promise)
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  s.c.request('poll')
  await vi.advanceTimersByTimeAsync(1)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(1)
  s.intervalMs.mockReturnValue(30_000)
  pending.resolve(success([]))
  await vi.advanceTimersByTimeAsync(1)
  await vi.advanceTimersByTimeAsync(29_000)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1001)
  expect(s.fetchSnapshot).toHaveBeenCalledTimes(2)
})
it('classifies auth/offline failures without replacing data', async () => {
  const s = setup()
  s.fetchSnapshot.mockResolvedValueOnce({ kind: 'auth', status: 401 })
  s.c.request('mount')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.state()).toMatchObject({ freshness: 'error', authRequired: true })
  expect(
    s.apply.mock.calls.every(([update]) => update.data === undefined)
  ).toBe(true)
  s.online.mockReturnValue(false)
  s.fetchSnapshot.mockRejectedValueOnce(new TypeError('offline'))
  s.c.request('visibility')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.state().freshness).toBe('offline')
  s.online.mockReturnValue(true)
  s.c.request('online')
  await vi.advanceTimersByTimeAsync(75)
  expect(s.state()).toMatchObject({ freshness: 'fresh', authRequired: false })
})

describe('retry delays', () => {
  const RETRY = { retryDelaysMs: [2_000, 5_000, 10_000, 20_000] }
  const MINUTE = 60_000

  /** Seconds between each request and the one before it. */
  async function gaps(
    s: ReturnType<typeof setup>,
    count: number
  ): Promise<number[]> {
    const at: number[] = []
    const answer = s.fetchSnapshot.getMockImplementation()!
    s.fetchSnapshot.mockImplementation((request) => {
      at.push(Date.now())
      return answer(request)
    })
    s.intervalMs.mockReturnValue(MINUTE)
    s.c.request('mount')
    await vi.advanceTimersByTimeAsync(75 + count * MINUTE + 1_000)
    s.c.dispose()
    return at
      .slice(1, count + 1)
      .map((time, index) => Math.round((time - at[index]!) / 1000))
  }

  it('retries a failure after 2, 5, 10 and 20 s, then every minute', async () => {
    const s = setup(RETRY)
    s.fetchSnapshot.mockResolvedValue({ kind: 'error', status: 503 })
    expect(await gaps(s, 6)).toEqual([2, 5, 10, 20, 60, 60])
  })

  it.each([
    ['a thrown request', () => Promise.reject(new TypeError('network'))],
    [
      'an ended session',
      () => Promise.resolve({ kind: 'auth' as const, status: 401 }),
    ],
    [
      'an unusable 304',
      () =>
        Promise.resolve({
          kind: 'not-modified' as const,
          etag: null,
          serverNow: 1000,
        }),
    ],
  ])('counts %s as a failure', async (_name, answer) => {
    const s = setup(RETRY)
    s.fetchSnapshot.mockImplementation(answer)
    expect(await gaps(s, 2)).toEqual([2, 5])
  })

  it('counts a timeout as a failure', async () => {
    const s = setup(RETRY)
    s.intervalMs.mockReturnValue(MINUTE)
    s.fetchSnapshot.mockReturnValueOnce(new Promise(() => {}))
    s.c.request('mount')
    await vi.advanceTimersByTimeAsync(10_075)
    expect(s.state().failures).toBe(1)
    await vi.advanceTimersByTimeAsync(2_001)
    expect(s.fetchSnapshot).toHaveBeenCalledTimes(2)
  })

  it('starts over after a success', async () => {
    const s = setup(RETRY)
    s.fetchSnapshot
      .mockResolvedValueOnce({ kind: 'error' })
      .mockResolvedValueOnce({ kind: 'error' })
      .mockResolvedValueOnce(success())
      .mockResolvedValue({ kind: 'error' })
    s.intervalMs.mockReturnValue(MINUTE)
    s.c.request('mount')
    await vi.advanceTimersByTimeAsync(75 + 2_000 + 5_000 + 2)
    expect(s.state()).toMatchObject({ failures: 0, freshness: 'fresh' })
    await vi.advanceTimersByTimeAsync(MINUTE + 1)
    expect(s.state().failures).toBe(1)
    await vi.advanceTimersByTimeAsync(2_001)
    expect(s.state().failures).toBe(2)
  })

  it('starts over when the page brings newer data', async () => {
    const s = setup(RETRY)
    s.fetchSnapshot.mockResolvedValueOnce({ kind: 'error' })
    s.c.request('mount')
    await vi.advanceTimersByTimeAsync(75)
    expect(s.state().failures).toBe(1)
    s.c.adoptSeed(2000)
    expect(s.state().failures).toBe(0)
  })

  it('waits the normal interval after a refusal', async () => {
    const s = setup(RETRY)
    s.fetchSnapshot.mockResolvedValue({ kind: 'auth', status: 403 })
    expect(await gaps(s, 2)).toEqual([60, 60])
  })

  it('keeps the normal interval without the option', async () => {
    const s = setup()
    s.fetchSnapshot.mockResolvedValue({ kind: 'error' })
    expect(await gaps(s, 2)).toEqual([60, 60])
  })
})

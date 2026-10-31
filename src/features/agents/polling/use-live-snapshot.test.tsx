/** @vitest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIVE_IDLE_AFTER_MS, useLiveSnapshot } from './use-live-snapshot'

vi.mock('@sentry/nextjs', () => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  metrics: { count: vi.fn(), distribution: vi.fn() },
}))

const POLL_MS = 30_000
const pollInterval = () => POLL_MS

describe('useLiveSnapshot idle polling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('stops polling an untouched visible tab and resumes on input', async () => {
    const fetchSnapshot = vi.fn(async () => ({
      kind: 'not-modified' as const,
      etag: null,
      serverNow: 1,
    }))
    const { unmount } = renderHook(() =>
      useLiveSnapshot([], 1, 'ok', true, fetchSnapshot, pollInterval)
    )

    await act(() => vi.advanceTimersByTimeAsync(LIVE_IDLE_AFTER_MS + 1000))
    const whenIdle = fetchSnapshot.mock.calls.length
    expect(whenIdle).toBeGreaterThan(0)

    await act(() => vi.advanceTimersByTimeAsync(30 * 60_000))
    expect(fetchSnapshot).toHaveBeenCalledTimes(whenIdle)

    await act(async () => {
      window.dispatchEvent(new Event('pointerdown'))
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(fetchSnapshot.mock.calls.length).toBeGreaterThan(whenIdle)
    unmount()
  })
})

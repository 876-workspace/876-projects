import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useConnectionRecovery } from './use-connection-recovery'

let hidden = false
const probe = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  window.sessionStorage.clear()
  probe.mockReset().mockResolvedValue(new Response())
  vi.stubGlobal('fetch', probe)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const dropped = () => new TypeError('Load failed')
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

describe('useConnectionRecovery', () => {
  it('retries by itself without showing an error', async () => {
    const retry = vi.fn()
    const error = dropped()
    const { result } = renderHook(() => useConnectionRecovery(error, retry))
    expect(result.current).toBe('reconnecting')
    await advance(0)
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('waits in the background and retries when the viewer returns', async () => {
    hidden = true
    const retry = vi.fn()
    const error = dropped()
    renderHook(() => useConnectionRecovery(error, retry))
    await advance(30_000)
    expect(retry).not.toHaveBeenCalled()

    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pageshow'))
    await advance(0)
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('does not retry until the server can be reached', async () => {
    probe.mockRejectedValueOnce(dropped()).mockRejectedValueOnce(dropped())
    const retry = vi.fn()
    const error = dropped()
    renderHook(() => useConnectionRecovery(error, retry))
    await advance(3_000)
    expect(retry).not.toHaveBeenCalled()
    await advance(3_000)
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('stops after three retries, then starts again on return', async () => {
    const retry = vi.fn()
    const { result, rerender } = renderHook(
      ({ error }) => useConnectionRecovery(error, retry),
      { initialProps: { error: dropped() } }
    )
    await advance(0)
    rerender({ error: dropped() })
    await advance(1_000)
    rerender({ error: dropped() })
    await advance(3_000)
    expect(retry).toHaveBeenCalledTimes(3)
    rerender({ error: dropped() })
    await advance(20_000)
    expect(retry).toHaveBeenCalledTimes(3)
    expect(result.current).toBe('gave-up')

    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await advance(0)
    expect(retry).toHaveBeenCalledTimes(4)
  })

  it('leaves other errors to the page', async () => {
    const retry = vi.fn()
    const error = new Error('Nope')
    const { result } = renderHook(() => useConnectionRecovery(error, retry))
    await advance(10_000)
    expect(result.current).toBe('not-connection')
    expect(retry).not.toHaveBeenCalled()
  })
})

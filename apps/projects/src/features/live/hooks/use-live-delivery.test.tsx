import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { liveScope } from '../live-fixtures'
import { livePollInterval, useLiveDelivery } from './use-live-delivery'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Live delivery polling', () => {
  it('refreshes on focus and adopts a newer navigation snapshot', async () => {
    const scope = liveScope()
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 304 }))
    vi.stubGlobal('fetch', fetcher)
    const { result, rerender } = renderHook(
      ({ scopes, at }) => useLiveDelivery(scopes, at),
      { initialProps: { scopes: [scope], at: 1000 } }
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    const next = structuredClone(scope)
    next.currentWork[0]!.activeExecutions[0]!.rawModelIdentifier = 'gpt-6.1-sol'
    rerender({ scopes: [next], at: 1010 })
    expect(
      result.current.scopes[0]!.currentWork[0]!.activeExecutions[0]!
        .rawModelIdentifier
    ).toBe('gpt-6.1-sol')
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('uses adaptive intervals for server-derived lifecycle states', () => {
    const scope = liveScope()
    expect(livePollInterval([scope])).toBe(5000)
    scope.lifecycle!.state = 'waiting'
    expect(livePollInterval([scope])).toBe(15000)
    expect(livePollInterval([])).toBe(30000)
  })
  it('sends conditional polls, pauses hidden requests and retains good data through errors', async () => {
    const scope = liveScope()
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              object: 'list',
              data: [scope],
              has_more: false,
              total_count: null,
              url: '/delivery/active-scopes',
            },
          }),
          { headers: { etag: '"same"', 'x-server-time': '1005' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 304,
          headers: { etag: '"same"', 'x-server-time': '1010' },
        })
      )
      .mockRejectedValueOnce(new Error('offline'))
    vi.stubGlobal('fetch', fetcher)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    const { result } = renderHook(() => useLiveDelivery([scope], 1000))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(fetcher.mock.calls[1]![1].headers).toEqual({
      'if-none-match': '"same"',
    })
    expect(result.current.now).toBe(1010)
    hidden.mockReturnValue(true)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
    hidden.mockReturnValue(false)
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.failed).toBe(true)
    expect(result.current.scopes[0]!.scope.id).toBe(scope.scope.id)
  })
})

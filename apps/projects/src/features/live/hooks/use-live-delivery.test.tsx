import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { liveScope } from '../live-fixtures'
import { livePollInterval, useLiveDelivery } from './use-live-delivery'
import { StrictMode } from 'react'

function response(scopes = [liveScope()], at = 1000) {
  return new Response(
    JSON.stringify({
      data: {
        object: 'list',
        data: scopes,
        has_more: false,
        total_count: null,
        url: '/delivery/active-scopes',
        generatedAt: at,
      },
    }),
    { headers: { etag: '"same"', 'x-server-time': String(at) } }
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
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
      .mockImplementation(() => Promise.resolve(response()))
    vi.stubGlobal('fetch', fetcher)
    const { result, rerender } = renderHook(
      ({ scopes, at }) => useLiveDelivery(scopes, at),
      { initialProps: { scopes: [scope], at: 1000 } }
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(75)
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
      await vi.advanceTimersByTimeAsync(75)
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
      await vi.advanceTimersByTimeAsync(75)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5001)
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
      await vi.advanceTimersByTimeAsync(75)
    })
    expect(result.current.failed).toBe(true)
    expect(result.current.scopes[0]!.scope.id).toBe(scope.scope.id)
  })
})

it('does not allow a late body read to overwrite a newer snapshot or clock', async () => {
  let resolveBody!: (body: unknown) => void
  const oldBody = new Promise<unknown>((resolve) => {
    resolveBody = resolve
  })
  const oldResponse = response([])
  vi.spyOn(oldResponse, 'json').mockReturnValue(oldBody)
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(oldResponse)
    .mockImplementation(() => Promise.resolve(response([liveScope()], 1020)))
  vi.stubGlobal('fetch', fetcher)
  const { result } = renderHook(() => useLiveDelivery([], 1000))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(75)
  })
  await act(async () => {
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true })
    )
    await vi.advanceTimersByTimeAsync(75)
  })
  expect(result.current.scopes).toHaveLength(1)
  await act(async () => {
    resolveBody({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/delivery/active-scopes',
        generatedAt: 1000,
      },
    })
    await Promise.resolve()
  })
  expect(result.current.scopes).toHaveLength(1)
  expect(result.current.now).toBe(1020)
  expect(result.current.freshness).toBe('fresh')
})

it('handles failed SSR without a zero clock and recovers from auth/offline', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockImplementation(() => Promise.resolve(response([], 1010)))
  vi.stubGlobal('fetch', fetcher)
  const { result } = renderHook(() =>
    useLiveDelivery([], null, true, false, 'error')
  )
  expect(result.current.lastSuccessAt).toBeNull()
  expect(result.current.now).toBe(1000)
  expect(result.current.freshness).toBe('error')
  await act(async () => {
    await vi.advanceTimersByTimeAsync(75)
  })
  expect(result.current.authRequired).toBe(true)
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
    await vi.advanceTimersByTimeAsync(75)
  })
  expect(result.current.freshness).toBe('offline')
  online.mockReturnValue(true)
  await act(async () => {
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(75)
  })
  expect(result.current).toMatchObject({
    freshness: 'fresh',
    authRequired: false,
    now: 1010,
    scopes: [],
  })
})

it.each([-300, 300])(
  'uses projection time with client skew %ss and ignores older navigation seeds',
  async (skew) => {
    vi.setSystemTime((1000 + skew) * 1000)
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(response([liveScope()], 1020))
        )
    )
    const { result, rerender } = renderHook(
      ({ at }) => useLiveDelivery([liveScope()], at),
      { initialProps: { at: 1000 } }
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(75)
    })
    expect(result.current.now).toBe(1020)
    rerender({ at: 1010 })
    expect(result.current.now).toBe(1020)
    expect(result.current.lastSuccessAt).toBe(1020)
  }
)

it('coalesces StrictMode mount and lifecycle events, and removes every listener/timer on unmount', async () => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(response()))
  vi.stubGlobal('fetch', fetcher)
  const { unmount } = renderHook(() => useLiveDelivery([], 1000), {
    wrapper: StrictMode,
  })
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('pageshow'))
    await vi.advanceTimersByTimeAsync(75)
  })
  expect(fetcher).toHaveBeenCalledTimes(1)
  unmount()
  window.dispatchEvent(new Event('focus'))
  document.dispatchEvent(new Event('resume'))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})

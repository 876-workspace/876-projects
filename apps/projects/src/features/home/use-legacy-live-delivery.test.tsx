import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { liveWork } from '@/features/live/live-fixtures'
import { useLegacyLiveDelivery } from './use-legacy-live-delivery'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.spyOn(Math, 'random').mockReturnValue(0)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
const seed = () => ({
  object: 'list' as const,
  data: [liveWork()],
  has_more: false,
  total_count: 1,
  url: '/delivery/active',
})
const response = () =>
  new Response(JSON.stringify({ data: seed() }), {
    headers: { 'x-server-time': '1000' },
  })

it('uses the shared timeout even if legacy fetch never settles', async () => {
  const fetcher = vi
    .fn()
    .mockReturnValueOnce(new Promise(() => {}))
    .mockImplementation(() => Promise.resolve(response()))
  vi.stubGlobal('fetch', fetcher)
  const { result } = renderHook(() =>
    useLegacyLiveDelivery(seed(), 1000, 'ok', true)
  )
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_075)
  })
  expect(result.current.freshness).toBe('stale')
  expect(result.current.data.data).toHaveLength(1)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5001)
  })
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(result.current.freshness).toBe('fresh')
})
it('retires legacy requests on hide and ignores their late bodies after resume', async () => {
  let finish!: (body: unknown) => void
  const old = response()
  vi.spyOn(old, 'json').mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    })
  )
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(old)
    .mockImplementation(() => Promise.resolve(response()))
  vi.stubGlobal('fetch', fetcher)
  const { result } = renderHook(() =>
    useLegacyLiveDelivery(seed(), 1000, 'ok', true)
  )
  await act(async () => {
    await vi.advanceTimersByTimeAsync(75)
  })
  await act(async () => {
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pageshow'))
    await vi.advanceTimersByTimeAsync(75)
  })
  expect(fetcher.mock.calls[0]![1].signal.aborted).toBe(true)
  await act(async () => {
    finish({ data: { ...seed(), data: [] } })
    await Promise.resolve()
  })
  expect(result.current.data.data).toHaveLength(1)
  expect(result.current.freshness).toBe('fresh')
})

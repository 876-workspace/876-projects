import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { refresh, router } = vi.hoisted(() => {
  const refresh = vi.fn()
  return { refresh, router: { refresh } }
})
vi.mock('next/navigation', () => ({ useRouter: () => router }))

import { RecoveryWatcher } from './recovery-watcher.js'

beforeEach(() => {
  vi.useFakeTimers()
  refresh.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('RecoveryWatcher', () => {
  it('retries with increasing delays capped at one minute and stops on unmount', () => {
    const { unmount } = render(<RecoveryWatcher />)
    const delays = [5_000, 10_000, 20_000, 40_000, 60_000, 60_000]
    delays.forEach((delay, index) => {
      act(() => vi.advanceTimersByTime(delay - 1))
      expect(refresh).toHaveBeenCalledTimes(index)
      act(() => vi.advanceTimersByTime(1))
      expect(refresh).toHaveBeenCalledTimes(index + 1)
    })

    unmount()
    act(() => vi.advanceTimersByTime(120_000))
    expect(refresh).toHaveBeenCalledTimes(delays.length)
  })

  it('rechecks when the tab becomes visible and removes the listener on unmount', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    const { unmount } = render(<RecoveryWatcher />)

    visibility.mockReturnValue('hidden')
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(refresh).not.toHaveBeenCalled()
    visibility.mockReturnValue('visible')
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(refresh).toHaveBeenCalledTimes(1)

    unmount()
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

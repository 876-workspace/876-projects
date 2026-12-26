import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useHomeReload } from './use-home-reload.js'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

const MINUTE = 60_000

/** A return to the tab fires both events. */
function comeBack() {
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('focus'))
}

describe('useHomeReload', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does nothing on a return after 4 minutes', () => {
    renderHook(() => useHomeReload(1000))
    vi.advanceTimersByTime(4 * MINUTE)
    comeBack()
    expect(router.refresh).not.toHaveBeenCalled()
  })

  it('reloads once after 6 minutes, then waits when nothing new arrives', () => {
    renderHook(() => useHomeReload(null))
    vi.advanceTimersByTime(6 * MINUTE)
    comeBack()
    expect(router.refresh).toHaveBeenCalledOnce()

    vi.advanceTimersByTime(4 * MINUTE)
    comeBack()
    expect(router.refresh).toHaveBeenCalledOnce()

    vi.advanceTimersByTime(2 * MINUTE)
    comeBack()
    expect(router.refresh).toHaveBeenCalledTimes(2)
  })

  it('counts the age from the data the server sent last', () => {
    const { rerender } = renderHook((sentAt) => useHomeReload(sentAt), {
      initialProps: 1000,
    })
    vi.advanceTimersByTime(4 * MINUTE)
    rerender(1240)
    vi.advanceTimersByTime(4 * MINUTE)
    comeBack()
    expect(router.refresh).not.toHaveBeenCalled()
  })

  it('does not reload while the page stays open', () => {
    renderHook(() => useHomeReload(1000))
    vi.advanceTimersByTime(60 * MINUTE)
    expect(router.refresh).not.toHaveBeenCalled()
  })
})

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

import { BACK_ONLINE_MS, OfflineBanner } from './offline-banner'

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true })
  window.dispatchEvent(new Event(value ? 'online' : 'offline'))
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Object.defineProperty(navigator, 'onLine', {
    value: true,
    configurable: true,
  })
})

describe('OfflineBanner', () => {
  it('says so while offline and offers Refresh when back online', () => {
    // ARRANGE
    vi.useFakeTimers()
    render(<OfflineBanner />)
    expect(screen.queryByRole('status')).toBeNull()

    // ACT
    act(() => setOnline(false))

    // ASSERT
    expect(screen.getByRole('status')).toHaveTextContent(
      'You’re offline. Changes will not be saved.'
    )

    // ACT
    act(() => setOnline(true))
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))

    // ASSERT
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('status')).toBeNull()

    // AFTER
  })

  it('hides Back online after a few seconds', () => {
    vi.useFakeTimers()
    render(<OfflineBanner />)
    act(() => setOnline(false))
    act(() => setOnline(true))
    expect(screen.getByRole('status')).toHaveTextContent('Back online.')
    act(() => vi.advanceTimersByTime(BACK_ONLINE_MS))
    expect(screen.queryByRole('status')).toBeNull()
  })
})

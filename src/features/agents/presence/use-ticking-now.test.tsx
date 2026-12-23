import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useTickingNow } from './use-ticking-now'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('counts seconds while active and starts again from each server time', () => {
  const { result, rerender } = renderHook(
    ({ now, active }) => useTickingNow(now, active),
    { initialProps: { now: 100, active: true } }
  )
  expect(result.current).toBe(100)
  act(() => void vi.advanceTimersByTime(3000))
  expect(result.current).toBe(103)
  rerender({ now: 110, active: true })
  expect(result.current).toBe(110)
  act(() => void vi.advanceTimersByTime(2000))
  expect(result.current).toBe(112)
  rerender({ now: 112, active: false })
  act(() => void vi.advanceTimersByTime(5000))
  expect(result.current).toBe(112)
})

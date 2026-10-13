import { afterEach, expect, it, vi } from 'vitest'
import { reloadLiveSession } from './live-refresh-status'

afterEach(() => {
  sessionStorage.clear()
  vi.useRealTimers()
})
it('reloads expired auth at most once per five minutes', () => {
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const reload = vi.fn()
  reloadLiveSession(sessionStorage, reload)
  reloadLiveSession(sessionStorage, reload)
  expect(reload).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(300_001)
  reloadLiveSession(sessionStorage, reload)
  expect(reload).toHaveBeenCalledTimes(2)
})
it('does not reload when session storage cannot guard loops', () => {
  const reload = vi.fn()
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('disabled')
  })
  reloadLiveSession(sessionStorage, reload)
  expect(reload).not.toHaveBeenCalled()
  get.mockRestore()
})

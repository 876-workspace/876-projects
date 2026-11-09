import { afterEach, describe, expect, it, vi } from 'vitest'
import { startDelegationRefresh } from './credential-refresh.js'
import type { LaunchProjectsClient } from '../projects.js'

describe('startDelegationRefresh', () => {
  afterEach(() => vi.useRealTimers())
  it('refreshes before expiry and stops when the worker ends', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    const now = Date.now() / 1000
    const refresh = vi
      .fn()
      .mockResolvedValue({ data: { expiresAt: now + 360 }, error: null })
    const stop = startDelegationRefresh(
      { refreshDelegationToken: refresh } as unknown as LaunchProjectsClient,
      'token',
      'parent',
      120,
      now + 120,
      []
    )
    await vi.advanceTimersByTimeAsync(89_000)
    expect(refresh).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(refresh).toHaveBeenCalledWith('token', 'parent', 120)
    await stop()
    await vi.advanceTimersByTimeAsync(400_000)
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

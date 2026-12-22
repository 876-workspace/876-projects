import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Request } from 'express'
import { createAgentSessionActivity } from './agent-session.activity.js'
const req = (id?: string) =>
  ({
    header: () => id,
    params: { organizationId: 'org' },
  }) as unknown as Request
afterEach(() => vi.useRealTimers())
describe('agent session activity', () => {
  it('awaits touches and throttles for one minute', async () => {
    vi.useFakeTimers()
    const dependencies = {
      resolveTenant: vi.fn().mockResolvedValue({ id: 'tenant' }),
      touch: vi
        .fn()
        .mockImplementation(
          () => new Promise((resolve) => setTimeout(resolve, 100))
        ),
    }
    const middleware = createAgentSessionActivity(dependencies)
    const next = vi.fn()
    const pending = middleware(req('session'), undefined, next)
    expect(next).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    await pending
    expect(next).toHaveBeenCalledOnce()
    await middleware(req('session'), undefined, next)
    expect(dependencies.touch).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(60_000)
    const again = middleware(req('session'), undefined, next)
    await vi.advanceTimersByTimeAsync(100)
    await again
    expect(dependencies.touch).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
  it.each(['resolveTenant', 'touch'] as const)(
    'caps a hung %s at 300 ms',
    async (operation) => {
      vi.useFakeTimers()
      const dependencies = {
        resolveTenant: vi.fn().mockResolvedValue({ id: 'tenant' }),
        touch: vi.fn().mockResolvedValue(undefined),
      }
      dependencies[operation].mockImplementation(() => new Promise(() => {}))
      const next = vi.fn()
      const pending = createAgentSessionActivity(dependencies)(
        req('session'),
        undefined,
        next
      )
      await vi.advanceTimersByTimeAsync(299)
      expect(next).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await pending
      expect(next).toHaveBeenCalledOnce()
    }
  )
  it('bounds the throttle map and reclaims expired entries', async () => {
    vi.useFakeTimers()
    const dependencies = {
      resolveTenant: vi.fn().mockResolvedValue(null),
      touch: vi.fn().mockResolvedValue(undefined),
    }
    const middleware = createAgentSessionActivity(dependencies)
    const next = vi.fn()
    for (let i = 0; i < 10_001; i++)
      await middleware(req(`unknown-${i}`), undefined, next)
    expect(next).toHaveBeenCalledTimes(10_001)
    expect(dependencies.resolveTenant).toHaveBeenCalledTimes(10_000)
    await vi.advanceTimersByTimeAsync(60_000)
    await middleware(req('new'), undefined, next)
    expect(dependencies.resolveTenant).toHaveBeenCalledTimes(10_001)
  })
  it('ignores absent headers, unknown tenants and failures', async () => {
    const dependencies = {
      resolveTenant: vi.fn().mockResolvedValue(null),
      touch: vi.fn().mockRejectedValue(new Error('offline')),
    }
    const middleware = createAgentSessionActivity(dependencies)
    const next = vi.fn()
    await middleware(req(), undefined, next)
    await middleware(req('unknown'), undefined, next)
    expect(dependencies.touch).not.toHaveBeenCalled()
    dependencies.resolveTenant.mockResolvedValue({ id: 'tenant' })
    await middleware(req('foreign'), undefined, next)
    expect(next).toHaveBeenCalledTimes(3)
  })
  it('extracts organizationId from originalUrl and trims session header when params omit it', async () => {
    const dependencies = {
      resolveTenant: vi.fn().mockResolvedValue({ id: 'tenant' }),
      touch: vi.fn().mockResolvedValue(undefined),
    }
    const middleware = createAgentSessionActivity(dependencies)
    const next = vi.fn()
    await middleware(
      {
        header: () => '  session-trimmed  ',
        params: {},
        originalUrl: '/v1/organizations/org-from-url/issues/iss-1?view=full',
      } as unknown as Request,
      undefined,
      next
    )
    expect(dependencies.resolveTenant).toHaveBeenCalledWith('org-from-url')
    expect(dependencies.touch).toHaveBeenCalledWith('tenant', 'session-trimmed')
    expect(next).toHaveBeenCalledOnce()
  })
})

import { describe, expect, it, vi } from 'vitest'
import type { Request, Response } from 'express'
vi.mock('./agent-session.repository.js', () => ({ touch: vi.fn() }))
vi.mock('../tenants/index.js', () => ({ resolveTenant: vi.fn() }))
import { createAgentSessionActivity } from './agent-session.activity.js'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
describe('agent session activity', () => {
  it('throttles by organization and id for 15 seconds and never delays next', async () => {
    let time = 0
    const dependencies = {
      resolveTenant: vi.fn().mockResolvedValue({ id: 'tenant' }),
      touch: vi.fn().mockResolvedValue(undefined),
    }
    const middleware = createAgentSessionActivity(dependencies, () => time)
    const request = {
      header: () => 'session',
      params: { organizationId: 'org' },
    } as unknown as Request
    const next = vi.fn()
    middleware(request, {} as Response, next)
    middleware(request, {} as Response, next)
    expect(next).toHaveBeenCalledTimes(2)
    await flush()
    expect(dependencies.touch).toHaveBeenCalledTimes(1)
    time = 14_999
    middleware(request, {} as Response, next)
    await flush()
    expect(dependencies.touch).toHaveBeenCalledTimes(1)
    time = 15_000
    middleware(request, {} as Response, next)
    await flush()
    expect(dependencies.touch).toHaveBeenCalledTimes(2)
  })
  it('ignores absent headers, unknown tenants, foreign ids, and database failures', async () => {
    const dependencies = {
      resolveTenant: vi.fn().mockResolvedValue(null),
      touch: vi.fn().mockRejectedValue(new Error('offline')),
    }
    const middleware = createAgentSessionActivity(dependencies)
    const next = vi.fn()
    const req = (id?: string) =>
      ({
        header: () => id,
        params: { organizationId: 'org' },
      }) as unknown as Request
    middleware(req(), {} as Response, next)
    middleware(req('unknown'), {} as Response, next)
    await flush()
    expect(dependencies.touch).not.toHaveBeenCalled()
    dependencies.resolveTenant.mockResolvedValue({ id: 'tenant' })
    middleware(req('foreign'), {} as Response, next)
    await flush()
    expect(next).toHaveBeenCalledTimes(3)
  })
})

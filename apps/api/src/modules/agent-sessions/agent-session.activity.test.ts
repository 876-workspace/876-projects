import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Request, Response } from 'express'
import { createAgentSessionActivity } from './agent-session.activity.js'

const req = (id?: string) =>
  ({
    header: () => id,
    params: { organizationId: 'org' },
  }) as unknown as Request
const res = (statusCode = 200) =>
  Object.assign(new EventEmitter(), { statusCode }) as unknown as Response
const settle = () => new Promise((resolve) => setImmediate(resolve))

/** One call with this session header, answered with this status. */
async function call(
  middleware: ReturnType<typeof createAgentSessionActivity>,
  request: Request,
  status = 200
) {
  const response = res(status)
  middleware(request, response, () => {})
  response.emit('finish')
  await settle()
}

const recorder = () => ({
  resolveTenant: vi.fn().mockResolvedValue({ id: 'tenant' }),
  touch: vi.fn().mockResolvedValue(undefined),
})

afterEach(() => vi.useRealTimers())

describe('agent session activity', () => {
  it('records only a call that was answered below status 400', async () => {
    const dependencies = recorder()
    const middleware = createAgentSessionActivity(dependencies)
    const response = res(403)
    const next = vi.fn()

    middleware(req('session'), response, next)
    await settle()
    expect(next).toHaveBeenCalledOnce()
    expect(dependencies.touch).not.toHaveBeenCalled()
    response.emit('finish')
    await settle()
    expect(dependencies.touch).not.toHaveBeenCalled()

    // A refused call does not use up the 15 seconds of the next one.
    await call(middleware, req('session'))
    expect(dependencies.touch).toHaveBeenCalledWith('tenant', 'session')
  })

  it('throttles for 15 seconds and bounds the throttle map', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const dependencies = recorder()
    const middleware = createAgentSessionActivity(dependencies)
    await call(middleware, req('session'))
    await call(middleware, req('session'))
    expect(dependencies.touch).toHaveBeenCalledOnce()
    vi.setSystemTime(Date.now() + 15_000)
    await call(middleware, req('session'))
    expect(dependencies.touch).toHaveBeenCalledTimes(2)

    vi.setSystemTime(Date.now() + 15_000)
    dependencies.resolveTenant.mockClear()
    for (let i = 0; i < 10_001; i++) await call(middleware, req(`unknown-${i}`))
    expect(dependencies.resolveTenant).toHaveBeenCalledTimes(10_000)
  })

  it('ignores absent headers, unknown tenants and failures', async () => {
    const dependencies = recorder()
    dependencies.resolveTenant.mockResolvedValue(null)
    dependencies.touch.mockRejectedValue(new Error('offline'))
    const middleware = createAgentSessionActivity(dependencies)
    await call(middleware, req())
    await call(middleware, req('unknown'))
    expect(dependencies.touch).not.toHaveBeenCalled()
    dependencies.resolveTenant.mockResolvedValue({ id: 'tenant' })
    await call(middleware, req('foreign'))
    expect(dependencies.touch).toHaveBeenCalledOnce()
  })

  it('extracts organizationId from originalUrl and trims the session header', async () => {
    const dependencies = recorder()
    const middleware = createAgentSessionActivity(dependencies)
    await call(middleware, {
      header: () => '  session-trimmed  ',
      params: {},
      originalUrl: '/v1/organizations/org-from-url/issues/iss-1?view=full',
    } as unknown as Request)
    expect(dependencies.resolveTenant).toHaveBeenCalledWith('org-from-url')
    expect(dependencies.touch).toHaveBeenCalledWith('tenant', 'session-trimmed')
  })
})

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  store: undefined as { route: string } | undefined,
  after: vi.fn(),
}))

vi.mock('next/dist/server/app-render/work-async-storage.external', () => ({
  workAsyncStorage: { getStore: () => mocks.store },
}))
vi.mock('next/server', () => ({ after: mocks.after }))

const { timed } = await import('./server-timing.js')

/** Runs what `after()` was given, as Next does once the response is sent. */
function finishResponse() {
  for (const [task] of mocks.after.mock.calls) (task as () => void)()
}

type Line = { type: string; route: string; steps: Record<string, number> }

function lines(info: { mock: { calls: unknown[][] } }): Line[] {
  return info.mock.calls.map((call) => JSON.parse(call[0] as string))
}

beforeEach(() => {
  mocks.after.mockReset()
  mocks.store = { route: '/issues/[issueRef]' }
  vi.useFakeTimers({ toFake: ['performance'] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const takes = (ms: number) => async () => {
  vi.advanceTimersByTime(ms)
  return ms
}

describe('timed', () => {
  it('returns the value and passes errors through', async () => {
    const failure = new Error('down')

    await expect(timed('session', async () => 'value')).resolves.toBe('value')
    await expect(
      timed('account', async () => {
        throw failure
      })
    ).rejects.toBe(failure)
  })

  it('logs one line per request with every step and no id', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    await timed('session', takes(12))
    await timed('subscription', takes(30))
    await timed('subscription', takes(11))
    await timed('account', async () => 'user_01a2a923b0d373ac').catch(() => {})
    finishResponse()

    expect(mocks.after).toHaveBeenCalledTimes(1)
    expect(lines(info)).toEqual([
      {
        type: 'server-steps',
        route: '/issues/[issueRef]',
        steps: { session: 12, subscription: 41, account: 0 },
      },
    ])
    expect(info.mock.calls[0][0]).not.toContain('user_01a2a923b0d373ac')
  })

  it('keeps each request to its own line', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    await timed('session', takes(1))
    mocks.store = { route: '/' }
    await timed('session', takes(2))
    finishResponse()

    expect(lines(info).map((line) => [line.route, line.steps])).toEqual([
      ['/issues/[issueRef]', { session: 1 }],
      ['/', { session: 2 }],
    ])
  })

  it('logs one production request in ten', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValueOnce(0.05)

    await timed('session', takes(5))
    mocks.store = { route: '/' }
    await timed('session', takes(5))
    finishResponse()

    expect(lines(info).map((line) => line.route)).toEqual(['/'])
  })

  it('always logs a request with a step of a second or more', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(Math, 'random').mockReturnValue(0.99)

    await timed('memberships', takes(1_000))
    finishResponse()

    expect(info).toHaveBeenCalledTimes(1)
  })

  it('only runs the step outside a request', async () => {
    mocks.store = undefined

    await expect(timed('session', takes(3))).resolves.toBe(3)
    expect(mocks.after).not.toHaveBeenCalled()
  })

  it('only runs the step when the line cannot be scheduled', async () => {
    mocks.after.mockImplementation(() => {
      throw new Error('outside a request scope')
    })

    await expect(timed('session', takes(3))).resolves.toBe(3)
  })
})

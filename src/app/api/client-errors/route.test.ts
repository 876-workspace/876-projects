import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ signedIn: true }))

vi.mock('@/lib/auth/session', () => ({
  getAuthSession: async () =>
    mocks.signedIn ? { user: { id: 'user_1' } } : { user: null },
  isSignedSession: (session: { user: unknown }) => session.user !== null,
}))

import { POST } from './route'

const report = {
  route: '/issues/[issueRef]',
  name: 'TypeError',
  message: 'Load failed',
  kind: 'connection',
  retries: 1,
  standalone: true,
  online: true,
  buildId: 'abc123',
}

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/client-errors', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  )

afterEach(() => {
  vi.restoreAllMocks()
  mocks.signedIn = true
})

describe('POST /api/client-errors', () => {
  it('logs one structured line for a valid report', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await post(report)).status).toBe(202)
    expect(log).toHaveBeenCalledTimes(1)
    expect(JSON.parse(log.mock.calls[0][0] as string)).toEqual({
      type: 'client-error',
      ...report,
    })
  })

  it('rejects signed-out, oversized and invalid reports without logging', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await post('{nope')).status).toBe(400)
    expect((await post({ ...report, userId: 'usr_1' })).status).toBe(400)
    expect((await post({ ...report, route: '/a?token=1' })).status).toBe(400)
    expect((await post('x'.repeat(3_000))).status).toBe(413)
    mocks.signedIn = false
    expect((await post(report)).status).toBe(401)
    expect(log).not.toHaveBeenCalled()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('react', () => ({ cache: <T>(fn: T) => fn }))
vi.mock('@/lib/configuration', () => ({
  projectsApiUrl: () => 'https://api.test',
}))

const sendClientRequest = vi.fn()
vi.mock('@876/projects/shared/core/client/index', () => ({
  sendClientRequest: (...args: unknown[]) => sendClientRequest(...args),
}))

import { resolveBrowserSession } from './browser-session'
import { clearSharedSessionMemory } from './shared-session-cache'

const session = (id: string) => ({
  status: 200,
  ok: true,
  payload: {
    data: {
      user: { id, email: `${id}@x.test`, orgId: 'org_1', avatar: null },
    },
  },
})

beforeEach(() => {
  clearSharedSessionMemory()
  sendClientRequest.mockReset()
})

describe('resolveBrowserSession shared cache', () => {
  it('asks the API once for repeat lookups of the same cookie', async () => {
    sendClientRequest.mockResolvedValue(session('u1'))
    const first = await resolveBrowserSession('sid=a')
    const second = await resolveBrowserSession('sid=a')
    expect(second).toEqual(first)
    expect(sendClientRequest).toHaveBeenCalledTimes(1)
  })

  it('never serves one cookie another cookie’s session', async () => {
    sendClientRequest
      .mockResolvedValueOnce(session('u1'))
      .mockResolvedValueOnce(session('u2'))
    expect((await resolveBrowserSession('sid=a'))?.user.id).toBe('u1')
    expect((await resolveBrowserSession('sid=b'))?.user.id).toBe('u2')
    expect(sendClientRequest).toHaveBeenCalledTimes(2)
  })

  it('does not cache a rejection or an outage', async () => {
    sendClientRequest.mockResolvedValue({ status: 401, ok: false })
    expect(await resolveBrowserSession('sid=a')).toBeNull()
    sendClientRequest.mockResolvedValue({ status: 503, ok: false })
    await expect(resolveBrowserSession('sid=a')).rejects.toThrow()
    sendClientRequest.mockResolvedValue(session('u1'))
    expect((await resolveBrowserSession('sid=a'))?.user.id).toBe('u1')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  cookies: {} as Record<string, string>,
  local: false,
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      state.cookies[name] ? { name, value: state.cookies[name] } : undefined,
    getAll: () =>
      Object.entries(state.cookies).map(([name, value]) => ({ name, value })),
  }),
}))
vi.mock('@/lib/configuration', () => ({
  isLocalIdentity: () => state.local,
}))

import { hasSessionCookie } from './session-cookie-presence.js'

beforeEach(() => {
  state.local = false
  state.cookies = {}
})
afterEach(() => vi.unstubAllEnvs())

describe('hasSessionCookie', () => {
  it.each([
    '__Host-876-session',
    '__Host-876-session.0',
    '876-session',
    '876-projects-hosted-session',
  ])('accepts a hosted session in %s', async (name) => {
    state.cookies = { [name]: 'sealed' }

    await expect(hasSessionCookie()).resolves.toBe(true)
  })

  it('accepts the name this deployment configures', async () => {
    vi.stubEnv('SESSION_COOKIE_NAME', 'sid')
    state.cookies = { sid: 'sealed' }

    await expect(hasSessionCookie()).resolves.toBe(true)
  })

  it('is false for the cookies a signed-out visitor has', async () => {
    state.cookies = {
      console_sidebar: 'true',
      'ds-size': 'compact',
      '__Host-876-session': '',
    }

    await expect(hasSessionCookie()).resolves.toBe(false)
  })

  it('takes only the local session with local identity', async () => {
    state.local = true
    state.cookies = { '__Host-876-session': 'sealed' }
    await expect(hasSessionCookie()).resolves.toBe(false)

    state.cookies = { 'projects-local-session': 'token' }
    await expect(hasSessionCookie()).resolves.toBe(true)
  })
})

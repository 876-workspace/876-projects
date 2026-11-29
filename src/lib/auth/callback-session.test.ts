import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import {
  establishedSessionUserId,
  hasEstablishedSession,
  sessionCookieName,
} from './callback-session.js'

function requestWith(cookies: Record<string, string>) {
  return {
    cookies: {
      getAll: () =>
        Object.entries(cookies).map(([name, value]) => ({ name, value })),
    },
  }
}

const session = {
  user: { id: 'user_1', email: 'a@example.test', orgId: null, avatar: null },
  accessToken: 'token_1',
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubEnv('PROJECTS_API_URL', 'http://projects-api.test')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('sessionCookieName', () => {
  it('defaults to the platform cookie name', () => {
    expect(sessionCookieName()).toBe('876-session')
  })

  it('honours a deployment override', () => {
    vi.stubEnv('SESSION_COOKIE_NAME', '876-session-staging')
    expect(sessionCookieName()).toBe('876-session-staging')
  })
})

describe('hasEstablishedSession', () => {
  it('asks the API identity contract with the request cookies', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ data: session, error: null })
    )

    await expect(
      hasEstablishedSession(requestWith({ 'host-session': 'sealed' }))
    ).resolves.toBe(true)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe('http://projects-api.test/identity/session')
    expect(new Headers(init?.headers).get('cookie')).toBe('host-session=sealed')
  })

  it('reports no session without cookies and makes no request', async () => {
    await expect(hasEstablishedSession(requestWith({}))).resolves.toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports no session when the identity provider rejects it', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ data: null, error: {} }, { status: 401 })
    )
    await expect(
      hasEstablishedSession(requestWith({ 'host-session': 'forged' }))
    ).resolves.toBe(false)
  })

  it('treats an identity outage as no established session', async () => {
    fetchMock.mockResolvedValueOnce(new Response('down', { status: 503 }))
    await expect(
      hasEstablishedSession(requestWith({ 'host-session': 'sealed' }))
    ).resolves.toBe(false)
  })
})

describe('establishedSessionUserId', () => {
  it('returns the user ID the identity provider resolved', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ data: session, error: null })
    )
    await expect(
      establishedSessionUserId(requestWith({ 'host-session': 'sealed' }))
    ).resolves.toBe('user_1')
  })
})

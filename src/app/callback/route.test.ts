import { NextRequest } from 'next/server'

import { GET } from './route.js'

const mocks = vi.hoisted(() => ({
  fetchApiBridge: vi.fn(),
  hasEstablishedSession: vi.fn(),
}))

vi.mock('@/lib/clients/projects-auth', async () => {
  const actual = await vi.importActual<
    typeof import('@876/projects/shared/core/fetch/bridge')
  >('@876/projects/shared/core/fetch/bridge')
  return { ...actual, fetchProjectsAuth: mocks.fetchApiBridge }
})

vi.mock('../../lib/auth/callback-session.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../lib/auth/callback-session.js')
  >()),
  hasEstablishedSession: mocks.hasEstablishedSession,
}))

const ORIGIN = 'https://crm.876.test'

function createRequest(
  search: string,
  cookies: Record<string, string> = {}
): NextRequest {
  const headers = new Headers({ host: 'crm.876.test' })
  const cookieHeader = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
  if (cookieHeader) headers.set('cookie', cookieHeader)

  return new NextRequest(`${ORIGIN}/callback${search}`, { headers })
}

function sessionResponse(): Response {
  return Response.json(
    { data: { object: 'session', user: { id: 'user_1' } }, error: null },
    {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'set-cookie':
          '__Host-876-session=sealed.value; Path=/; HttpOnly; SameSite=Lax; Secure',
      },
    }
  )
}

beforeEach(() => {
  vi.stubEnv('IDENTITY_PROVIDER', '876')
  mocks.hasEstablishedSession.mockResolvedValue(false)
  mocks.fetchApiBridge.mockResolvedValue(sessionResponse())
})
afterEach(() => vi.unstubAllEnvs())

describe('GET /callback', () => {
  describe('happy path', () => {
    it('resumes an enveloped MFA challenge and keeps the return destination', async () => {
      const challenge = {
        type: 'mfa_challenge',
        factor: { label: 'Authenticator app' },
      }
      mocks.fetchApiBridge.mockResolvedValue(
        Response.json(
          { data: { object: 'auth_challenge', challenge }, error: null },
          {
            headers: { 'x-876-auth-pending': 'sealed.pending' },
          }
        )
      )

      const response = await GET(
        createRequest('?code=auth_code_1', {
          projects_auth_return_to: encodeURIComponent('/requests?view=mine'),
        })
      )

      const location = new URL(response.headers.get('location')!)
      expect(location.pathname).toBe('/login')
      expect(location.searchParams.get('step')).toBe('mfa_challenge')
      expect(location.searchParams.get('returnTo')).toBe('/requests?view=mine')
      const encoded = Buffer.from(JSON.stringify(challenge)).toString(
        'base64url'
      )
      const attributes = 'Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax'
      expect(response.headers.getSetCookie()).toEqual([
        `876-auth-pending=sealed.pending; ${attributes}`,
        `876-auth-step=${encoded}; ${attributes}`,
      ])
      expect(response.headers.has('x-876-auth-pending')).toBe(false)
    })

    it('reports a failed exchange when there is no session or usable pending state', async () => {
      mocks.fetchApiBridge.mockResolvedValue(
        Response.json({
          object: 'auth_challenge',
          challenge: {
            type: 'mfa_challenge',
            factor: { label: 'Authenticator app' },
          },
        })
      )

      const response = await GET(createRequest('?code=auth_code_1'))

      expect(response.headers.get('location')).toBe(
        `${ORIGIN}/login?authError=auth%2Foauth-failed`
      )
    })

    it('exchanges the code and forwards the session cookie to the app', async () => {
      const response = await GET(createRequest('?code=auth_code_1'))

      expect(response.status).toBe(307)
      expect(response.headers.get('location')).toBe(`${ORIGIN}/auth/complete`)
      expect(response.headers.getSetCookie()).toContain(
        '__Host-876-session=sealed.value; Path=/; HttpOnly; SameSite=Lax; Secure'
      )
      expect(mocks.fetchApiBridge).toHaveBeenCalledTimes(1)
    })

    it('exchanges the code in the enterprise realm', async () => {
      await GET(createRequest('?code=auth_code_1'))

      const [path, init] = mocks.fetchApiBridge.mock.calls[0] as [
        string,
        { headers: Record<string, string>; body: string },
      ]
      expect(path).toBe('/auth/callback')
      expect(JSON.parse(init.body)).toMatchObject({ code: 'auth_code_1' })
    })

    it('sends only the code in the body, because the API rejects other fields with 422', async () => {
      await GET(
        new NextRequest(`${ORIGIN}/callback?code=auth_code_1`, {
          headers: { host: 'crm.876.test', 'user-agent': 'Mozilla/5.0 Test' },
        })
      )

      const [, init] = mocks.fetchApiBridge.mock.calls[0] as [
        string,
        { headers: Record<string, string>; body: string },
      ]
      expect(JSON.parse(init.body)).toEqual({ code: 'auth_code_1' })
      expect(init.headers['x-876-client-ua']).toBe('Mozilla/5.0 Test')
    })

    it('leaves 876 credentials to the API identity provider', async () => {
      vi.resetModules()
      process.env.API_876_SECRET_KEY = '876_sk_test_secret'
      const { GET: freshGet } = await import('./route.js')
      mocks.hasEstablishedSession.mockResolvedValue(false)
      mocks.fetchApiBridge.mockResolvedValue(sessionResponse())

      await freshGet(createRequest('?code=auth_code_1'))

      const [, init] = mocks.fetchApiBridge.mock.calls[0] as [
        string,
        { headers: Record<string, string>; body: string },
      ]
      expect(init.headers['X-876-API-Key']).toBeUndefined()
      expect(init.headers['X-876-Realm']).toBeUndefined()
      delete process.env.API_876_SECRET_KEY
    })

    it('honours the return-to cookie the login page set', async () => {
      const response = await GET(
        createRequest('?code=auth_code_1', {
          projects_auth_return_to: encodeURIComponent('/requests'),
        })
      )

      expect(response.headers.get('location')).toBe(`${ORIGIN}/requests`)
    })

    it('clears the return-to cookie once it has been consumed', async () => {
      const response = await GET(
        createRequest('?code=auth_code_1', {
          projects_auth_return_to: encodeURIComponent('/requests'),
        })
      )

      expect(response.headers.getSetCookie()).toContain(
        'projects_auth_return_to=; Path=/; Max-Age=0; SameSite=Lax'
      )
    })
  })

  it('keeps a standalone password installation off the hosted exchange', async () => {
    vi.stubEnv('IDENTITY_PROVIDER', 'local')
    vi.stubEnv('AUTH_PROVIDER', 'local')
    const response = await GET(createRequest('?code=unexpected'))
    expect(new URL(response.headers.get('location')!).pathname).toBe('/login')
    expect(mocks.fetchApiBridge).not.toHaveBeenCalled()
    expect(mocks.hasEstablishedSession).not.toHaveBeenCalled()
  })

  describe('duplicate requests (the mobile failure)', () => {
    it('resumes the pending challenge when the callback code was already exchanged', async () => {
      const pending = {
        type: 'mfa_challenge',
        factor: { label: 'Authenticator app' },
      }
      mocks.fetchApiBridge.mockResolvedValue(
        new Response('{}', { status: 401 })
      )

      const response = await GET(
        createRequest('?code=spent_code', {
          '876-auth-pending': 'sealed.pending',
          '876-auth-step': Buffer.from(JSON.stringify(pending)).toString(
            'base64url'
          ),
          projects_auth_return_to: encodeURIComponent('/requests'),
        })
      )

      expect(response.headers.get('location')).toBe(
        `${ORIGIN}/login?step=mfa_challenge&returnTo=%2Frequests`
      )
      expect(response.headers.getSetCookie()).toEqual([])
    })

    it('exchanges a fresh code even when the old cookie passes local verification', async () => {
      mocks.hasEstablishedSession.mockResolvedValue(true)

      const response = await GET(createRequest('?code=auth_code_1'))

      expect(response.status).toBe(307)
      expect(response.headers.get('location')).toBe(`${ORIGIN}/auth/complete`)
      expect(mocks.fetchApiBridge).toHaveBeenCalledTimes(1)
      expect(response.headers.getSetCookie()).toContain(
        '__Host-876-session=sealed.value; Path=/; HttpOnly; SameSite=Lax; Secure'
      )
    })

    it('does not bounce an already-signed-in visitor to login when the code is gone', async () => {
      mocks.hasEstablishedSession.mockResolvedValue(true)

      const response = await GET(createRequest(''))

      expect(response.headers.get('location')).toBe(`${ORIGIN}/auth/complete`)
      expect(mocks.fetchApiBridge).not.toHaveBeenCalled()
    })

    it('still honours the return-to cookie on the duplicate request', async () => {
      mocks.hasEstablishedSession.mockResolvedValue(true)
      mocks.fetchApiBridge.mockResolvedValue(
        new Response('{}', { status: 401 })
      )

      const response = await GET(
        createRequest('?code=auth_code_1', {
          projects_auth_return_to: encodeURIComponent('/customers'),
        })
      )

      expect(response.headers.get('location')).toBe(`${ORIGIN}/customers`)
    })
  })

  describe('failures', () => {
    it('reports a cancelled sign-in when the provider returns access_denied', async () => {
      const response = await GET(createRequest('?error=access_denied'))

      expect(response.headers.get('location')).toBe(
        `${ORIGIN}/login?authError=auth%2Foauth-cancelled`
      )
      expect(mocks.fetchApiBridge).not.toHaveBeenCalled()
    })

    it('reports a failed sign-in for any other provider error', async () => {
      const response = await GET(createRequest('?error=server_error'))

      expect(response.headers.get('location')).toBe(
        `${ORIGIN}/login?authError=auth%2Foauth-failed`
      )
    })

    it('reports a missing code when no session exists yet', async () => {
      const response = await GET(createRequest(''))

      expect(response.headers.get('location')).toBe(
        `${ORIGIN}/login?authError=auth%2Fmissing-code`
      )
      expect(mocks.fetchApiBridge).not.toHaveBeenCalled()
    })

    it('reports a failed sign-in when the API rejects the code', async () => {
      mocks.fetchApiBridge.mockResolvedValue(
        new Response('{}', { status: 401 })
      )

      const response = await GET(createRequest('?code=spent_code'))

      expect(response.headers.get('location')).toBe(
        `${ORIGIN}/login?authError=auth%2Foauth-failed`
      )
      expect(response.headers.getSetCookie()).not.toContain(
        '__Host-876-session=sealed.value; Path=/; HttpOnly; SameSite=Lax; Secure'
      )
    })

    it('reports a failed sign-in when the bridge throws', async () => {
      mocks.fetchApiBridge.mockRejectedValue(new Error('socket hang up'))

      const response = await GET(createRequest('?code=auth_code_1'))

      expect(response.headers.get('location')).toBe(
        `${ORIGIN}/login?authError=auth%2Foauth-failed`
      )
    })

    it('carries the intended destination through to the retried sign-in', async () => {
      mocks.fetchApiBridge.mockResolvedValue(
        new Response('{}', { status: 401 })
      )

      const response = await GET(
        createRequest('?code=spent_code', {
          projects_auth_return_to: encodeURIComponent('/requests'),
        })
      )

      const location = new URL(response.headers.get('location') ?? '')
      expect(location.pathname).toBe('/login')
      expect(location.searchParams.get('authError')).toBe('auth/oauth-failed')
      expect(location.searchParams.get('returnTo')).toBe('/requests')
    })

    it('ignores an off-site return-to cookie', async () => {
      const response = await GET(
        createRequest('?code=auth_code_1', {
          projects_auth_return_to: encodeURIComponent(
            'https://evil.example.com'
          ),
        })
      )

      expect(response.headers.get('location')).toBe(`${ORIGIN}/auth/complete`)
    })
  })
})

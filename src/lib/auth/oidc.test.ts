import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const localAuthRequest = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/local-session', () => ({
  LOCAL_SESSION_COOKIE: 'projects-local-session',
  localAuthRequest,
}))

import {
  OIDC_TRANSACTION_COOKIE,
  completeOidcSignInRequest,
  startOidcSignIn,
} from './oidc'

const request = (path: string, cookie?: string) =>
  new NextRequest('http://localhost:3008' + path, {
    headers: cookie ? { cookie } : undefined,
  })

beforeEach(() => localAuthRequest.mockReset())

describe('startOidcSignIn', () => {
  it('redirects to the provider and keeps the transaction in an httpOnly cookie', async () => {
    localAuthRequest.mockResolvedValue({
      ok: true,
      status: 200,
      payload: {
        data: {
          authorizationUrl: 'https://idp.test/authorize?state=s',
          transaction: 'signed',
          maxAgeSeconds: 600,
        },
      },
    })
    const response = await startOidcSignIn(
      request('/api/auth/oidc/start?returnTo=/issues')
    )
    expect(response.headers.get('location')).toBe(
      'https://idp.test/authorize?state=s'
    )
    const cookie = response.headers.get('set-cookie') ?? ''
    expect(cookie).toContain(`${OIDC_TRANSACTION_COOKIE}=signed`)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=lax/i)
    expect(localAuthRequest).toHaveBeenCalledWith(
      'POST',
      '/v1/auth/oidc/begin',
      undefined,
      { returnTo: '/issues' }
    )
  })

  it('drops an off-site return target', async () => {
    localAuthRequest.mockResolvedValue({
      ok: false,
      status: 502,
      payload: null,
    })
    const response = await startOidcSignIn(
      request('/api/auth/oidc/start?returnTo=https://evil.test')
    )
    expect(localAuthRequest.mock.calls[0][3]).toEqual({ returnTo: '/' })
    expect(response.headers.get('location')).toContain('/login?authError=')
  })
})

describe('completeOidcSignInRequest', () => {
  const cookie = `${OIDC_TRANSACTION_COOKIE}=signed`

  it('sets the session cookie and clears the transaction', async () => {
    localAuthRequest.mockResolvedValue({
      ok: true,
      status: 200,
      payload: {
        data: {
          token: 'jwt',
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
          returnTo: '/issues',
        },
      },
    })
    const response = await completeOidcSignInRequest(
      request('/callback?code=c&state=s', cookie)
    )
    expect(response.headers.get('location')).toBe(
      'http://localhost:3008/issues'
    )
    const cookies = response.headers.getSetCookie().join('\n')
    expect(cookies).toContain('projects-local-session=jwt')
    expect(cookies).toMatch(new RegExp(`${OIDC_TRANSACTION_COOKIE}=;`))
    expect(localAuthRequest).toHaveBeenCalledWith(
      'POST',
      '/v1/auth/oidc/complete',
      undefined,
      { code: 'c', state: 's', transaction: 'signed' }
    )
  })

  it('returns to login without contacting the API when the cookie is missing', async () => {
    const response = await completeOidcSignInRequest(
      request('/callback?code=c&state=s')
    )
    expect(response.headers.get('location')).toContain(
      'authError=auth%2Fmissing-code'
    )
    expect(localAuthRequest).not.toHaveBeenCalled()
  })

  it('reports a cancelled provider sign-in', async () => {
    const response = await completeOidcSignInRequest(
      request('/callback?error=access_denied', cookie)
    )
    expect(response.headers.get('location')).toContain(
      'authError=auth%2Foauth-cancelled'
    )
  })

  it('does not set a session when the API rejects the exchange', async () => {
    localAuthRequest.mockResolvedValue({
      ok: false,
      status: 401,
      payload: null,
    })
    const response = await completeOidcSignInRequest(
      request('/callback?code=c&state=bad', cookie)
    )
    expect(response.headers.get('location')).toContain(
      'authError=auth%2Foauth-failed'
    )
    expect(response.headers.getSetCookie().join('\n')).not.toContain(
      'projects-local-session=jwt'
    )
  })
})

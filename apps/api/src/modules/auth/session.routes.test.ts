import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { identityLocal } from '../../providers/identity/local.js'
import { setProvidersForTest } from '../../providers/index.js'
import { parseCookieHeader } from '../../providers/identity/browser-session.js'
import { createIdentitySessionRouter } from './session.routes.js'

afterEach(() => setProvidersForTest())

const app = () => express().use('/identity', createIdentitySessionRouter())

describe('identity browser session endpoint', () => {
  it('returns the provider session for the request cookies', async () => {
    const session = {
      user: {
        id: 'user_1',
        email: 'a@example.test',
        orgId: null,
        avatar: null,
      },
      accessToken: 'token_1',
    }
    const resolveBrowserSession = vi.fn(async (cookies) =>
      cookies('host-session') === 'sealed value' ? session : null
    )
    setProvidersForTest({
      identity: { ...identityLocal, resolveBrowserSession } as never,
    })
    const response = await request(app())
      .get('/identity/session')
      .set('Cookie', 'other=1; host-session=sealed%20value')
    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toEqual({ data: session, error: null })

    const missing = await request(app())
      .get('/identity/session')
      .set('Cookie', 'other=1')
    expect(missing.status).toBe(401)
    expect(missing.body.error.code).toBe('auth/unauthenticated')
  })

  it('answers 404 when the identity provider has no browser sessions', async () => {
    setProvidersForTest({ identity: identityLocal })
    const response = await request(app()).get('/identity/session')
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe(
      'identity/browser-sessions-unsupported'
    )
  })
})

describe('cookie header parsing', () => {
  it('keeps the first value per name and tolerates malformed encoding', () => {
    const cookies = parseCookieHeader('a=1; a=2; b=%E0%A4%A; =x; c')
    expect(cookies('a')).toBe('1')
    expect(cookies('b')).toBe('%E0%A4%A')
    expect(cookies('c')).toBeUndefined()
    expect(parseCookieHeader(undefined)('a')).toBeUndefined()
  })
})

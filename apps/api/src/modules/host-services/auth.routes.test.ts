import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { identityLocal } from '../../providers/identity/local.js'
import { setProvidersForTest } from '../../providers/index.js'
import { createAuthRouter } from './auth.routes.js'

afterEach(() => setProvidersForTest())

describe('identity provider auth bridge', () => {
  it('preserves request bytes and cookies without exposing arbitrary provider URLs', async () => {
    const proxyAuth = vi.fn().mockResolvedValue(
      new Response('signed in', {
        status: 201,
        headers: {
          'set-cookie': 'session=value; HttpOnly',
          'content-type': 'text/plain',
        },
      })
    )
    setProvidersForTest({ identity: { ...identityLocal, proxyAuth } })
    const app = express().use('/auth', createAuthRouter())
    const response = await request(app)
      .post('/auth/login?returnTo=%2F')
      .set('Cookie', 'existing=value')
      .set('X-876-API-Key', 'caller-key')
      .send({ email: 'person@example.com' })
    expect(response.status).toBe(201)
    expect(response.headers['set-cookie']).toEqual(['session=value; HttpOnly'])
    expect(proxyAuth.mock.calls[0]?.[0]).toBe('/auth/login')
    const init = proxyAuth.mock.calls[0]?.[1]
    expect(init.search).toBe('?returnTo=%2F')
    expect(init.headers.get('cookie')).toBe('existing=value')
    // Realm and 876 credentials belong to the hosted provider package.
    expect(init.headers.get('x-876-realm')).toBeNull()
    expect(init.headers.get('x-876-api-key')).toBeNull()
    expect(Buffer.from(init.body).toString()).toBe(
      '{"email":"person@example.com"}'
    )
  })

  it('rejects encoded separators before calling the provider', async () => {
    const proxyAuth = vi.fn()
    setProvidersForTest({ identity: { ...identityLocal, proxyAuth } })
    const response = await request(
      express().use('/auth', createAuthRouter())
    ).get('/auth/login%2F..')
    expect(response.status).toBe(404)
    expect(proxyAuth).not.toHaveBeenCalled()
  })

  it('carries sealed pending state in both directions', async () => {
    const body = {
      data: {
        object: 'auth_challenge',
        challenge: { type: 'email_verification', email: null },
      },
      error: null,
    }
    const proxyAuth = vi.fn().mockResolvedValue(
      Response.json(body, {
        headers: { 'x-876-auth-pending': 'next.sealed' },
      })
    )
    setProvidersForTest({ identity: { ...identityLocal, proxyAuth } })
    const response = await request(express().use('/auth', createAuthRouter()))
      .post('/auth/challenges/mfa')
      .set('x-876-auth-pending', 'previous.sealed')
      .send({ code: '123456' })

    expect(proxyAuth.mock.calls[0]?.[1].headers.get('x-876-auth-pending')).toBe(
      'previous.sealed'
    )
    expect(response.headers['x-876-auth-pending']).toBe('next.sealed')
    expect(response.body).toEqual(body)
  })
})

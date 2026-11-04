// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ request: vi.fn(), cookies: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: mocks.cookies }))
vi.mock('@/lib/auth/local-session', () => ({
  LOCAL_SESSION_COOKIE: 'projects-local-session',
  localAuthRequest: mocks.request,
}))
import { POST } from './route.js'

function post(
  path: string,
  body?: unknown,
  origin = 'https://projects.example'
) {
  return POST(
    new NextRequest(`https://projects.example/api/local/auth/${path}`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    }),
    { params: Promise.resolve({ path: [path] }) }
  )
}

beforeEach(() => {
  vi.stubEnv('IDENTITY_PROVIDER', 'local')
  mocks.request.mockReset()
})
afterEach(() => vi.unstubAllEnvs())

describe('browser local sessions', () => {
  const input = {
    email: 'admin@example.com',
    password: 'a-long-password',
    organizationId: 'org_local',
  }
  it('is unavailable in the hosted distribution', async () => {
    vi.stubEnv('IDENTITY_PROVIDER', '876')
    expect((await post('login', input)).status).toBe(404)
    expect(mocks.request).not.toHaveBeenCalled()
  })
  it('rejects cross-origin login and logout before contacting identity', async () => {
    expect((await post('login', input, 'https://other.example')).status).toBe(
      403
    )
    expect((await post('logout', {}, 'https://other.example')).status).toBe(403)
    expect(mocks.request).not.toHaveBeenCalled()
  })
  it('sets an HttpOnly cookie without returning the bearer token', async () => {
    mocks.request.mockResolvedValue({
      ok: true,
      status: 200,
      payload: {
        data: {
          token: 'private-token',
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
        },
      },
    })
    const response = await post('login', input)
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toContain('HttpOnly')
    expect(response.headers.get('set-cookie')).toContain('SameSite=lax')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.text()).not.toContain('private-token')
  })
  it('keeps outages distinct from rejected credentials', async () => {
    mocks.request.mockResolvedValue({ ok: false, status: 0 })
    expect((await post('login', input)).status).toBe(503)
    mocks.request.mockResolvedValue({ ok: false, status: 401 })
    expect((await post('login', input)).status).toBe(401)
  })
  it('rejects expired and malformed upstream sessions without setting a cookie', async () => {
    for (const data of [
      { token: 'expired', expiresAt: 1 },
      { token: 'malformed' },
    ]) {
      mocks.request.mockResolvedValue({
        ok: true,
        status: 200,
        payload: { data },
      })
      const response = await post('login', input)
      expect(response.status).toBe(502)
      expect(response.headers.get('set-cookie')).toBeNull()
    }
  })
  it('revokes through the owning API and clears the browser session', async () => {
    mocks.cookies.mockResolvedValue({ get: () => ({ value: 'private-token' }) })
    mocks.request.mockResolvedValue({ ok: true, status: 200 })
    const response = await post('logout')
    expect(mocks.request).toHaveBeenCalledWith(
      'POST',
      '/local/auth/logout',
      'private-token',
      {}
    )
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })
})

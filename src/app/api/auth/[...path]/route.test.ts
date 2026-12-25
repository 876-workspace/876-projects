import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { POST } from './route'
import { readPendingStep } from '@/lib/auth/pending-state'

const fetchProjectsAuth = vi.hoisted(() => vi.fn())
vi.mock('@/lib/clients/projects-auth', () => ({ fetchProjectsAuth }))

function submit(path: string[], pending?: string) {
  const url = `https://projects.example/api/auth/${path.join('/')}`
  const headers = new Headers({ 'content-type': 'application/json' })
  if (pending) {
    headers.set('cookie', `876-auth-pending=${pending}`)
    headers.set('x-876-auth-pending', 'untrusted')
  }
  const request = new NextRequest(url, { method: 'POST', headers, body: '{}' })
  return POST(request, { params: Promise.resolve({ path }) })
}

beforeEach(() => vi.stubEnv('IDENTITY_PROVIDER', '876'))
afterEach(() => vi.unstubAllEnvs())

it('persists a bare enrollment challenge while dropping the oversized QR from the cookie', async () => {
  const body = {
    object: 'auth_challenge',
    challenge: {
      type: 'mfa_enrollment',
      qrCode: 'x'.repeat(3500),
      secret: 'ABCDEFG',
    },
  }
  fetchProjectsAuth.mockResolvedValue(
    Response.json(body, {
      headers: { 'x-876-auth-pending': 'sealed.pending' },
    })
  )

  const response = await submit(['login'])

  expect(response.headers.has('x-876-auth-pending')).toBe(false)
  const [pending, step] = response.headers.getSetCookie()
  expect(pending).toMatch(/^876-auth-pending=sealed.pending;/)
  expect(step.length).toBeLessThan(3500)
  const value = step.match(/^876-auth-step=([^;]+)/)?.[1]
  expect(readPendingStep(value)).toEqual({ ...body.challenge, qrCode: '' })
  expect(await response.json()).toEqual(body)
})

it('forwards pending state, keeps it on failure, and clears it when Core sets a session', async () => {
  const sessionCookie =
    '__Host-876-session=sealed.session; Path=/; HttpOnly; Secure'
  fetchProjectsAuth
    .mockResolvedValueOnce(
      Response.json({ error: { code: 'auth/invalid-code' } }, { status: 401 })
    )
    .mockResolvedValueOnce(
      Response.json(
        { data: { object: 'session' }, error: null },
        {
          headers: { 'set-cookie': sessionCookie },
        }
      )
    )

  const path = ['challenges', 'mfa']
  const failed = await submit(path, 'sealed.pending')
  const success = await submit(path, 'sealed.pending')

  for (const [upstreamPath, init] of fetchProjectsAuth.mock.calls) {
    expect(upstreamPath).toBe('/auth/challenges/mfa')
    expect(init.headers.get('x-876-auth-pending')).toBe('sealed.pending')
  }
  expect(failed.status).toBe(401)
  expect(failed.headers.getSetCookie()).toEqual([])
  expect(success.headers.getSetCookie()).toEqual([
    sessionCookie,
    '876-auth-pending=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    '876-auth-step=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
  ])
})

it('binds a social start to this browser', async () => {
  fetchProjectsAuth.mockResolvedValue(
    Response.json(
      { data: { url: 'https://provider.example/authorize?a=1' }, error: null },
      { headers: { 'content-length': '10', 'content-encoding': 'gzip' } }
    )
  )

  const response = await submit(['social-login'])

  const cookie = response.headers.getSetCookie()[0]
  const [, state, verifier] =
    /^876-social-state=([\w-]{43})\.([\w-]{43}); Path=\/callback; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/.exec(
      cookie
    )!
  const url = new URL((await response.json()).data.url)
  expect(url.searchParams.get('a')).toBe('1')
  expect(url.searchParams.get('state')).toBe(state)
  expect(url.searchParams.get('code_challenge')).toBe(
    createHash('sha256').update(verifier).digest('base64url')
  )
  expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  expect(response.headers.has('content-length')).toBe(false)
  expect(response.headers.has('content-encoding')).toBe(false)
})

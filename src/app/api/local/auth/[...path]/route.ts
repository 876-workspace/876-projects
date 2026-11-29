import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { isLocalIdentity } from '@/lib/configuration'
import {
  LOCAL_SESSION_COOKIE,
  localAuthRequest,
} from '@/lib/auth/local-session'

export const runtime = 'nodejs'

const credentialsSchema = z.strictObject({
  email: z.email(),
  password: z.string().min(1).max(1024),
  organizationId: z.string().min(1).max(200),
})
const loginSchema = z.object({
  data: z.object({
    token: z.string().min(1),
    expiresAt: z.number().int().positive(),
  }),
})

function failure(status: number, code: string, message: string) {
  return NextResponse.json({ data: null, error: { code, message } }, { status })
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  if (!isLocalIdentity())
    return failure(404, 'projects/not-found', 'Not found.')
  // Cookie changes require a same-origin browser request, including login.
  if (request.headers.get('origin') !== new URL(request.url).origin)
    return failure(
      403,
      'projects/forbidden',
      'A same-origin request is required.'
    )
  const { path } = await context.params
  if (path.length !== 1 || !['login', 'logout'].includes(path[0]))
    return failure(404, 'projects/not-found', 'Not found.')

  const cookieOptions = {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
  }
  if (path[0] === 'login') {
    const body = credentialsSchema.safeParse(
      await request.json().catch(() => null)
    )
    if (!body.success)
      return failure(
        400,
        'projects/invalid-request',
        'Enter an email, password and organization.'
      )
    const upstream = await localAuthRequest(
      'POST',
      '/local/auth/login',
      undefined,
      body.data
    )
    if (upstream.status === 401 || upstream.status === 403)
      return failure(
        401,
        'projects/unauthorized',
        'Sign-in failed. Check your credentials.'
      )
    if (!upstream.ok)
      return failure(
        503,
        'projects/unavailable',
        'Projects identity is unavailable.'
      )
    const parsed = loginSchema.safeParse(upstream.payload)
    const maxAge = parsed.success
      ? parsed.data.data.expiresAt - Math.floor(Date.now() / 1000)
      : 0
    if (!parsed.success || maxAge <= 0)
      return failure(
        502,
        'projects/invalid-response',
        'Projects identity returned an invalid session.'
      )
    const response = NextResponse.json({ data: { ok: true }, error: null })
    response.cookies.set(LOCAL_SESSION_COOKIE, parsed.data.data.token, {
      ...cookieOptions,
      maxAge,
    })
    response.headers.set('Cache-Control', 'no-store')
    return response
  }

  const token = (await cookies()).get(LOCAL_SESSION_COOKIE)?.value
  const upstream = token
    ? await localAuthRequest('POST', '/local/auth/logout', token, {})
    : null
  const revoked = !upstream || upstream.ok || upstream.status === 401
  const response = revoked
    ? NextResponse.json({ data: { revoked: true }, error: null })
    : failure(
        503,
        'projects/unavailable',
        'Session revocation is unavailable. Try again.'
      )
  response.cookies.set(LOCAL_SESSION_COOKIE, '', {
    ...cookieOptions,
    maxAge: 0,
  })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

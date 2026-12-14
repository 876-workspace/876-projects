import 'server-only'

import { AUTH_CALLBACK_ERROR_PARAM } from '@876/projects/shared/core/auth/callback-error'
import { resolveRelativeReturnTo } from '@876/projects/shared/core/auth/return-to'
import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'

import { requestUrl } from '@/lib/auth/request-origin'
import {
  LOCAL_SESSION_COOKIE,
  localAuthRequest,
} from '@/lib/auth/local-session'

export const OIDC_TRANSACTION_COOKIE = 'projects-oidc-transaction'
const DEFAULT_DESTINATION = '/'

const cookieOptions = () => ({
  path: '/',
  httpOnly: true,
  // The provider redirects back with a top-level GET, which Lax still carries.
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
})

const beginSchema = z.object({
  data: z.object({
    authorizationUrl: z.url(),
    transaction: z.string().min(1),
    maxAgeSeconds: z.number().int().positive(),
  }),
})
const completeSchema = z.object({
  data: z.object({
    token: z.string().min(1),
    expiresAt: z.number().int().positive(),
    returnTo: z.string(),
  }),
})

function toLogin(request: NextRequest, error: string, returnTo?: string) {
  const url = requestUrl(request, '/login')
  url.searchParams.set(AUTH_CALLBACK_ERROR_PARAM, error)
  if (returnTo && returnTo !== DEFAULT_DESTINATION)
    url.searchParams.set('returnTo', returnTo)
  const response = NextResponse.redirect(url)
  response.cookies.set(OIDC_TRANSACTION_COOKIE, '', {
    ...cookieOptions(),
    maxAge: 0,
  })
  return response
}

/** GET /api/auth/oidc/start — begin the provider redirect. */
export async function startOidcSignIn(request: NextRequest) {
  const returnTo = resolveRelativeReturnTo(
    request.nextUrl.searchParams.get('returnTo'),
    DEFAULT_DESTINATION
  )
  const upstream = await localAuthRequest(
    'POST',
    '/v1/auth/oidc/begin',
    undefined,
    { returnTo }
  ).catch(() => null)
  const parsed = upstream?.ok ? beginSchema.safeParse(upstream.payload) : null
  if (!parsed?.success) return toLogin(request, 'auth/oauth-failed', returnTo)
  const response = NextResponse.redirect(parsed.data.data.authorizationUrl)
  response.cookies.set(OIDC_TRANSACTION_COOKIE, parsed.data.data.transaction, {
    ...cookieOptions(),
    maxAge: parsed.data.data.maxAgeSeconds,
  })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

/** GET /callback in OIDC mode — complete the exchange and set the session. */
export async function completeOidcSignInRequest(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const transaction = request.cookies.get(OIDC_TRANSACTION_COOKIE)?.value
  const error = params.get('error')
  if (error)
    return toLogin(
      request,
      error === 'access_denied' ? 'auth/oauth-cancelled' : 'auth/oauth-failed'
    )
  const code = params.get('code')
  const state = params.get('state')
  if (!code || !state || !transaction)
    return toLogin(request, 'auth/missing-code')
  const upstream = await localAuthRequest(
    'POST',
    '/v1/auth/oidc/complete',
    undefined,
    { code, state, transaction }
  ).catch(() => null)
  const parsed = upstream?.ok
    ? completeSchema.safeParse(upstream.payload)
    : null
  const maxAge = parsed?.success
    ? parsed.data.data.expiresAt - Math.floor(Date.now() / 1000)
    : 0
  if (!parsed?.success || maxAge <= 0)
    return toLogin(request, 'auth/oauth-failed')
  const returnTo = resolveRelativeReturnTo(
    parsed.data.data.returnTo,
    DEFAULT_DESTINATION
  )
  const response = NextResponse.redirect(requestUrl(request, returnTo === '/' ? '/auth/complete' : returnTo))
  response.cookies.set(LOCAL_SESSION_COOKIE, parsed.data.data.token, {
    ...cookieOptions(),
    maxAge,
  })
  response.cookies.set(OIDC_TRANSACTION_COOKIE, '', {
    ...cookieOptions(),
    maxAge: 0,
  })
  response.headers.set('Cache-Control', 'no-store')
  return response
}

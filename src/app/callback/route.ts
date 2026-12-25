import { fetchProjectsAuth } from '@/lib/clients/projects-auth'
import { AUTH_CALLBACK_ERROR_PARAM } from '@876/projects/shared/core/auth/callback-error'
import { AUTH_PENDING_HEADER } from '@876/projects/auth'
import {
  hasEstablishedSession,
  setsSessionCookie,
} from '../../lib/auth/callback-session.js'
import {
  AUTH_RETURN_TO_COOKIE,
  AUTH_RETURN_TO_PARAM,
  resolveRelativeReturnTo,
} from '@876/projects/shared/core/auth/return-to'
import { appendSetCookies } from '@876/projects/shared/core/fetch/bridge'
import {
  extractRequestContext,
  requestContextHeaders,
} from '@876/projects/shared/core/request-context/index'
import { NextResponse, type NextRequest } from 'next/server'

import { requestUrl } from '@/lib/auth/request-origin'
import {
  applyPendingState,
  AUTH_STEP_PARAM,
  challengeOf,
  PENDING_COOKIE,
  PENDING_STEP_COOKIE,
  readPendingStep,
} from '@/lib/auth/pending-state'
import {
  checkSocialTransaction,
  endSocialTransaction,
} from '@/lib/auth/social-transaction'
import type { AuthChallenge } from '@876/projects/auth'
import { completeOidcSignInRequest } from '@/lib/auth/oidc'
import { isLocalIdentity, isOidcAuth } from '@/lib/configuration'

export const runtime = 'nodejs'

const DEFAULT_DESTINATION = '/auth/complete'

/**
 * GET /callback — the social-auth landing for 876 Projects.
 *
 * Embedded auth derives the provider `redirect_uri` from this app's own origin
 * (`{origin}/callback`), so the browser comes back here with a `code`. We
 * exchange it with the API server-side, copy the API's session cookie onto the
 * response, and redirect into the workspace. A challenge resumes on /login.
 *
 * The route is deliberately **idempotent**: an authorization code is single-use,
 * and mobile browsers request this URL more than once often enough that a
 * duplicate hit was undoing an otherwise successful sign-in. See
 * `@876/core/auth/callback-session` for why.
 *
 * The code is exchanged only when `state` matches the cookie the sign-in start
 * set in this browser (`@/lib/auth/social-transaction`), which also holds the
 * PKCE verifier. The cookie is cleared on every answer.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  // Community OIDC completes against the local directory, not the hosted API.
  if (isOidcAuth()) return completeOidcSignInRequest(request)

  const response = await completeSocialSignIn(request)
  if (!isLocalIdentity()) endSocialTransaction(response)
  return response
}

async function completeSocialSignIn(
  request: NextRequest
): Promise<NextResponse> {
  const returnTo = resolveReturnTo(request)

  const oauthError = request.nextUrl.searchParams.get('error')
  if (oauthError) {
    return redirectToLogin(
      request,
      oauthError === 'access_denied'
        ? 'auth/oauth-cancelled'
        : 'auth/oauth-failed',
      returnTo
    )
  }

  const code = request.nextUrl.searchParams.get('code')

  if (isLocalIdentity())
    return redirectToLogin(
      request,
      code ? 'auth/oauth-failed' : 'auth/missing-code',
      returnTo
    )

  if (!code) {
    if (await hasEstablishedSession(request))
      return continueIntoApp(request, returnTo)
    return redirectToLogin(request, 'auth/missing-code', returnTo)
  }

  const transaction = checkSocialTransaction(request)
  if (typeof transaction === 'string') {
    // A repeat that arrives after the first answer cleared the cookie.
    if (transaction === 'missing' && (await hasEstablishedSession(request)))
      return continueIntoApp(request, returnTo)
    return redirectToLogin(request, 'auth/oauth-failed', returnTo)
  }

  // A locally valid cookie can refer to a revoked session. Exchange a fresh
  // code before falling back to the cookie for a replay of a spent code.
  let apiResponse: Response
  try {
    // The API's identity provider adds the realm and its own credentials.
    apiResponse = await fetchProjectsAuth('/auth/callback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...requestContextHeaders(extractRequestContext(request)),
      },
      // The API validates this body strictly (`code`, `codeVerifier`,
      // `invitationToken`) and answers 422 to anything else. Browser context
      // travels in the forwarded request-context headers, as in /api/auth.
      body: JSON.stringify({ code, codeVerifier: transaction.verifier }),
    })
  } catch {
    return redirectToLogin(request, 'auth/oauth-failed', returnTo)
  }

  if (!apiResponse.ok) {
    if (apiResponse.status === 401) {
      if (request.cookies.get(PENDING_COOKIE)?.value) {
        const pending = readPendingStep(
          request.cookies.get(PENDING_STEP_COOKIE)?.value
        )
        if (pending) return redirectToStep(request, pending.type, returnTo)
      }
      if (await hasEstablishedSession(request))
        return continueIntoApp(request, returnTo)
    }
    return redirectToLogin(request, 'auth/oauth-failed', returnTo)
  }

  const challenge = await challengeOf(apiResponse)
  if (challenge && apiResponse.headers.get(AUTH_PENDING_HEADER)) {
    const response = redirectToStep(request, challenge.type, returnTo)
    applyPendingState({
      upstream: apiResponse,
      challenge,
      response,
      clear: false,
    })
    return response
  }

  if (challenge || !setsSessionCookie(apiResponse))
    return redirectToLogin(request, 'auth/oauth-failed', returnTo)

  const response = continueIntoApp(request, returnTo)
  applyPendingState({
    upstream: apiResponse,
    challenge: null,
    response,
    clear: request.cookies.has(PENDING_COOKIE),
  })
  // Raw header appends — do NOT use response.cookies here or the forwarded
  // __Host-876-session cookie will be dropped by Next's ResponseCookies.
  appendSetCookies(apiResponse, response)
  return response
}

function redirectToStep(
  request: NextRequest,
  step: AuthChallenge['type'],
  returnTo: string
): NextResponse {
  const url = requestUrl(request, '/login')
  url.searchParams.set(AUTH_STEP_PARAM, step)
  if (returnTo !== DEFAULT_DESTINATION)
    url.searchParams.set(AUTH_RETURN_TO_PARAM, returnTo)
  return NextResponse.redirect(url)
}

function continueIntoApp(request: NextRequest, returnTo: string): NextResponse {
  const response = NextResponse.redirect(requestUrl(request, returnTo))
  clearReturnToCookie(response)
  return response
}

function resolveReturnTo(request: NextRequest): string {
  const raw = request.cookies.get(AUTH_RETURN_TO_COOKIE)?.value
  if (!raw) return DEFAULT_DESTINATION

  try {
    return resolveRelativeReturnTo(decodeURIComponent(raw), DEFAULT_DESTINATION)
  } catch {
    return DEFAULT_DESTINATION
  }
}

function redirectToLogin(
  request: NextRequest,
  authError: string,
  returnTo: string
): NextResponse {
  const url = requestUrl(request, '/login')
  url.searchParams.set(AUTH_CALLBACK_ERROR_PARAM, authError)
  // Keep the destination the user was originally headed for, so retrying the
  // sign-in still lands them where they meant to go.
  if (returnTo !== DEFAULT_DESTINATION)
    url.searchParams.set('returnTo', returnTo)

  const response = NextResponse.redirect(url)
  clearReturnToCookie(response)
  return response
}

function clearReturnToCookie(response: NextResponse): void {
  response.headers.append(
    'set-cookie',
    `${AUTH_RETURN_TO_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
  )
}

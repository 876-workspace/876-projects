/**
 * One social sign-in on its way through the provider. The cookie ties the
 * `/callback` to the browser that started it: it holds the `state` the answer
 * must carry and the PKCE verifier the code is worthless without.
 *
 * There is one per browser, so the last sign-in started is the one that works.
 */
import 'server-only'

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextRequest } from 'next/server'

const COOKIE = '876-social-state'
const MAX_AGE_SECONDS = 600

/**
 * Binds a provider's authorization address to this browser: adds `state` and
 * the PKCE challenge to it, and stores what the callback has to match.
 */
export function startSocialTransaction(
  response: Response,
  authorizationUrl: string
): string {
  const state = randomToken()
  const verifier = randomToken()
  const url = new URL(authorizationUrl)
  url.searchParams.set('state', state)
  url.searchParams.set(
    'code_challenge',
    createHash('sha256').update(verifier).digest('base64url')
  )
  url.searchParams.set('code_challenge_method', 'S256')
  setCookie(response, `${state}.${verifier}`, MAX_AGE_SECONDS)
  return url.toString()
}

/**
 * `missing` when this browser holds no sign-in, `mismatch` when `state` is not
 * the one it started. Otherwise the verifier for the code exchange.
 */
export function checkSocialTransaction(
  request: NextRequest
): { verifier: string } | 'missing' | 'mismatch' {
  const [expected, verifier] = (request.cookies.get(COOKIE)?.value ?? '').split(
    '.'
  )
  if (!expected || !verifier) return 'missing'

  const actual = Buffer.from(request.nextUrl.searchParams.get('state') ?? '')
  const wanted = Buffer.from(expected)
  return actual.length === wanted.length && timingSafeEqual(actual, wanted)
    ? { verifier }
    : 'mismatch'
}

/** A transaction is used once, whatever came of it. */
export function endSocialTransaction(response: Response): void {
  setCookie(response, '', 0)
}

/** 256 random bits, for a `state` or a PKCE verifier. */
function randomToken(): string {
  return randomBytes(32).toString('base64url')
}

function setCookie(response: Response, value: string, maxAge: number): void {
  // Secure is accepted on http://localhost, so it is always set.
  response.headers.append(
    'set-cookie',
    `${COOKIE}=${value}; Path=/callback; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
  )
}

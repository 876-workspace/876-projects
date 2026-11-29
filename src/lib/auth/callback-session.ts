/**
 * Detecting a session that a social callback has *already* established.
 *
 * An OAuth authorization code is single-use. The desktop browser requests
 * `/callback?code=…` exactly once, so spending the code and redirecting onward
 * is the whole story there. Mobile browsers routinely request it more than
 * once — a speculative navigation, a provider app handing the URL back to the
 * default browser, or a restored tab replaying the redirect. The first request
 * exchanges the code and sets the session cookie; the second finds the code
 * already spent, the API answers 401, and the callback redirects to
 * `/login?authError=auth/oauth-failed` — **throwing away a session that was
 * already established one request earlier**.
 *
 * That is why social sign-in works on production web and appears to do nothing
 * on mobile: the sign-in did succeed, and the duplicate request undid it.
 *
 * The fix is to make the callback idempotent. Before spending the code, and
 * again whenever the exchange fails, ask whether this request already carries a
 * valid session for this app. If it does, the user is signed in and belongs in
 * the app — not back on the login screen.
 *
 * @module @876/core/auth/callback-session
 */

import { getSetCookies } from '@876/projects/shared/core/fetch/bridge'
import { cookieHeaderOf, resolveBrowserSession } from './browser-session.js'

const DEFAULT_SESSION_COOKIE_NAME = '876-session'

/** The session cookie name this deployment reads. */
export function sessionCookieName(): string {
  return process.env.SESSION_COOKIE_NAME || DEFAULT_SESSION_COOKIE_NAME
}

export function setsSessionCookie(response: Response): boolean {
  const prefix = `${sessionCookieName()}=`
  return getSetCookies(response.headers).some(
    (cookie) =>
      cookie.startsWith(prefix) &&
      Boolean(cookie.slice(prefix.length).split(';', 1)[0])
  )
}

type CallbackRequest = {
  cookies: { getAll: () => Array<{ name: string; value: string }> }
}

/**
 * Whether the incoming request already carries a valid hosted session.
 *
 * The Projects API's identity provider verifies it (`GET /identity/session`);
 * the web app never decodes the hosted cookie itself. An identity outage
 * counts as no established session, so the callback falls back to login.
 *
 * @param request - The incoming callback request.
 * @returns `true` when the identity provider accepts the request's session.
 */
export async function hasEstablishedSession(
  request: CallbackRequest
): Promise<boolean> {
  return (await establishedSessionUserId(request)) !== null
}

/** The platform user carried by the request's verified session. */
export async function establishedSessionUserId(
  request: CallbackRequest
): Promise<string | null> {
  try {
    const session = await resolveBrowserSession(
      cookieHeaderOf(request.cookies.getAll())
    )
    return session?.user.id || null
  } catch {
    return null
  }
}

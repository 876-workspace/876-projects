/** Login query flag: the stored session was rejected, so show the sign-in form. */
export const REAUTH_PARAM = 'reauth'

/**
 * The sign-in address. A refused session needs `reauth`, or sign-in would see
 * the stored cookie and send the person straight back.
 */
export function signInPath(
  rejected: boolean | undefined,
  params: Record<string, string> = {}
): string {
  const query = new URLSearchParams({
    ...params,
    ...(rejected ? { [REAUTH_PARAM]: '1' } : {}),
  }).toString()
  return query ? `/login?${query}` : '/login'
}

/**
 * Codes that mean the session token itself was refused, by Core
 * (`auth/invalid-token`: ended, expired or unknown session) or by the Projects
 * API (`projects/unauthorized`: malformed, foreign issuer, missing
 * organization or inactive). Both are a sign-out, never an outage.
 */
const REJECTED_SESSION_CODES: ReadonlySet<string> = new Set([
  'auth/invalid-token',
  'projects/unauthorized',
])

/**
 * A token issued this recently that is already refused points at
 * misconfiguration, not a stale session: signing in again would mint the same
 * kind of token and bounce the user straight back to sign-in.
 */
export const FRESH_TOKEN_SECONDS = 120

function issuedAt(accessToken: string): number | null {
  const payload = accessToken.split('.')[1]
  if (!payload) return null
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    )
    const iat = (claims as { iat?: unknown } | null)?.iat
    return typeof iat === 'number' && Number.isFinite(iat) ? iat : null
  } catch {
    return null
  }
}

/**
 * True when an access failure means the stored session must be replaced by
 * signing in again. A Core or Projects outage (any other code) stays an
 * outage. A rejected token minted within {@link FRESH_TOKEN_SECONDS} is
 * reported as an outage too, so a misconfigured issuer cannot trap the user in
 * a sign-in loop.
 */
export function shouldReauthenticate(
  code: string | null | undefined,
  accessToken: string | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!code || !REJECTED_SESSION_CODES.has(code)) return false
  const iat = accessToken ? issuedAt(accessToken) : null
  if (iat === null) return true
  return nowSeconds - iat >= FRESH_TOKEN_SECONDS
}

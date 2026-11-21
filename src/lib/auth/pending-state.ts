import 'server-only'

import {
  AUTH_PENDING_HEADER,
  auth876ChallengeResponseSchema,
  auth876ChallengeSchema,
  type AuthChallenge,
} from '@876/projects/auth'

export const PENDING_COOKIE = '876-auth-pending'
export const PENDING_STEP_COOKIE = '876-auth-step'
export const AUTH_STEP_PARAM = 'step'

const PENDING_MAX_AGE = 600
const MAX_STEP_COOKIE_BYTES = 3500

export async function challengeOf(
  response: Response
): Promise<AuthChallenge | null> {
  if (!response.ok) return null
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null)
  const payload =
    body && typeof body === 'object' && 'data' in body ? body.data : body
  const parsed = auth876ChallengeResponseSchema.safeParse(payload)
  return parsed.success ? parsed.data.challenge : null
}

export function readPendingStep(
  value: string | undefined
): AuthChallenge | null {
  if (!value) return null
  try {
    const parsed = auth876ChallengeSchema.safeParse(
      JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    )
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Move the sealed state to the app's origin and keep the browser's step in sync. */
export function applyPendingState({
  upstream,
  challenge,
  response,
  clear,
}: {
  upstream: Response
  challenge: AuthChallenge | null
  response: Response
  clear: boolean
}): void {
  const sealed = upstream.headers.get(AUTH_PENDING_HEADER)
  response.headers.delete(AUTH_PENDING_HEADER)

  if (sealed && challenge) {
    setCookie(response, PENDING_COOKIE, sealed, PENDING_MAX_AGE)
    setCookie(
      response,
      PENDING_STEP_COOKIE,
      encodePendingStep(challenge),
      PENDING_MAX_AGE
    )
  } else if (clear) {
    setCookie(response, PENDING_COOKIE, '', 0)
    setCookie(response, PENDING_STEP_COOKIE, '', 0)
  }
}

function encodePendingStep(challenge: AuthChallenge): string {
  const encode = (step: AuthChallenge) =>
    Buffer.from(JSON.stringify(step)).toString('base64url')
  const value = encode(challenge)
  return value.length > MAX_STEP_COOKIE_BYTES &&
    challenge.type === 'mfa_enrollment'
    ? encode({ ...challenge, qrCode: '' })
    : value
}

function setCookie(
  response: Response,
  name: string,
  value: string,
  maxAge: number
): void {
  response.headers.append(
    'set-cookie',
    `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`
  )
}

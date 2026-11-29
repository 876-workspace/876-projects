import { describe, expect, it } from 'vitest'

import { FRESH_TOKEN_SECONDS, shouldReauthenticate } from './reauth'

const NOW = 1_800_000_000

function token(claims: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`
}

describe('shouldReauthenticate', () => {
  const stale = token({ iat: NOW - 3600 })

  it('sends a token Core or the Projects API refused back to sign-in', () => {
    expect(shouldReauthenticate('auth/invalid-token', stale, NOW)).toBe(true)
    expect(shouldReauthenticate('projects/unauthorized', stale, NOW)).toBe(true)
  })

  it('keeps an identity outage an outage', () => {
    for (const code of [
      'projects/identity-unavailable',
      'platform/unavailable',
      'projects/internal-error',
      undefined,
      null,
    ])
      expect(shouldReauthenticate(code, stale, NOW)).toBe(false)
  })

  it('does not loop on a token that was refused right after sign-in', () => {
    const fresh = token({ iat: NOW - 5 })
    expect(shouldReauthenticate('projects/unauthorized', fresh, NOW)).toBe(
      false
    )
    const boundary = token({ iat: NOW - FRESH_TOKEN_SECONDS })
    expect(shouldReauthenticate('projects/unauthorized', boundary, NOW)).toBe(
      true
    )
  })

  it('treats an unreadable or missing token as stale', () => {
    expect(shouldReauthenticate('projects/unauthorized', 'garbage', NOW)).toBe(
      true
    )
    expect(shouldReauthenticate('projects/unauthorized', 'a.!!!.c', NOW)).toBe(
      true
    )
    expect(shouldReauthenticate('auth/invalid-token', null, NOW)).toBe(true)
    expect(
      shouldReauthenticate('auth/invalid-token', token({ iat: 'x' }), NOW)
    ).toBe(true)
  })
})

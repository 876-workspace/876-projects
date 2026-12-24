import { describe, expect, it } from 'vitest'

import {
  isAuthCallbackErrorCode,
  resolveAuthCallbackMessage,
} from './callback-error.js'

describe('resolveAuthCallbackMessage', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['an empty string', ''],
    ['whitespace', '   '],
  ])('returns null for %s so no banner renders', (_name, value) => {
    expect(resolveAuthCallbackMessage(value)).toBeNull()
  })

  it('reads the first value when the parameter repeats', () => {
    expect(resolveAuthCallbackMessage(['auth/oauth-cancelled', 'auth/x'])).toBe(
      'Sign-in was cancelled. Please try again.'
    )
  })

  it('does not echo an unrecognized code back into the page', () => {
    expect(resolveAuthCallbackMessage('<script>alert(1)</script>')).toBe(
      'We could not complete sign-in. Please try again.'
    )
  })

  it('does not echo an unknown auth-namespaced code', () => {
    expect(resolveAuthCallbackMessage('auth/not-a-real-code')).toBe(
      'We could not complete sign-in. Please try again.'
    )
  })
})

describe('isAuthCallbackErrorCode', () => {
  it('rejects an unrelated auth code', () => {
    expect(isAuthCallbackErrorCode('auth/invalid-credentials')).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { SERVICE_AUTH_ERRORS } from './service-auth.js'
import { ERRORS, getError, toAppError } from './helpers.js'
import { assertValidErrorRegistry } from './testing.js'

describe('service authentication error catalog', () => {
  it('defines four safe errors in alphabetical order', () => {
    assertValidErrorRegistry(SERVICE_AUTH_ERRORS, {
      namespace: 'service-auth',
      exactCount: 4,
    })
    expect(Object.keys(SERVICE_AUTH_ERRORS)).toEqual([
      'service-auth/credential-rejected',
      'service-auth/invalid-response',
      'service-auth/not-configured',
      'service-auth/unavailable',
    ])
  })
  it('registers every error and strips HTTP metadata', () => {
    for (const [code, definition] of Object.entries(SERVICE_AUTH_ERRORS)) {
      expect(ERRORS[code as keyof typeof SERVICE_AUTH_ERRORS]).toEqual(
        definition
      )
      expect(toAppError(getError(code))).toEqual({
        code,
        message: definition.message,
      })
    }
  })
})

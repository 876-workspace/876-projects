import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  appErrorSchema,
  storageErrorCodeSchema,
  storageErrorResponseSchema,
} from './common.js'

describe('storageErrorCodeSchema', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects client-only not-configured code', () => {
    expect(
      storageErrorCodeSchema.safeParse('storage/not-configured').success
    ).toBe(false)
  })

  it('rejects unknown codes', () => {
    expect(
      storageErrorCodeSchema.safeParse('storage/unrecognized-error').success
    ).toBe(false)
    expect(
      storageErrorCodeSchema.safeParse('auth/invalid-credentials').success
    ).toBe(false)
  })
})

describe('appErrorSchema', () => {
  it('rejects server-only httpStatus metadata', () => {
    expect(
      appErrorSchema.safeParse({
        code: 'storage/unauthorized',
        message: 'denied',
        httpStatus: 401,
      }).success
    ).toBe(false)
  })

  it('rejects empty message', () => {
    expect(
      appErrorSchema.safeParse({
        code: 'storage/provider-error',
        message: '',
      }).success
    ).toBe(false)
  })
})

describe('storageErrorResponseSchema', () => {
  it('rejects client-only codes from the service envelope', () => {
    expect(
      storageErrorResponseSchema.safeParse({
        error: {
          code: 'storage/not-configured',
          message: 'missing key',
        },
      }).success
    ).toBe(false)
  })

  it('rejects envelopes with httpStatus on the error', () => {
    expect(
      storageErrorResponseSchema.safeParse({
        error: {
          code: 'storage/invalid-request',
          message: 'bad',
          httpStatus: 400,
        },
      }).success
    ).toBe(false)
  })

  it('rejects success-shaped bodies', () => {
    expect(
      storageErrorResponseSchema.safeParse({
        data: { object: 'file' },
        error: null,
      }).success
    ).toBe(false)
  })
})

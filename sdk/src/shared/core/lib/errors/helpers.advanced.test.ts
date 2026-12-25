import { describe, expect, it } from 'vitest'
import { getError, isError, toAppError } from './helpers.js'

describe('helpers - getError fallback routing', () => {
  it('routes app-access/* unknown to app-access/internal-error', () => {
    expect(getError('app-access/weird').code).toBe('app-access/internal-error')
    expect(getError('app-membership/weird').code).toBe(
      'app-access/internal-error'
    )
    expect(getError('app-permission/weird').code).toBe(
      'app-access/internal-error'
    )
    expect(getError('app-role/weird').code).toBe('app-access/internal-error')
  })
  it('unknown prefix without slash goes to auth/unknown-error', () => {
    expect(getError('nope').code).toBe('auth/unknown-error')
    expect(getError('').code).toBe('auth/unknown-error')
    expect(getError('unknown/code').code).toBe('auth/unknown-error')
  })
})

describe('helpers - isError type guard advanced', () => {
  it('rejects arrays and primitives', () => {
    expect(isError([])).toBe(false)
    expect(isError(42)).toBe(false)
    expect(isError(true)).toBe(false)
    expect(isError(() => {})).toBe(false)
  })
  it('rejects plain Error instances', () => {
    expect(isError(new Error('hi'))).toBe(false)
    class CustomError extends Error {
      code = 'x'
      httpStatus = 400
      message = 'hi'
    }
    expect(isError(new CustomError('hi'))).toBe(true)
    // Even if it has fields, Error prototype fails strict shape? Our guard checks object keys, so it would pass if fields present.
    // Verify this edge: an Error with added fields
    const e = new Error('hi') as unknown as Record<string, unknown>
    e.code = 'x'
    e.httpStatus = 400
    expect(isError(e)).toBe(true)
  })
  it('distinguishes missing fields', () => {
    expect(isError({ code: 'x', message: 'y' })).toBe(false)
    expect(
      isError({ code: 'x', httpStatus: 400 } as unknown as Record<
        string,
        unknown
      >)
    ).toBe(false)
    expect(
      isError({ message: 'y', httpStatus: 400 } as unknown as Record<
        string,
        unknown
      >)
    ).toBe(false)
  })
})

describe('helpers - toAppError stripping', () => {
  it('preserves only code and message', () => {
    const err = getError('crm/internal')
    // artificially attach extra fields to verify stripping
    const withExtras = {
      ...err,
      description: 'keep internal',
      param: 'field',
      extra: 'leak',
    } as unknown as Parameters<typeof toAppError>[0]
    const app = toAppError(withExtras)
    expect(app).toEqual({ code: err.code, message: err.message })
    expect(
      ({ ...app } as unknown as Record<string, unknown>).description
    ).toBeUndefined()
    expect(
      ({ ...app } as unknown as Record<string, unknown>).param
    ).toBeUndefined()
    expect(
      ({ ...app } as unknown as Record<string, unknown>).extra
    ).toBeUndefined()
    expect(
      ({ ...app } as unknown as Record<string, unknown>).httpStatus
    ).toBeUndefined()
  })
})

describe('helpers - param and description handling', () => {
  it('attaches param when provided', () => {
    const err = getError('crm/invalid-request', { param: 'email' })
    expect(err.param).toBe('email')
    expect(err.code).toBe('crm/invalid-request')
  })
})

describe('helpers - value vs exception invariants (best-practice)', () => {
  it('service pattern: if(isError(result)) handles tenant failures without try/catch', () => {
    const tenantError = getError('crm/tenant-not-found')
    const handle = (result: unknown) =>
      isError(result) ? `handled:${(result as { code: string }).code}` : 'ok'
    expect(handle(tenantError)).toBe('handled:crm/tenant-not-found')
    expect(handle({ id: 'team_1' })).toBe('ok')
  })
})

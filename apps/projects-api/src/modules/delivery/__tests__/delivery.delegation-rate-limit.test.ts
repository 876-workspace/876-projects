import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  checkDelegationRateLimit,
  DELEGATION_RATE_LIMITS,
  delegationRateLimit,
  resetDelegationRateLimits,
} from '../delivery.delegation-rate-limit.js'

describe('delegation rate limits', () => {
  beforeEach(() => {
    resetDelegationRateLimits()
  })

  it('allows bursts up to the per-operation limit, then denies', () => {
    const now = 1791825000000
    for (let i = 0; i < DELEGATION_RATE_LIMITS.issue; i++)
      expect(checkDelegationRateLimit('org_1', 'issue', now)).toBe(true)
    expect(checkDelegationRateLimit('org_1', 'issue', now)).toBe(false)
  })

  it('isolates tenants and operations and resets each window', () => {
    const now = 1791825000000
    for (let i = 0; i < DELEGATION_RATE_LIMITS.issue; i++)
      checkDelegationRateLimit('org_1', 'issue', now)
    expect(checkDelegationRateLimit('org_1', 'issue', now)).toBe(false)
    expect(checkDelegationRateLimit('org_2', 'issue', now)).toBe(true)
    expect(checkDelegationRateLimit('org_1', 'verify', now)).toBe(true)
    expect(checkDelegationRateLimit('org_1', 'issue', now + 60_000)).toBe(true)
  })

  it('responds 429 through the middleware without calling next', () => {
    const now = 1791825000000
    vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      for (let i = 0; i < DELEGATION_RATE_LIMITS.revoke; i++)
        checkDelegationRateLimit('org_1', 'revoke', now)
      const next = vi.fn()
      const res = { statusCode: 0 } as never
      let status = 0
      const resProxy = new Proxy(res, {
        get: (target, prop) =>
          prop === 'status'
            ? (code: number) => {
                status = code
                return { json: () => undefined }
              }
            : (target as Record<string | symbol, unknown>)[prop],
      })
      delegationRateLimit('revoke')(
        { params: { organizationId: 'org_1' } } as never,
        resProxy as never,
        next
      )
      expect(next).not.toHaveBeenCalled()
      expect(status).toBe(429)
    } finally {
      vi.restoreAllMocks()
    }
  })
})

import { describe, expect, it } from 'vitest'
import { errorCategory, errorRetryable } from './docs-contracts.js'

describe('errorCategory', () => {
  it.each([
    [401, 'acme/session-expired', 'authentication'],
    [403, 'acme/forbidden', 'authorization'],
    [400, 'acme/invalid-request', 'validation'],
    [400, 'acme/rate-limited', 'rate-limit'],
    [404, 'acme/issue-not-found', 'not-found'],
    [409, 'acme/issue-closed', 'conflict'],
    [422, 'acme/invoice-already-paid', 'business-rule'],
    [422, 'acme/invalid-amount', 'validation'],
    [429, 'acme/slow-down', 'rate-limit'],
    [402, 'acme/x', 'payment'],
    [502, 'acme/stripe-failed', 'provider'],
    [503, 'acme/x', 'service-unavailable'],
    [504, 'acme/x', 'timeout'],
    [500, 'acme/x', 'internal'],
    [null, 'acme/card-declined', 'payment'],
    [null, 'acme/upstream-error', 'provider'],
    [null, 'acme/network-down', 'network'],
    [null, 'acme/something', 'unknown'],
  ] as const)('%s %s is %s', (status, code, category) => {
    expect(errorCategory(status, code)).toBe(category)
  })
})

describe('errorRetryable', () => {
  it('prefers what the source says, then the status', () => {
    expect(errorRetryable(404, true)).toBe(true)
    expect(errorRetryable(429, null)).toBe(true)
    expect(errorRetryable(404, null)).toBe(false)
    expect(errorRetryable(500, null)).toBeNull()
    expect(errorRetryable(null, null)).toBeNull()
  })
})

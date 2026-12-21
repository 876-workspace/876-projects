import { afterEach, describe, expect, it } from 'vitest'
import { claimEnforcement, claimRefusalsEnabled } from './issue-claim.enforcement.js'

const original = process.env.ISSUE_CLAIMS_ENFORCEMENT

afterEach(() => {
  if (original === undefined) delete process.env.ISSUE_CLAIMS_ENFORCEMENT
  else process.env.ISSUE_CLAIMS_ENFORCEMENT = original
})

describe('claimEnforcement', () => {
  it.each([
    ['off', 'off'],
    ['OFF', 'off'],
    ['  Off  ', 'off'],
    ['on', 'on'],
    ['', 'on'],
    ['disabled', 'on'],
    ['false', 'on'],
    [undefined, 'on'],
  ] as const)('maps %j to %s', (value, expected) => {
    expect(claimEnforcement(value)).toBe(expected)
  })

  it('reads ISSUE_CLAIMS_ENFORCEMENT from the environment', () => {
    delete process.env.ISSUE_CLAIMS_ENFORCEMENT
    expect(claimRefusalsEnabled()).toBe(true)
    process.env.ISSUE_CLAIMS_ENFORCEMENT = 'off'
    expect(claimRefusalsEnabled()).toBe(false)
    process.env.ISSUE_CLAIMS_ENFORCEMENT = 'on'
    expect(claimRefusalsEnabled()).toBe(true)
  })
})

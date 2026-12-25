import { afterEach, describe, expect, it } from 'vitest'
import { claimEnforcement } from './issue-claim.enforcement.js'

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
})

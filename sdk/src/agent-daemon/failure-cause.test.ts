import { describe, expect, it } from 'vitest'

import {
  describeFailureCause,
  isAccountRefusal,
  lastErrorLines,
} from './failure-cause.js'

describe('describeFailureCause', () => {
  it.each([
    ['Error: Your payment is past due. Update billing.', 'billing', 'Account subscription refused (billing)'],
    ['--dangerously-skip-permissions cannot be used with root/sudo privileges', 'root', 'Root launch refused (set rootSandbox)'],
    ['You have hit your usage limit', 'quota', 'Out of quota'],
    ['429 Too Many Requests', 'quota', 'Out of quota'],
  ])('names %s', (output, kind, text) => {
    expect(describeFailureCause(`noise\n${output}\n`)).toEqual({ kind, text })
  })

  it('uses the last non-empty line for an unknown error', () => {
    expect(describeFailureCause('a\nboom: disk exploded\n\n')).toEqual({
      kind: 'unknown',
      text: 'boom: disk exploded',
    })
  })

  it('is unknown without output', () => {
    expect(describeFailureCause(null)).toEqual({ kind: 'unknown', text: 'unknown' })
  })

  it('keeps at most 5 lines and 500 characters', () => {
    const many = Array.from({ length: 9 }, (_, i) => `line ${i}`).join('\n')
    expect(lastErrorLines(many).split('\n')).toHaveLength(5)
    expect(lastErrorLines('x'.repeat(900))).toHaveLength(500)
  })

  it('treats billing and auth as account refusals', () => {
    expect(isAccountRefusal('billing')).toBe(true)
    expect(isAccountRefusal('auth')).toBe(true)
    expect(isAccountRefusal('quota')).toBe(false)
  })
})

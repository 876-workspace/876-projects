import { describe, expect, it } from 'vitest'

import {
  GENERIC_FAILURE_MESSAGES,
  HARNESS_FAILURE_MESSAGES,
  failureMessageMatcher,
} from './harnesses/failure-messages.js'

const groups: [string, typeof GENERIC_FAILURE_MESSAGES][] = [
  ['generic', GENERIC_FAILURE_MESSAGES],
  ...Object.entries(HARNESS_FAILURE_MESSAGES).map(
    ([id, list]) =>
      [id, [...GENERIC_FAILURE_MESSAGES, ...(list ?? [])]] as [
        string,
        typeof GENERIC_FAILURE_MESSAGES,
      ]
  ),
]

describe('harness failure messages', () => {
  for (const [name, list] of groups) {
    describe(name, () => {
      it('gives every entry an example that matches its own pattern', () => {
        for (const entry of list) {
          expect(entry.examples.length).toBeGreaterThan(0)
          for (const example of entry.examples)
            expect(new RegExp(entry.pattern, 'i').test(example), example).toBe(true)
        }
      })

      it('keeps an example from matching a pattern of another kind', () => {
        for (const entry of list)
          for (const other of list.filter((o) => o.kind !== entry.kind))
            for (const example of entry.examples)
              expect(
                new RegExp(other.pattern, 'i').test(example),
                `${entry.kind} example "${example}" matches ${other.kind} pattern ${other.pattern}`
              ).toBe(false)
      })
    })
  }

  it('matches by kind for one harness and for all harnesses', () => {
    const codex = failureMessageMatcher('codex')
    expect(codex.matching(['quota']).test('usage_limit_reached')).toBe(true)
    expect(failureMessageMatcher('claude').matching(['quota']).test('usage_limit_reached')).toBe(false)
    expect(failureMessageMatcher().matching(['quota']).test('usage_limit_reached')).toBe(true)
    expect(failureMessageMatcher('unknown').matching(['auth']).test('Not logged in')).toBe(true)
  })
})

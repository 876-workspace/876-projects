import { describe, expect, it } from 'vitest'
import { docsReadiness } from './docs-readiness.js'

describe('docsReadiness', () => {
  it.each([
    ['stub', true, 'missing'],
    [null, true, 'missing'],
    ['draft', false, 'missing'],
    ['stale', true, 'needs-update'],
    ['draft', true, 'current'],
    ['verified', true, 'current'],
  ] as const)(
    'classifies %s with published content %s as %s',
    (unitStatus, hasPublishedContent, expected) => {
      expect(
        docsReadiness({
          unitStatus,
          hasPublishedContent,
          awaitingApproval: false,
        })
      ).toBe(expected)
    }
  )
  it.each([null, 'stub', 'stale', 'draft', 'verified'])(
    'approval overrides %s even without published content',
    (unitStatus) => {
      expect(
        docsReadiness({
          unitStatus,
          hasPublishedContent: false,
          awaitingApproval: true,
        })
      ).toBe('awaiting-approval')
    }
  )
})

import { describe, expect, it } from 'vitest'
import {
  executionReviewSubmitFindingSchema,
  executionReviewSubmitSchema,
  findingCategorySchema,
  findingEvidenceSchema,
  findingSeveritySchema,
} from './reviews.js'

describe('reviews SDK contracts', () => {
  it('rejects unknown category, severity or evidence kind; defaults apply', () => {
    // 8. SDK schema: unknown category, severity or evidence kind is rejected; defaults apply.
    expect(findingCategorySchema.safeParse('not-a-category').success).toBe(
      false
    )
    expect(findingSeveritySchema.safeParse('ultra-critical').success).toBe(
      false
    )
    expect(
      findingEvidenceSchema.safeParse({ kind: 'unknown_kind', data: 'foo' })
        .success
    ).toBe(false)

    // Defaults in submit finding
    const parsedFinding = executionReviewSubmitFindingSchema.parse({
      title: 'Fix issue',
      category: 'missing-test',
      severity: 'minor',
    })
    expect(parsedFinding.description).toBe('')
    expect(parsedFinding.cause).toBe('unknown')
    expect(parsedFinding.attribution).toBe('unknown')
    expect(parsedFinding.evidence).toEqual([])

    // Defaults in submit schema
    const parsedSubmit = executionReviewSubmitSchema.parse({
      execution: 'agex_123',
      verdict: 'accepted',
    })
    expect(parsedSubmit.summary).toBe('')
    expect(parsedSubmit.criteria).toEqual([])
    expect(parsedSubmit.verificationIds).toEqual([])
    expect(parsedSubmit.findings).toEqual([])
    expect(parsedSubmit.reviewedRevision).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import {
  createCorrectionSchema,
  diffEvidenceSchema,
  executionReviewSchema,
  executionReviewSubmitFindingSchema,
  executionReviewSubmitSchema,
  fileEvidenceSchema,
  findingCategorySchema,
  findingEvidenceSchema,
  findingSeveritySchema,
  reportWorkClassificationSchema,
  reviewFindingSchema,
  updateFindingSchema,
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

  it('evidence round trip: a finding with file evidence, diff evidence and requirement returns all three items unchanged; finding with no revision omits revision key', () => {
    // 9. Evidence round trip: a finding with file evidence (path, lines, revision), diff evidence and a requirement returns all three items unchanged; a finding with no revision returns evidence without any revision key (unknown stays unknown, nothing is filled in).
    const fileWithRev = fileEvidenceSchema.parse({
      kind: 'file',
      path: 'src/lib/calc.ts',
      startLine: 10,
      endLine: 25,
      revision: 'abc1234',
    })
    expect(fileWithRev).toEqual({
      kind: 'file',
      path: 'src/lib/calc.ts',
      startLine: 10,
      endLine: 25,
      revision: 'abc1234',
    })

    const diffEv = diffEvidenceSchema.parse({
      kind: 'diff',
      baseRevision: 'v1.0.0',
      headRevision: 'v1.1.0',
      path: 'src/lib/calc.ts',
    })
    expect(diffEv).toEqual({
      kind: 'diff',
      baseRevision: 'v1.0.0',
      headRevision: 'v1.1.0',
      path: 'src/lib/calc.ts',
    })

    const fileWithoutRev = fileEvidenceSchema.parse({
      kind: 'file',
      path: 'src/lib/no-rev.ts',
    })
    expect(fileWithoutRev).toEqual({
      kind: 'file',
      path: 'src/lib/no-rev.ts',
    })
    expect('revision' in fileWithoutRev).toBe(false)

    // Stored finding round-trip
    const storedFinding = reviewFindingSchema.parse({
      id: 'rfind_1',
      tenantId: 'prjten_1',
      reviewId: 'exrev_1',
      executionId: 'agex_1',
      position: 0,
      label: 'F01',
      title: 'Missing edge cases',
      category: 'missing-test',
      severity: 'minor',
      evidence: [
        fileWithRev,
        diffEv,
        { kind: 'criterion', text: 'Must handle null inputs' },
      ],
      requirement: 'Must handle null inputs',
      createdAt: 1700000000,
      updatedAt: 1700000000,
    })

    expect(storedFinding.evidence).toHaveLength(3)
    expect(storedFinding.evidence[0]).toEqual(fileWithRev)
    expect(storedFinding.evidence[1]).toEqual(diffEv)
    expect(storedFinding.evidence[2]).toEqual({
      kind: 'criterion',
      text: 'Must handle null inputs',
    })
    expect(storedFinding.requirement).toBe('Must handle null inputs')
  })

  it('reviewedRevision omitted → stored null and returned null', () => {
    // 10. reviewedRevision omitted → stored null and returned null.
    const review = executionReviewSchema.parse({
      id: 'exrev_1',
      tenantId: 'prjten_1',
      executionId: 'agex_1',
      verdict: 'accepted',
      createdAt: 1700000000,
    })
    expect(review.reviewedRevision).toBeNull()
  })

  it('validates createCorrection, updateFinding and reportWorkClassification schemas', () => {
    const corr = createCorrectionSchema.parse({
      issueId: 'iss_1',
      title: 'Fix F1',
      findingIds: ['rfind_1'],
    })
    expect(corr.description).toBe('')

    const upd = updateFindingSchema.parse({
      status: 'dismissed',
      note: 'Out of scope',
      dismissReason: 'out_of_scope',
    })
    expect(upd.status).toBe('dismissed')
    expect(upd.dismissReason).toBe('out_of_scope')

    const work = reportWorkClassificationSchema.parse({
      work: 'corrective',
      executionId: 'agex_2',
      role: 'implementer',
      model: {
        modelKey: 'claude-sonnet-4-5',
        harnessKey: 'claude-code',
        reasoningEffort: 'high',
      },
      correctionTaskId: 'itask_1',
      findingIds: ['rfind_1'],
      sourceExecutionIds: ['agex_1'],
      briefId: 'impbrf_1',
    })
    expect(work.work).toBe('corrective')
  })
})

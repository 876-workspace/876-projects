import { describe, expect, it } from 'vitest'
import { computeMergeReadiness } from '../code.readiness.js'
import {
  combineVerification,
  deriveVerification,
} from '../code.verification.js'

const v = (status: string, provenance: string | null = 'manual') => ({
  status,
  provenance,
})

describe('deriveVerification', () => {
  it('is not_required unless the project requires it', () => {
    expect(
      deriveVerification({
        required: false,
        criteria: ['failed'],
        verifications: [],
      })
    ).toBe('not_required')
  })
  it('derives from acceptance criteria', () => {
    const d = (criteria: string[]) =>
      deriveVerification({ required: true, criteria, verifications: [] })
    expect(d(['passed', 'passed'])).toBe('passed')
    expect(d(['passed', 'waived'])).toBe('passed')
    expect(d(['passed', 'pending'])).toBe('pending')
    expect(d(['passed', 'failed'])).toBe('failed')
  })
  it('falls back to Verification rows on Runs when there are no criteria', () => {
    const d = (verifications: ReturnType<typeof v>[]) =>
      deriveVerification({ required: true, criteria: [], verifications })
    expect(d([])).toBe('pending')
    expect(d([v('passed')])).toBe('passed')
    expect(d([v('passed'), v('failed')])).toBe('failed')
    expect(d([v('passed'), v('pending')])).toBe('pending')
  })
  it('runtime telemetry cannot satisfy it', () => {
    expect(
      deriveVerification({
        required: true,
        criteria: [],
        verifications: [v('passed', 'otlp')],
      })
    ).toBe('pending')
  })
  it('rex runtime facts cannot pass or fail it', () => {
    const d = (verifications: ReturnType<typeof v>[]) =>
      deriveVerification({ required: true, criteria: [], verifications })
    expect(d([v('passed', 'rex')])).toBe('pending')
    expect(d([v('failed', 'rex')])).toBe('pending')
    expect(d([v('passed', 'manual'), v('failed', 'rex')])).toBe('passed')
  })
  it('combines linked Issues, worst first', () => {
    expect(combineVerification(['passed', 'pending'])).toBe('pending')
    expect(combineVerification(['passed', 'failed'])).toBe('failed')
    expect(combineVerification(['not_required'])).toBe('not_required')
  })
})

describe('GitHub approval is not 876 verification', () => {
  it('APPROVED and passing checks alone leave a verification-required PR blocked', () => {
    const sha = 'a'.repeat(40)
    const verification = deriveVerification({
      required: true,
      criteria: ['pending'],
      verifications: [],
    })
    const readiness = computeMergeReadiness({
      state: 'open',
      draft: false,
      headSha: sha,
      mergeableState: 'clean',
      reviewState: 'APPROVED',
      reviewers: [
        { login: 'ada', kind: 'user', bot: false, state: 'APPROVED' },
      ],
      checksState: 'PASSING',
      checks: { total: 3, pending: 0, failed: 0, headSha: sha, unresolved: [] },
      verification: { state: verification },
    })
    expect(verification).toBe('pending')
    expect(readiness.state).toBe('blocked')
    expect(readiness.blockers.map((b) => b.code)).toEqual([
      'verification-pending',
    ])
  })
})

describe('GitHub check evidence', () => {
  it('external evidence never satisfies deriveVerification', () => {
    const passedExternal = [{ status: 'passed', provenance: 'external' }]
    expect(
      deriveVerification({
        required: true,
        criteria: [],
        verifications: passedExternal,
      })
    ).toBe('pending')
    expect(
      deriveVerification({
        required: true,
        criteria: [],
        verifications: [{ status: 'failed', provenance: 'external' }],
      })
    ).toBe('pending')
  })
  it('keys evidence by run and head sha', async () => {
    const { checkEvidenceId } = await import('../code.check-evidence.js')
    expect(checkEvidenceId('run_1', 'a'.repeat(40))).toBe(
      checkEvidenceId('run_1', 'a'.repeat(40))
    )
    expect(checkEvidenceId('run_1', 'a'.repeat(40))).not.toBe(
      checkEvidenceId('run_1', 'b'.repeat(40))
    )
  })
})

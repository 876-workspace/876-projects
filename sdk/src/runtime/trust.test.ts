import { describe, expect, it } from 'vitest'
import {
  assertSemanticGateProvenance,
  evidenceProvenanceSchema,
} from './trust.js'

describe('evidence trust tiers', () => {
  it('rejects runtime-only provenance at semantic gates', () => {
    expect(assertSemanticGateProvenance('otlp')).toEqual({
      ok: false,
      reason: 'runtime-only-provenance',
    })
    expect(assertSemanticGateProvenance('manual')).toEqual({ ok: true })
    expect(assertSemanticGateProvenance(null)).toEqual({ ok: true })
    expect(assertSemanticGateProvenance(undefined)).toEqual({ ok: true })
  })
})

describe('external evidence', () => {
  it('is labelled as GitHub evidence and not writable through the schema', async () => {
    const t = await import('./trust')
    expect(t.describeEvidenceProvenance('external')).toBe('GitHub evidence')
    expect(t.describeEvidenceProvenance('manual')).toBeNull()
    expect(t.evidenceProvenanceSchema.safeParse('external').success).toBe(false)
  })
})

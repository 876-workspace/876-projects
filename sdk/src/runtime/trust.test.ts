import { describe, expect, it } from 'vitest'
import {
  assertSemanticGateProvenance,
  evidenceProvenanceSchema,
  isRuntimeOnlyProvenance,
} from './trust.js'

describe('evidence trust tiers', () => {
  it('classifies runtime-only and semantic-capable provenances', () => {
    for (const provenance of [
      'otlp',
      'hook',
      'native-log',
      'log',
      'plugin',
      'process',
      't3',
    ])
      expect(isRuntimeOnlyProvenance(provenance)).toBe(true)
    for (const provenance of ['manual', 'mcp', 'derived', 'import', null])
      expect(isRuntimeOnlyProvenance(provenance)).toBe(false)
  })

  it('rejects runtime-only provenance at semantic gates', () => {
    expect(assertSemanticGateProvenance('otlp')).toEqual({
      ok: false,
      reason: 'runtime-only-provenance',
    })
    expect(assertSemanticGateProvenance('manual')).toEqual({ ok: true })
    expect(assertSemanticGateProvenance(null)).toEqual({ ok: true })
    expect(assertSemanticGateProvenance(undefined)).toEqual({ ok: true })
  })

  it('validates the provenance vocabulary', () => {
    expect(evidenceProvenanceSchema.parse('hook')).toBe('hook')
    expect(() => evidenceProvenanceSchema.parse('vibes')).toThrow()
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

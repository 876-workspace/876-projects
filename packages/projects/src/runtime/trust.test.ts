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

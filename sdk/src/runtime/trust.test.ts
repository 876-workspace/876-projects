import { describe, expect, it } from 'vitest'
import {
  assertSemanticGateProvenance,
  evidenceProvenanceSchema,
  isRuntimeOnlyProvenance,
  runtimeOnlyProvenanceSchema,
  semanticCapableProvenanceSchema,
} from './trust.js'
import { runtimeEventSourceSchema } from './envelope.js'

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
      'rex',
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

  it('keeps rex runtime-only: it cannot pass any semantic gate', () => {
    expect(runtimeOnlyProvenanceSchema.options).toContain('rex')
    expect(semanticCapableProvenanceSchema.options).not.toContain('rex')
    expect(isRuntimeOnlyProvenance('rex')).toBe(true)
    // The same gate guards acceptance criteria, verification pass and fail,
    // review approval, Task completion and Run completion.
    expect(assertSemanticGateProvenance('rex')).toEqual({
      ok: false,
      reason: 'runtime-only-provenance',
    })
    expect(evidenceProvenanceSchema.parse('rex')).toBe('rex')
    expect(runtimeEventSourceSchema.parse('rex')).toBe('rex')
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

import { describe, expect, it } from 'vitest'

import { scoreShadowCase } from '../docs.evaluation.js'
import {
  SHADOW_CORPUS,
  SHADOW_SEED_GRAPH,
  validateShadowCorpus,
} from '../docs.shadow-corpus.js'

describe('shadow corpus', () => {
  it('is well-formed with the canonical fixture and full category coverage', () => {
    const corpus = validateShadowCorpus()
    expect(corpus.errors).toEqual([])
    expect(corpus.cases).toBeGreaterThanOrEqual(20)
    const ids = SHADOW_CORPUS.map((entry) => entry.id)
    expect(ids).toContain('pr-865-canonical')
    const categories = new Set(SHADOW_CORPUS.map((entry) => entry.category))
    expect([...categories].sort()).toEqual([
      'behavioral',
      'binding',
      'canonical',
      'contract',
      'no-impact',
      'unmapped',
    ])
  })

  it('seeds one binding per contract type the corpus moves', () => {
    const fingerprinted = SHADOW_SEED_GRAPH.filter(
      (seed) => seed.fingerprintType !== null
    ).map((seed) => seed.fingerprintType)
    for (const type of [
      'openapi-operation',
      'sdk-signature',
      'mcp-tool',
      'cli-command',
      'config-schema',
      'data-model',
      'event-payload',
    ]) {
      expect(fingerprinted).toContain(type)
    }
  })

  it('keeps contract cases aligned with seeded fingerprints', () => {
    const stored = new Map(
      SHADOW_SEED_GRAPH.filter((seed) => seed.fingerprint !== null).map(
        (seed) => [seed.fingerprintType, seed.fingerprint]
      )
    )
    for (const entry of SHADOW_CORPUS) {
      for (const contract of entry.contracts) {
        expect(
          stored.has(contract.type),
          `${entry.id} references an unseeded contract type`
        ).toBe(true)
        if (entry.id === 'unchanged-contract') {
          expect(contract.fingerprint).toBe(stored.get(contract.type))
        } else {
          expect(contract.fingerprint).not.toBe(stored.get(contract.type))
        }
      }
    }
  })

  it('keeps Plans and delivery-only records outside software Docs impact', () => {
    const cases = new Map(SHADOW_CORPUS.map((entry) => [entry.id, entry]))
    for (const id of [
      'plan-only',
      'report-only',
      'delivery-metadata-only',
      'task-only',
      'handoff-only',
    ]) {
      expect(cases.get(id)).toMatchObject({
        category: 'no-impact',
        changedPaths: [],
        contracts: [],
        behavioralHints: [],
        expect: { impact: 'none', maxObligations: 0 },
      })
    }
  })
})

describe('scoreShadowCase', () => {
  it('passes matching obligations, flags, and silence', () => {
    expect(
      scoreShadowCase(
        {
          impact: 'obligations',
          tiers: [1],
          minObligations: 1,
          maxObligations: 1,
        },
        { obligations: 1, tiers: [1], unmapped: 0, flags: [] }
      ).pass
    ).toBe(true)
    expect(
      scoreShadowCase(
        { impact: 'flags' },
        { obligations: 0, tiers: [], unmapped: 0, flags: ['new-feature'] }
      ).pass
    ).toBe(true)
    expect(
      scoreShadowCase(
        { impact: 'none' },
        { obligations: 0, tiers: [], unmapped: 0, flags: [] }
      ).pass
    ).toBe(true)
  })

  it('fails missed impact, noise, tier gaps, and count drift', () => {
    expect(
      scoreShadowCase(
        { impact: 'obligations' },
        { obligations: 0, tiers: [], unmapped: 0, flags: [] }
      ).pass
    ).toBe(false)
    expect(
      scoreShadowCase(
        { impact: 'none' },
        { obligations: 1, tiers: [2], unmapped: 0, flags: [] }
      ).pass
    ).toBe(false)
    expect(
      scoreShadowCase(
        { impact: 'obligations', tiers: [1, 2] },
        { obligations: 1, tiers: [1], unmapped: 0, flags: [] }
      ).pass
    ).toBe(false)
    expect(
      scoreShadowCase(
        { impact: 'obligations', maxObligations: 1 },
        { obligations: 2, tiers: [2], unmapped: 0, flags: [] }
      ).pass
    ).toBe(false)
  })
})

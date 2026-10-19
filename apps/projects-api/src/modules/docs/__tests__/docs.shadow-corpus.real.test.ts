import { describe, expect, it } from 'vitest'

import { SHADOW_SEED_GRAPH } from '../docs.shadow-corpus.js'
import {
  REAL_PR_CORPUS,
  validateRealPRCorpus,
} from '../docs.shadow-corpus.real.js'

const EXPECTED_PRS = [
  851, 852, 853, 854, 855, 856, 857, 858, 859, 865, 866, 867, 868, 869, 870,
  871, 872, 873, 874, 875, 876,
]

function seedMatches(path: string): string[] {
  return SHADOW_SEED_GRAPH.filter(
    (seed) => path === seed.locator || path.startsWith(`${seed.locator}/`)
  )
    .sort((a, b) => b.locator.length - a.locator.length)
    .map((seed) => seed.entityKey)
}

describe('real-PR replay corpus', () => {
  it('is well-formed with exact merged-PR provenance', () => {
    const corpus = validateRealPRCorpus()
    expect(corpus.errors).toEqual([])
    expect(corpus.cases).toBe(EXPECTED_PRS.length)
    expect(REAL_PR_CORPUS.map((entry) => entry.provenance.pr).sort()).toEqual(
      EXPECTED_PRS
    )
    for (const entry of REAL_PR_CORPUS) {
      expect(entry.id).toBe(`real-pr-${entry.provenance.pr}`)
      expect(entry.provenance.fileCount).toBe(entry.changedPaths.length)
      // Path-only replay: contracts, hints, and flags stay synthetic-only.
      expect(entry.contracts).toEqual([])
      expect(entry.behavioralHints).toEqual([])
      expect(entry.newFeature).toBeUndefined()
      expect(entry.behaviorChange).toBeUndefined()
    }
  })

  it('records the reviewed base/head/merge revisions for PR #865', () => {
    const canonical = REAL_PR_CORPUS.find(
      (entry) => entry.provenance.pr === 865
    )!
    expect(canonical.provenance).toMatchObject({
      title: 'feat(live-admission): enforce observed Live admission',
      mergedAt: '2026-10-16T12:37:53Z',
      baseRevision: '10e15bd2c9c20423d49157a3c3989e51566dd85a',
      headRevision: '5c2e7386c0dea4a1d48b886569b95c4acb18fc6e',
      mergeRevision: 'a045e7a28828a0f6d08be3bb8a401ea117b892c2',
      fileCount: 173,
    })
    expect(canonical.expect).toMatchObject({
      impact: 'obligations',
      tiers: [2],
      minObligations: 5,
      maxObligations: 5,
    })
  })

  it('keeps reviewed expectations aligned with the seed graph', () => {
    for (const entry of REAL_PR_CORPUS) {
      const entities = new Set<string>()
      let unmapped = 0
      for (const path of entry.changedPaths) {
        const [deepest] = seedMatches(path)
        if (deepest) entities.add(deepest)
        else unmapped += 1
      }
      if (entities.size > 0) {
        expect(entry.expect.impact).toBe('obligations')
        expect(entry.expect.tiers).toEqual([2])
        expect(entry.expect.minObligations).toBe(entities.size)
        expect(entry.expect.maxObligations).toBe(entities.size)
        if (unmapped > 0) expect(entry.expect.minUnmapped).toBe(unmapped)
        else expect(entry.expect.minUnmapped).toBeUndefined()
      } else {
        expect(entry.expect.impact).toBe('none')
        expect(entry.expect.minUnmapped).toBe(unmapped)
      }
    }
  })

  it('covers both backend impact and UI-only silence', () => {
    const impacts = REAL_PR_CORPUS.filter(
      (entry) => entry.expect.impact === 'obligations'
    )
    const silent = REAL_PR_CORPUS.filter(
      (entry) => entry.expect.impact === 'none'
    )
    expect(impacts.length).toBeGreaterThan(0)
    expect(silent.length).toBeGreaterThan(0)
    expect(impacts.length + silent.length).toBe(REAL_PR_CORPUS.length)
    // Single-file backend change stays a single Tier 2 obligation.
    expect(
      REAL_PR_CORPUS.find((entry) => entry.provenance.pr === 851)?.expect
    ).toMatchObject({ impact: 'obligations', minObligations: 1 })
    // UI-only changes resolve as unmapped silence against the seed graph,
    // which holds no apps/projects binding.
    expect(
      REAL_PR_CORPUS.find((entry) => entry.provenance.pr === 874)?.expect
    ).toMatchObject({ impact: 'none', minUnmapped: 2 })
  })
})

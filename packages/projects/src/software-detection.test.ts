import { describe, expect, it } from 'vitest'
import {
  archetypesForCapabilities,
  detectSoftware,
  isSemanticEntityName,
} from './software-detection'
import { composeCategoryGroups } from './docs-archetypes'

describe('composable software detection', () => {
  it('composes a Next/Express/worker/Prisma hybrid without one dominant project type', () => {
    const result = detectSoftware({
      manifests: [
        {
          path: 'package.json',
          language: 'TypeScript',
          dependencies: [
            'next',
            'react',
            'express',
            'bullmq',
            '@prisma/client',
          ],
        },
      ],
      encounteredPaths: ['api/openapi.yaml', 'src/http/errors.ts'],
    })
    expect(result.capabilities.map((item) => item.capability)).toEqual(
      expect.arrayContaining([
        'web-ui',
        'http-api',
        'server',
        'worker',
        'queue',
        'relational-database',
      ])
    )
    expect(
      result.capabilities.every(
        (item) =>
          item.trust === 'client-observed' &&
          item.detectorVersion === '1' &&
          item.evidence.length
      )
    ).toBe(true)
    expect(result.entitySuggestions).toEqual([])
    expect(result.referenceSources.map((item) => item.collector)).toEqual([
      'openapi',
      '876-error-registry',
    ])
    const groups = composeCategoryGroups(
      archetypesForCapabilities([
        ...result.capabilities.map((item) => item.capability),
        'sdk',
      ])
    )
    expect(groups).toEqual(
      expect.arrayContaining([
        'Start here',
        'API reference',
        'Operations',
        'Quickstart',
      ])
    )
    expect(new Set(groups).size).toBe(groups.length)
  })
  it('supports independent detectors and refuses duplicate identities', () => {
    const detector = {
      key: 'fixture',
      version: '1',
      detect: () => ({
        capabilities: [],
        entitySuggestions: [],
        bindingSuggestions: [],
        referenceSources: [],
      }),
    }
    expect(
      detectSoftware({ manifests: [], encounteredPaths: [] }, [detector])
    ).toEqual(detector.detect())
    expect(() =>
      detectSoftware({ manifests: [], encounteredPaths: [] }, [
        detector,
        detector,
      ])
    ).toThrow('Duplicate detector')
  })
  it('keeps path-derived junk out of semantic suggestions', () => {
    for (const name of [
      'utils',
      'middleware',
      'components',
      'auth.ts',
      'billing/fees',
      'helpers',
    ])
      expect(isSemanticEntityName(name)).toBe(false)
    for (const name of ['Late Fees', 'Authentication', 'Invoice Lifecycle'])
      expect(isSemanticEntityName(name)).toBe(true)
  })
  it('observes SDK and CLI exports and counts rejected structural suggestions', () => {
    const result = detectSoftware({
      manifests: [
        {
          path: 'package.json',
          dependencies: [],
          language: 'TypeScript',
          publicExports: ['.', './client'],
          binNames: ['billing'],
        },
      ],
      encounteredPaths: [],
    })
    expect(result.capabilities.map((item) => item.capability)).toEqual([
      'sdk',
      'library',
      'cli',
    ])
    const suggestion = {
      source: 'src',
      confidence: 'low' as const,
      trust: 'agent-attested' as const,
      evidence: ['Folder name only'],
      detector: 'fixture',
      detectorVersion: '1',
    }
    const observed = detectSoftware({ manifests: [], encounteredPaths: [] }, [
      {
        key: 'fixture',
        version: '1',
        detect: () => ({
          capabilities: [],
          bindingSuggestions: [],
          referenceSources: [],
          entitySuggestions: [
            { ...suggestion, name: 'utils' },
            { ...suggestion, name: 'Late Fees' },
          ],
        }),
      },
    ])
    expect(observed.rejectedSuggestions).toBe(1)
    expect(observed.entitySuggestions.map((item) => item.name)).toEqual([
      'Late Fees',
    ])
  })
})

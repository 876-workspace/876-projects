import { describe, expect, it } from 'vitest'
import {
  CATALOG_SOURCE_PRIORITIES,
  catalogSourcePriority,
  mergeCatalogEntity,
} from '../ai-catalog.merge.js'

const NOW = 1796500000n

describe('AI catalog source precedence (D06)', () => {
  it('orders manual > provider-api > harness > models-dev > aggregator > openrouter > huggingface > seed > runtime', () => {
    expect(CATALOG_SOURCE_PRIORITIES.manual).toBe(1000)
    expect(CATALOG_SOURCE_PRIORITIES['models-dev']).toBe(750)
    expect(CATALOG_SOURCE_PRIORITIES.openrouter).toBe(650)
    expect(CATALOG_SOURCE_PRIORITIES.huggingface).toBe(600)
    expect(CATALOG_SOURCE_PRIORITIES.seed).toBe(500)
    expect(CATALOG_SOURCE_PRIORITIES.runtime).toBe(100)

    expect(catalogSourcePriority('models-dev')).toBe(750)
    expect(catalogSourcePriority('openrouter')).toBe(650)
    expect(catalogSourcePriority('huggingface')).toBe(600)
    expect(catalogSourcePriority('unknown-future-aggregator')).toBe(700)
  })

  it('prevents seed from overwriting models-dev values', () => {
    const existing = {
      id: 'aimod_1',
      key: 'claude-sonnet-5-5',
      name: 'Claude Sonnet 5.5',
      contextWindow: 1000000,
      sourceKey: 'models-dev',
      createdAt: NOW,
      updatedAt: NOW,
    }
    const incoming = {
      ...existing,
      name: 'Old Seed Name',
      contextWindow: 200000,
      sourceKey: 'seed',
      updatedAt: NOW + 10n,
    }

    const merged = mergeCatalogEntity({
      existing,
      incoming,
      existingSource: 'models-dev',
      incomingSource: 'seed',
    })

    expect(merged.result).toBe('skipped-by-precedence')
    expect(merged.data.name).toBe('Claude Sonnet 5.5')
    expect(merged.data.contextWindow).toBe(1000000)
    expect(merged.data.sourceKey).toBe('models-dev')
  })

  it('prevents models-dev from overwriting manual non-empty fields', () => {
    const existing = {
      id: 'aimod_2',
      key: 'claude-sonnet-5-5',
      name: 'Curated Claude Sonnet 5.5',
      description: 'Manually written note',
      knowledgeCutoff: null as string | null,
      sourceKey: 'manual',
      createdAt: NOW,
      updatedAt: NOW,
    }
    const incoming = {
      ...existing,
      name: 'Claude Sonnet 5.5',
      description: 'Upstream description',
      knowledgeCutoff: '2026-06',
      sourceKey: 'models-dev',
      updatedAt: NOW + 10n,
    }

    const merged = mergeCatalogEntity({
      existing,
      incoming,
      existingSource: 'manual',
      incomingSource: 'models-dev',
    })

    // Keeps manual non-empty fields and sourceKey, while allowing empty fields to fill
    expect(merged.data.name).toBe('Curated Claude Sonnet 5.5')
    expect(merged.data.description).toBe('Manually written note')
    expect(merged.data.sourceKey).toBe('manual')
    expect(merged.data.knowledgeCutoff).toBe('2026-06')
  })

  it('allows models-dev to adopt a seed-owned row in place', () => {
    const existing = {
      id: 'aimod_3',
      key: 'gpt-6.2-sol',
      name: 'GPT-6.2 Sol (seed)',
      contextWindow: 500000,
      sourceKey: 'seed',
      createdAt: NOW,
      updatedAt: NOW,
    }
    const incoming = {
      ...existing,
      name: 'GPT-6.2 Sol',
      contextWindow: 1050000,
      sourceKey: 'models-dev',
      updatedAt: NOW + 10n,
    }

    const merged = mergeCatalogEntity({
      existing,
      incoming,
      existingSource: 'seed',
      incomingSource: 'models-dev',
    })

    expect(merged.result).toBe('updated')
    expect(merged.data.id).toBe('aimod_3')
    expect(merged.data.name).toBe('GPT-6.2 Sol')
    expect(merged.data.contextWindow).toBe(1050000)
    expect(merged.data.sourceKey).toBe('models-dev')
  })

  it('fills an empty brand icon key, keeps a manual icon key, and leaves null when unmapped', () => {
    // 1. Mapped icon fills an empty row (both new and existing with null)
    const createdOrg = mergeCatalogEntity({
      existing: null,
      incoming: {
        id: 'aiorg_1',
        key: 'anthropic',
        logoKey: 'organizations/anthropic' as string | null,
        sourceKey: 'models-dev',
        createdAt: NOW,
        updatedAt: NOW,
      },
      incomingSource: 'models-dev',
    })
    expect(createdOrg.result).toBe('created')
    expect(createdOrg.data.logoKey).toBe('organizations/anthropic')

    const filledExisting = mergeCatalogEntity({
      existing: {
        id: 'aiprv_1',
        key: 'openai',
        iconKey: null as string | null,
        sourceKey: 'models-dev',
        createdAt: NOW,
        updatedAt: NOW,
      },
      incoming: {
        id: 'aiprv_1',
        key: 'openai',
        iconKey: 'providers/openai' as string | null,
        sourceKey: 'models-dev',
        createdAt: NOW,
        updatedAt: NOW + 10n,
      },
      existingSource: 'models-dev',
      incomingSource: 'models-dev',
    })
    expect(filledExisting.result).toBe('updated')
    expect(filledExisting.data.iconKey).toBe('providers/openai')

    // 2. Manual icon is kept even when models-dev supplies a mapped icon
    const preservedManual = mergeCatalogEntity({
      existing: {
        id: 'aimod_4',
        key: 'claude-sonnet-5-5',
        iconKey: 'organizations/custom' as string | null,
        sourceKey: 'manual',
        createdAt: NOW,
        updatedAt: NOW,
      },
      incoming: {
        id: 'aimod_4',
        key: 'claude-sonnet-5-5',
        iconKey: 'organizations/anthropic' as string | null,
        sourceKey: 'models-dev',
        createdAt: NOW,
        updatedAt: NOW + 10n,
      },
      existingSource: 'manual',
      incomingSource: 'models-dev',
    })
    expect(preservedManual.result).toBe('skipped-by-precedence')
    expect(preservedManual.data.iconKey).toBe('organizations/custom')
    expect(preservedManual.data.sourceKey).toBe('manual')

    // Manual row with null icon receives the mapped icon while keeping sourceKey: manual
    const filledManualNull = mergeCatalogEntity({
      existing: {
        id: 'aiorg_manual_empty',
        key: 'openai',
        logoKey: null as string | null,
        sourceKey: 'manual',
        createdAt: NOW,
        updatedAt: NOW,
      },
      incoming: {
        id: 'aiorg_manual_empty',
        key: 'openai',
        logoKey: 'organizations/openai' as string | null,
        sourceKey: 'models-dev',
        createdAt: NOW,
        updatedAt: NOW + 10n,
      },
      existingSource: 'manual',
      incomingSource: 'models-dev',
    })
    expect(filledManualNull.result).toBe('updated')
    expect(filledManualNull.data.logoKey).toBe('organizations/openai')
    expect(filledManualNull.data.sourceKey).toBe('manual')

    // 3. Key with no bundled asset leaves null
    const unmapped = mergeCatalogEntity({
      existing: null,
      incoming: {
        id: 'aiorg_2',
        key: 'missing-lab',
        logoKey: null as string | null,
        sourceKey: 'models-dev',
        createdAt: NOW,
        updatedAt: NOW,
      },
      incomingSource: 'models-dev',
    })
    expect(unmapped.result).toBe('created')
    expect(unmapped.data.logoKey).toBeNull()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository } = vi.hoisted(() => ({
  repository: {
    findModelRow: vi.fn(),
    findAliasRecord: vi.fn(),
    findExternalRefRecord: vi.fn(),
    findHarness: vi.fn(),
    findRoute: vi.fn(),
    findObservationRecord: vi.fn(),
    findResolvedObservation: vi.fn(),
    upsertObservationRecord: vi.fn(),
  },
}))

vi.mock('../ai-catalog.repository.js', () => repository)

import { attributeExecutionRuntime } from '../ai-catalog.attribution.js'
import { resolveCatalogModel } from '../ai-catalog.resolver.js'

beforeEach(() => {
  vi.clearAllMocks()
  repository.findModelRow.mockResolvedValue(null)
  repository.findAliasRecord.mockResolvedValue(null)
  repository.findExternalRefRecord.mockResolvedValue(null)
  repository.findHarness.mockResolvedValue(null)
  repository.findRoute.mockResolvedValue(null)
  repository.findResolvedObservation.mockResolvedValue(null)
  repository.upsertObservationRecord.mockImplementation(
    async (data: { id: string }) => ({
      ...data,
      occurrenceCount: 1,
    })
  )
})

describe('resolveCatalogModel', () => {
  it('resolves an exact canonical key', async () => {
    repository.findModelRow.mockResolvedValue({
      id: 'aimod_1',
      key: 'gpt-6-sol',
      family: 'gpt-6',
      developerOrgKey: 'openai',
    })
    const result = await resolveCatalogModel({
      rawModelIdentifier: 'gpt-6-sol',
    })
    expect(result.canonicalModelKey).toBe('gpt-6-sol')
    expect(result.modelDeveloperOrgKey).toBe('openai')
    expect(result.observationId).toBeNull()
  })

  it('resolves a harness-scoped alias without rewriting the raw value', async () => {
    repository.findAliasRecord.mockResolvedValue({ modelKey: 'gpt-6.1-sol' })
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'gpt-6.1-sol'
        ? { id: 'a', key, family: 'gpt-6', developerOrgKey: 'openai' }
        : null
    )
    const result = await resolveCatalogModel({
      rawModelIdentifier: 'gpt',
      harnessKey: 'junie',
    })
    expect(repository.findAliasRecord).toHaveBeenCalledWith('gpt', {
      tenantId: null,
      harnessKey: 'junie',
      routeKey: null,
    })
    expect(result.canonicalModelKey).toBe('gpt-6.1-sol')
  })

  it('observes unknown models instead of failing', async () => {
    const result = await resolveCatalogModel({
      tenantId: 'tnt_1',
      rawModelIdentifier: 'somebrand/new-model-9',
      harnessKey: 'opencode',
    })
    expect(result.canonicalModelKey).toBeNull()
    expect(repository.upsertObservationRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tnt_1',
        rawModelIdentifier: 'somebrand/new-model-9',
        normalizedIdentifier: 'somebrand/new-model-9',
        harnessKey: 'opencode',
      })
    )
    expect(result.observationId).toEqual(expect.any(String))
  })

  it('never throws when the catalogue is unreachable', async () => {
    repository.findModelRow.mockRejectedValue(new Error('db down'))
    const result = await resolveCatalogModel({
      rawModelIdentifier: 'gpt-6-sol',
    })
    expect(result.canonicalModelKey).toBeNull()
    expect(result.observationId).toBeNull()
  })
})

describe('attributeExecutionRuntime', () => {
  it('uses the canonical runtime patch over legacy top-level fields', async () => {
    repository.findModelRow.mockResolvedValue({
      id: 'a',
      key: 'claude-sonnet-5-5',
      family: 'claude-sonnet',
      developerOrgKey: 'anthropic',
    })
    const result = await attributeExecutionRuntime('tnt_1', {
      harnessKey: 'opencode',
      modelKey: 'claude-sonnet-5-5',
      rawModelIdentifier: 'anthropic/claude-sonnet-5-5',
      runtime: {
        harnessKey: 'something-else',
        options: [{ key: 'runtime.variant', rawKey: 'variant', value: 'max' }],
      },
    })
    expect(result.harnessKey).toBe('something-else')
    expect(result.canonicalModelKey).toBe('claude-sonnet-5-5')
    expect(result.modelDeveloperOrgKey).toBe('anthropic')
    expect(result.runtimeConfiguration.options).toContainEqual(
      expect.objectContaining({
        semanticKey: 'runtime.variant',
        source: 'unreported',
      })
    )
  })

  it('adopts a valid runtime reasoning effort and records the controller', async () => {
    const result = await attributeExecutionRuntime('tnt_1', {
      harnessKey: 'codex-cli',
      runtime: {
        controllerHarnessKey: 't3-code',
        reasoningEffort: 'high',
        rawReasoningEffort: 'high',
      },
    })
    expect(result.controllerHarnessKey).toBe('t3-code')
    expect(result.reasoningEffort).toBe('high')
    expect(result.reasoningCanonical).toBe('high')
    expect(result.canonicalModelKey).toBeNull()
  })
})

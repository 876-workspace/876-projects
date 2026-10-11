import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository } = vi.hoisted(() => ({
  repository: {
    findOrganization: vi.fn(),
    upsertOrganizationByKey: vi.fn(),
    findProvider: vi.fn(),
    upsertProviderByKey: vi.fn(),
    findModelRow: vi.fn(),
    upsertModelByKey: vi.fn(),
    updateModelFields: vi.fn(),
    findHarness: vi.fn(),
    upsertHarnessByKey: vi.fn(),
    findRoute: vi.fn(),
    upsertRouteByKey: vi.fn(),
    upsertHarnessRouteLink: vi.fn(),
    upsertHarnessModelBinding: vi.fn(),
    upsertModelAliasRecord: vi.fn(),
    upsertExternalRef: vi.fn(),
    upsertModelOrganizationLink: vi.fn(),
    ensureCatalogSource: vi.fn(),
    createSyncRun: vi.fn(),
    finishSyncRun: vi.fn(),
  },
}))

vi.mock('../ai-catalog.repository.js', () => repository)

import { syncBootstrapAiCatalog } from '../ai-catalog.seed.js'

const NOW = 1790000000n

beforeEach(() => {
  vi.clearAllMocks()
  repository.findOrganization.mockResolvedValue(null)
  repository.findProvider.mockResolvedValue(null)
  repository.findModelRow.mockResolvedValue(null)
  repository.findHarness.mockResolvedValue(null)
  repository.findRoute.mockResolvedValue(null)
})

describe('syncBootstrapAiCatalog', () => {
  it('dry-runs counts without writing', async () => {
    const result = await syncBootstrapAiCatalog({ apply: false })
    expect(result.error).toBeNull()
    expect(result.data?.modelsCreated).toBeGreaterThanOrEqual(90)
    expect(result.data?.harnessesCreated).toBeGreaterThanOrEqual(35)
    expect(repository.upsertModelByKey).not.toHaveBeenCalled()
    expect(repository.createSyncRun).not.toHaveBeenCalled()
  })

  it('creates rows and records a sync run on apply', async () => {
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(
      repository.upsertModelByKey.mock.calls.length
    ).toBeGreaterThanOrEqual(90)
    expect(
      repository.upsertHarnessModelBinding.mock.calls.length
    ).toBeGreaterThan(0)
    expect(repository.upsertModelAliasRecord.mock.calls.length).toBeGreaterThan(
      0
    )
    expect(repository.createSyncRun).toHaveBeenCalledOnce()
    expect(repository.finishSyncRun).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ status: 'completed' })
    )
  })

  it('never reassigns a model claimed by another provider', async () => {
    repository.findModelRow.mockImplementation(async (key: string) => {
      if (key === 'gpt-6-sol')
        return {
          id: 'aimod_1',
          key,
          providerKey: 'someone-else',
          sourceKey: 'seed',
          createdAt: NOW,
        }
      return null
    })
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    expect(result.data?.conflicts).toBeGreaterThanOrEqual(1)
    const writtenKeys = repository.upsertModelByKey.mock.calls.map(
      (call) => (call[0] as { key: string }).key
    )
    expect(writtenKeys).not.toContain('gpt-6-sol')
  })

  it('fill-misses but never overwrites discovery-owned rows', async () => {
    repository.findModelRow.mockImplementation(async (key: string) => {
      if (key === 'gpt-6-sol')
        return {
          id: 'aimod_1',
          key,
          providerKey: 'openai',
          sourceKey: 'anthropic',
          family: null,
          developerOrgKey: null,
          capabilities: null,
          contextWindow: null,
          maxOutputTokens: null,
          documentationUrl: null,
          createdAt: NOW,
        }
      return null
    })
    const result = await syncBootstrapAiCatalog({ apply: true })
    expect(result.error).toBeNull()
    const writtenKeys = repository.upsertModelByKey.mock.calls.map(
      (call) => (call[0] as { key: string }).key
    )
    expect(writtenKeys).not.toContain('gpt-6-sol')
    expect(repository.updateModelFields).toHaveBeenCalledWith(
      'gpt-6-sol',
      expect.objectContaining({ family: 'gpt-6' })
    )
  })
})

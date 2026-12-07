import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository } = vi.hoisted(() => ({
  repository: {
    withCatalogTransaction: vi.fn(async (work: () => Promise<void>) => work()),
    findOrganizationsWithoutLogo: vi.fn(),
    updateOrganizationLogoIfNull: vi.fn(),
    findProvidersWithoutIcon: vi.fn(),
    updateProviderIconIfNull: vi.fn(),
    findModelsWithoutIcon: vi.fn(),
    updateModelIconIfNull: vi.fn(),
  },
}))

vi.mock('../ai-catalog.repository.js', () => repository)

import { backfillCatalogLogos } from '../ai-catalog.logo-backfill.js'

beforeEach(() => {
  vi.clearAllMocks()
  repository.findOrganizationsWithoutLogo.mockResolvedValue([])
  repository.findProvidersWithoutIcon.mockResolvedValue([])
  repository.findModelsWithoutIcon.mockResolvedValue([])
  repository.updateOrganizationLogoIfNull.mockResolvedValue(1)
  repository.updateProviderIconIfNull.mockResolvedValue(1)
  repository.updateModelIconIfNull.mockResolvedValue(1)
})

describe('backfillCatalogLogos', () => {
  it('fills null logoKey and iconKey on bundled non-manual rows and skips non-null, manual, and unbundled rows', async () => {
    repository.findOrganizationsWithoutLogo.mockResolvedValue([
      { key: 'anthropic', logoKey: null, sourceKey: 'openrouter' },
      { key: 'openai', logoKey: null, sourceKey: null },
      { key: 'google', logoKey: null, sourceKey: 'manual' },
      {
        key: 'meta',
        logoKey: 'organizations/custom-meta',
        sourceKey: 'openrouter',
      },
      { key: 'unbundled-org', logoKey: null, sourceKey: 'openrouter' },
    ])
    repository.findProvidersWithoutIcon.mockResolvedValue([
      { key: 'openrouter', iconKey: null, sourceKey: 'openrouter' },
      { key: 'anthropic', iconKey: null, sourceKey: 'manual' },
      {
        key: 'openai',
        iconKey: 'providers/custom-openai',
        sourceKey: 'models-dev',
      },
      { key: 'unbundled-provider', iconKey: null, sourceKey: 'openrouter' },
    ])
    repository.findModelsWithoutIcon.mockResolvedValue([
      {
        key: 'claude-opus-4-6',
        iconKey: null,
        developerOrgKey: 'anthropic',
        sourceKey: 'openrouter',
      },
      {
        key: 'gpt-5',
        iconKey: null,
        developerOrgKey: 'openai',
        sourceKey: 'manual',
      },
      {
        key: 'gemini-2-5-pro',
        iconKey: 'models/gemini',
        developerOrgKey: 'google',
        sourceKey: 'models-dev',
      },
      {
        key: 'flash-1',
        iconKey: null,
        developerOrgKey: 'unbundled-org',
        sourceKey: 'openrouter',
      },
      {
        key: 'orphan-model',
        iconKey: null,
        developerOrgKey: null,
        sourceKey: 'openrouter',
      },
    ])

    const summary = await backfillCatalogLogos({ apply: true })

    expect(summary).toEqual({
      apply: true,
      organizationsUpdated: 2,
      providersUpdated: 1,
      modelsUpdated: 1,
    })

    expect(repository.withCatalogTransaction).toHaveBeenCalledOnce()
    expect(repository.updateOrganizationLogoIfNull).toHaveBeenCalledTimes(2)
    expect(repository.updateOrganizationLogoIfNull).toHaveBeenCalledWith(
      'anthropic',
      'organizations/anthropic',
      expect.any(BigInt)
    )
    expect(repository.updateOrganizationLogoIfNull).toHaveBeenCalledWith(
      'openai',
      'organizations/openai',
      expect.any(BigInt)
    )
    expect(repository.updateProviderIconIfNull).toHaveBeenCalledTimes(1)
    expect(repository.updateProviderIconIfNull).toHaveBeenCalledWith(
      'openrouter',
      'providers/openrouter',
      expect.any(BigInt)
    )
    expect(repository.updateModelIconIfNull).toHaveBeenCalledTimes(1)
    expect(repository.updateModelIconIfNull).toHaveBeenCalledWith(
      'claude-opus-4-6',
      'organizations/anthropic',
      expect.any(BigInt)
    )
  })

  it('writes nothing on dry run and reports the counts that would be updated', async () => {
    repository.findOrganizationsWithoutLogo.mockResolvedValue([
      { key: 'anthropic', logoKey: null, sourceKey: 'openrouter' },
      { key: 'google', logoKey: null, sourceKey: 'manual' },
    ])
    repository.findProvidersWithoutIcon.mockResolvedValue([
      { key: 'openrouter', iconKey: null, sourceKey: 'openrouter' },
      { key: 'unbundled-provider', iconKey: null, sourceKey: 'openrouter' },
    ])
    repository.findModelsWithoutIcon.mockResolvedValue([
      {
        key: 'claude-opus-4-6',
        iconKey: null,
        developerOrgKey: 'anthropic',
        sourceKey: 'openrouter',
      },
    ])

    const summary = await backfillCatalogLogos({ apply: false })

    expect(summary).toEqual({
      apply: false,
      organizationsUpdated: 1,
      providersUpdated: 1,
      modelsUpdated: 1,
    })
    expect(repository.withCatalogTransaction).not.toHaveBeenCalled()
    expect(repository.updateOrganizationLogoIfNull).not.toHaveBeenCalled()
    expect(repository.updateProviderIconIfNull).not.toHaveBeenCalled()
    expect(repository.updateModelIconIfNull).not.toHaveBeenCalled()
  })

  it('sets newly bundled keys on records saved by models-dev', async () => {
    repository.findOrganizationsWithoutLogo.mockResolvedValue([
      { key: 'anthropic', logoKey: null, sourceKey: 'models-dev' },
    ])
    repository.findProvidersWithoutIcon.mockResolvedValue([
      { key: '302ai', iconKey: null, sourceKey: 'models-dev' },
    ])
    repository.findModelsWithoutIcon.mockResolvedValue([
      {
        key: 'claude-sonnet-5-5',
        iconKey: null,
        developerOrgKey: 'anthropic',
        sourceKey: 'models-dev',
      },
    ])

    const summary = await backfillCatalogLogos({ apply: true })

    expect(summary).toEqual({
      apply: true,
      organizationsUpdated: 1,
      providersUpdated: 1,
      modelsUpdated: 1,
    })
    expect(repository.updateOrganizationLogoIfNull).toHaveBeenCalledWith(
      'anthropic',
      'organizations/anthropic',
      expect.any(BigInt)
    )
    expect(repository.updateProviderIconIfNull).toHaveBeenCalledWith(
      '302ai',
      'providers/302ai',
      expect.any(BigInt)
    )
    expect(repository.updateModelIconIfNull).toHaveBeenCalledWith(
      'claude-sonnet-5-5',
      'organizations/anthropic',
      expect.any(BigInt)
    )
  })

  it('skips transaction when no rows qualify on apply', async () => {
    repository.findOrganizationsWithoutLogo.mockResolvedValue([
      { key: 'unbundled-org', logoKey: null, sourceKey: 'openrouter' },
    ])

    const summary = await backfillCatalogLogos({ apply: true })

    expect(summary).toEqual({
      apply: true,
      organizationsUpdated: 0,
      providersUpdated: 0,
      modelsUpdated: 0,
    })
    expect(repository.withCatalogTransaction).not.toHaveBeenCalled()
  })
})

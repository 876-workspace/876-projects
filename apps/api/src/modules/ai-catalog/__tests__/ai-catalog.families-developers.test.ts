import { beforeEach, describe, expect, it, vi } from 'vitest'

const { deliveryMod, repository } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  repository: {
    listModelFamilies: vi.fn(),
    findModelFamilyDetail: vi.fn(),
    searchCatalogModels: vi.fn(),
    listDevelopers: vi.fn(),
    findOrganization: vi.fn(),
    listProvidersByOrganization: vi.fn(),
  },
}))

vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../ai-catalog.repository.js', () => repository)

import {
  getDeveloper,
  getFamily,
  listDevelopers,
  listFamilies,
} from '../ai-catalog.service.js'
import type { CatalogSearchModelRow } from '../ai-catalog.serializers.js'

const NOW = 1788400000n

function makeModelRow(
  overrides: Partial<CatalogSearchModelRow> & { key: string; name: string }
): CatalogSearchModelRow {
  const { key, name, ...rest } = overrides
  return {
    id: `aimod_${key}`,
    key,
    name,
    providerKey: 'anthropic',
    iconKey: 'organizations/anthropic',
    aliases: [],
    familyKey: 'claude-sonnet',
    familyRecord: { name: 'Claude Sonnet' },
    description: null,
    knowledgeCutoff: null,
    openWeights: false,
    lastUpdatedAt: NOW,
    upstreamModelId: `anthropic/${key}`,
    developerOrgKey: 'anthropic',
    developerName: 'Anthropic',
    lifecycle: 'active',
    recordClass: 'canonical',
    verificationStatus: 'verified',
    capabilities: { toolCall: true, reasoning: true, outputText: true },
    contextWindow: 200000,
    maxOutputTokens: 64000,
    releasedAt: 1760000000n,
    deprecatedAt: null,
    documentationUrl: null,
    sourceKey: 'models-dev',
    firstSeenAt: NOW,
    lastSeenAt: NOW,
    lastVerifiedAt: NOW,
    metadata: null,
    createdAt: NOW,
    updatedAt: NOW,
    familyPath: [
      { key: 'claude', name: 'Claude' },
      { key: 'claude-sonnet', name: 'Claude Sonnet' },
    ],
    matchedOn: 'key',
    matchRank: 2,
    usage30d: 0,
    installed: false,
    deprecated: false,
    ...rest,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  repository.listModelFamilies.mockResolvedValue([])
  repository.findModelFamilyDetail.mockResolvedValue(null)
  repository.searchCatalogModels.mockResolvedValue([])
  repository.listDevelopers.mockResolvedValue([])
  repository.findOrganization.mockResolvedValue(null)
  repository.listProvidersByOrganization.mockResolvedValue([])
})

describe('families and developers service', () => {
  it('lists model families with developer and parent filters', async () => {
    repository.listModelFamilies.mockResolvedValue([
      {
        key: 'claude-sonnet',
        name: 'Claude Sonnet',
        developerOrgKey: 'anthropic',
        parentKey: 'claude',
        sourceKey: 'models-dev',
        modelCount: 4,
        childCount: 0,
      },
    ])

    const result = await listFamilies('org_1', {
      developer: 'anthropic',
      parent: 'claude',
    })

    expect(result.error).toBeNull()
    expect(repository.listModelFamilies).toHaveBeenCalledWith({
      developer: 'anthropic',
      parent: 'claude',
    })
    expect(result.data).toEqual([
      {
        key: 'claude-sonnet',
        name: 'Claude Sonnet',
        developerOrgKey: 'anthropic',
        parentKey: 'claude',
        modelCount: 4,
        childCount: 0,
      },
    ])
  })

  it('returns family detail with ancestors, children, and search-ordered models', async () => {
    repository.findModelFamilyDetail.mockResolvedValue({
      family: {
        key: 'claude-sonnet',
        name: 'Claude Sonnet',
        developerOrgKey: 'anthropic',
        parentKey: 'claude',
        sourceKey: 'models-dev',
        modelCount: 2,
        childCount: 1,
      },
      path: [{ key: 'claude', name: 'Claude' }],
      children: [
        {
          key: 'claude-sonnet-5',
          name: 'Claude Sonnet 5',
          developerOrgKey: 'anthropic',
          parentKey: 'claude-sonnet',
          sourceKey: 'models-dev',
          modelCount: 1,
          childCount: 0,
        },
      ],
    })
    repository.searchCatalogModels.mockResolvedValue([
      makeModelRow({
        key: 'claude-sonnet-4',
        name: 'Claude Sonnet 4',
        usage30d: 0,
        installed: false,
      }),
      makeModelRow({
        key: 'claude-sonnet-5-5',
        name: 'Claude Sonnet 5.5',
        usage30d: 18,
        installed: true,
      }),
    ])

    const result = await getFamily('org_1', 'claude-sonnet')
    expect(result.error).toBeNull()
    expect(repository.searchCatalogModels).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tnt_1',
        family: 'claude-sonnet',
        limit: 100,
      })
    )
    expect(result.data).toMatchObject({
      object: 'projects.ai-model-family-detail',
      family: { key: 'claude-sonnet', modelCount: 2, childCount: 1 },
      path: [{ key: 'claude', name: 'Claude' }],
      children: [{ key: 'claude-sonnet-5' }],
    })
    expect(result.data?.models.map((item) => item.model.key)).toEqual([
      'claude-sonnet-5-5',
      'claude-sonnet-4',
    ])
  })

  it('returns 404 when family is missing', async () => {
    const result = await getFamily('org_1', 'does-not-exist')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/ai-catalog-entry-not-found')
  })

  it('lists developers ordered by 30-day usage descending, then name ascending', async () => {
    repository.listDevelopers.mockResolvedValue([
      {
        key: 'google',
        name: 'Google',
        logoKey: 'organizations/google',
        modelCount: 12,
        familyCount: 2,
        usage30d: 0,
      },
      {
        key: 'openai',
        name: 'OpenAI',
        logoKey: 'organizations/openai',
        modelCount: 20,
        familyCount: 5,
        usage30d: 15,
      },
      {
        key: 'anthropic',
        name: 'Anthropic',
        logoKey: 'organizations/anthropic',
        modelCount: 8,
        familyCount: 4,
        usage30d: 0,
      },
    ])

    const result = await listDevelopers('org_1')
    expect(result.error).toBeNull()
    expect(result.data).toEqual([
      {
        key: 'openai',
        name: 'OpenAI',
        logoKey: 'organizations/openai',
        modelCount: 20,
        familyCount: 5,
      },
      {
        key: 'anthropic',
        name: 'Anthropic',
        logoKey: 'organizations/anthropic',
        modelCount: 8,
        familyCount: 4,
      },
      {
        key: 'google',
        name: 'Google',
        logoKey: 'organizations/google',
        modelCount: 12,
        familyCount: 2,
      },
    ])
  })

  it('returns developer detail with two-level family tree and providers', async () => {
    repository.findOrganization.mockResolvedValue({
      id: 'aiorg_anthropic',
      key: 'anthropic',
      name: 'Anthropic',
      legalName: null,
      type: 'company',
      status: 'active',
      websiteUrl: 'https://www.anthropic.com',
      documentationUrl: null,
      description: null,
      countryCode: 'US',
      logoKey: 'organizations/anthropic',
      sourceKey: 'models-dev',
      verificationStatus: 'verified',
      createdAt: NOW,
      updatedAt: NOW,
    })
    repository.listModelFamilies.mockResolvedValue([
      {
        key: 'claude',
        name: 'Claude',
        developerOrgKey: 'anthropic',
        parentKey: null,
        sourceKey: 'models-dev',
        modelCount: 0,
        childCount: 2,
      },
      {
        key: 'claude-opus',
        name: 'Claude Opus',
        developerOrgKey: 'anthropic',
        parentKey: 'claude',
        sourceKey: 'models-dev',
        modelCount: 3,
        childCount: 0,
      },
      {
        key: 'claude-sonnet',
        name: 'Claude Sonnet',
        developerOrgKey: 'anthropic',
        parentKey: 'claude',
        sourceKey: 'models-dev',
        modelCount: 4,
        childCount: 0,
      },
    ])
    repository.listProvidersByOrganization.mockResolvedValue([
      {
        id: 'aiprv_anthropic',
        key: 'anthropic',
        name: 'Anthropic',
        iconKey: 'providers/anthropic',
        organizationKey: 'anthropic',
        websiteUrl: null,
        documentationUrl: 'https://docs.anthropic.com',
        sourceKey: 'models-dev',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])

    const result = await getDeveloper('org_1', 'anthropic')
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.ai-developer-detail',
      developer: { key: 'anthropic', name: 'Anthropic' },
      families: [
        {
          key: 'claude',
          children: [
            { key: 'claude-opus', modelCount: 3 },
            { key: 'claude-sonnet', modelCount: 4 },
          ],
        },
      ],
      providers: [{ key: 'anthropic', name: 'Anthropic' }],
    })
  })
})

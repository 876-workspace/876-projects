import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveHarnessKey } from '@876/projects/shared/ai-branding/index'

const { deliveryMod, repository } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  repository: {
    listOrganizationsFiltered: vi.fn(),
    listProvidersFiltered: vi.fn(),
    listModelsFiltered: vi.fn(),
    listHarnessesFiltered: vi.fn(),
    listRoutesFiltered: vi.fn(),
    listHarnessModelsFiltered: vi.fn(),
    listProviderModelsFiltered: vi.fn(),
    listObservationsFiltered: vi.fn(),
    findOrganization: vi.fn(),
    findProvider: vi.fn(),
    findModel: vi.fn(),
    findHarness: vi.fn(),
    findRoute: vi.fn(),
    findHarnessModelById: vi.fn(),
  },
}))

vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../ai-catalog.repository.js', () => repository)

import {
  getHarness,
  getHarnessModel,
  getModel,
  getOrganization,
  listHarnessModels,
  listObservations,
  listOrganizations,
  listProviderModels,
  queryModels,
} from '../ai-catalog.service.js'

const CREATED_AT = 1788400000n

beforeEach(() => {
  vi.clearAllMocks()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  repository.listOrganizationsFiltered.mockResolvedValue([])
  repository.listProvidersFiltered.mockResolvedValue([])
  repository.listModelsFiltered.mockResolvedValue([])
  repository.listHarnessesFiltered.mockResolvedValue([])
  repository.listRoutesFiltered.mockResolvedValue([])
  repository.listHarnessModelsFiltered.mockResolvedValue([])
  repository.listProviderModelsFiltered.mockResolvedValue([])
  repository.listObservationsFiltered.mockResolvedValue([])
  repository.findOrganization.mockResolvedValue(null)
  repository.findProvider.mockResolvedValue(null)
  repository.findModel.mockResolvedValue(null)
  repository.findHarness.mockResolvedValue(null)
  repository.findRoute.mockResolvedValue(null)
  repository.findHarnessModelById.mockResolvedValue(null)
})

describe('filtered catalogue reads', () => {
  it.each(['muse', 'muse-code'])(
    'returns the same harness for %s via repository alias lookup',
    async (key) => {
      repository.findHarness.mockImplementation(async (lookupKey: string) =>
        resolveHarnessKey(lookupKey) === 'muse-code'
          ? {
              id: 'aihar_muse',
              key: 'muse-code',
              name: 'Muse Code',
              iconKey: 'harnesses/muse-code',
              providerKey: null,
              capabilities: [],
              createdAt: CREATED_AT,
              updatedAt: CREATED_AT,
            }
          : null
      )
      const result = await getHarness('org_1', key)
      expect(repository.findHarness).toHaveBeenCalledWith(key)
      expect(result.error).toBeNull()
      expect(result.data).toMatchObject({
        object: 'projects.ai-harness',
        key: 'muse-code',
        name: 'Muse Code',
      })
    }
  )

  it('filters models by provider and lifecycle', async () => {
    repository.listModelsFiltered.mockResolvedValue([
      {
        id: 'aimod_1',
        key: 'gpt-6-sol',
        name: 'GPT-6 Sol',
        providerKey: 'openai',
        iconKey: null,
        aliases: [],
        familyKey: 'gpt-6',
        familyRecord: { name: 'GPT 6' },
        lifecycle: 'legacy',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])
    const result = await queryModels('org_1', {
      provider: 'openai',
      lifecycle: 'legacy',
    })
    expect(result.error).toBeNull()
    expect(repository.listModelsFiltered).toHaveBeenCalledWith(
      expect.objectContaining({ providerKey: 'openai', lifecycle: 'legacy' })
    )
    expect(result.data?.items[0]).toMatchObject({
      object: 'projects.ai-model',
      key: 'gpt-6-sol',
      familyKey: 'gpt-6',
      familyName: 'GPT 6',
    })
  })

  it('lists organizations and harness bindings', async () => {
    repository.listOrganizationsFiltered.mockResolvedValue([
      {
        id: 'aiorg_1',
        key: 'openai',
        name: 'OpenAI',
        legalName: null,
        type: 'company',
        status: 'active',
        websiteUrl: 'https://openai.com',
        documentationUrl: null,
        description: null,
        countryCode: 'US',
        logoKey: null,
        sourceKey: 'seed',
        verificationStatus: 'verified',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])
    const orgs = await listOrganizations('org_1', {})
    expect(orgs.error).toBeNull()
    expect(orgs.data?.items[0]).toMatchObject({
      object: 'projects.ai-organization',
      key: 'openai',
    })

    repository.listHarnessModelsFiltered.mockResolvedValue([
      {
        id: 'aihm_1',
        harnessKey: 'codex-cli',
        modelKey: 'gpt-6-astra',
        routeKey: 'native',
        rawModelIdentifier: 'gpt-6-astra',
        displayName: null,
        status: 'active',
        optionDescriptors: [],
        sourceKey: 'openai',
        firstSeenAt: null,
        lastSeenAt: null,
        lastVerifiedAt: null,
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])
    const bindings = await listHarnessModels('org_1', { harness: 'codex-cli' })
    expect(bindings.error).toBeNull()
    expect(bindings.data?.items[0]).toMatchObject({
      object: 'projects.ai-harness-model',
      harnessKey: 'codex-cli',
    })
  })

  it('lists unresolved observations for the review queue', async () => {
    repository.listObservationsFiltered.mockResolvedValue([
      {
        id: 'aiobs_1',
        tenantId: null,
        rawModelIdentifier: 'foo/model-new',
        normalizedIdentifier: 'foo/model-new',
        harnessKey: 'opencode',
        routeKey: null,
        reportedProviderKey: null,
        firstSeenAt: CREATED_AT,
        lastSeenAt: CREATED_AT,
        occurrenceCount: 17,
        resolvedModelKey: null,
        resolutionStatus: 'unresolved',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])
    const result = await listObservations('org_1', { status: 'unresolved' })
    expect(repository.listObservationsFiltered).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tnt_1', status: 'unresolved' })
    )
    expect(result.error).toBeNull()
    expect(result.data?.items[0]).toMatchObject({
      object: 'projects.ai-model-observation',
      resolutionStatus: 'unresolved',
    })
  })

  it('serializes provider model rows containing extra database columns like routeIdentity and metadata', async () => {
    repository.listProviderModelsFiltered.mockResolvedValue([
      {
        id: 'aipm_1',
        providerKey: 'openai',
        modelKey: 'gpt-6-astra',
        routeKey: 'direct:openai',
        routeIdentity: 'direct:openai',
        rawModelIdentifier: 'gpt-6-astra',
        status: 'active',
        optionDescriptors: [],
        sourceKey: 'models-dev',
        firstSeenAt: CREATED_AT,
        lastSeenAt: CREATED_AT,
        lastVerifiedAt: null,
        metadata: { source: 'models.dev', modalities: ['text'] },
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])

    const result = await listProviderModels('org_1', { provider: 'openai' })
    expect(result.error).toBeNull()
    expect(result.data?.items).toEqual([
      {
        object: 'projects.ai-provider-model',
        id: 'aipm_1',
        providerKey: 'openai',
        modelKey: 'gpt-6-astra',
        routeKey: 'direct:openai',
        rawModelIdentifier: 'gpt-6-astra',
        status: 'active',
        optionDescriptors: [],
        impliedOptions: {},
        sourceKey: 'models-dev',
        firstSeenAt: Number(CREATED_AT),
        lastSeenAt: Number(CREATED_AT),
        lastVerifiedAt: null,
        createdAt: Number(CREATED_AT),
        updatedAt: Number(CREATED_AT),
      },
    ])
  })
})

describe('catalogue detail reads', () => {
  it('returns 404 for unknown entries', async () => {
    const result = await getModel('org_1', 'nope-not-a-model')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/ai-catalog-entry-not-found')
  })

  it('resolves organization and harness-model detail', async () => {
    repository.findOrganization.mockResolvedValue({
      id: 'aiorg_1',
      key: 'anthropic',
      name: 'Anthropic',
      legalName: null,
      type: 'company',
      status: 'active',
      websiteUrl: 'https://www.anthropic.com',
      documentationUrl: null,
      description: null,
      countryCode: 'US',
      logoKey: null,
      sourceKey: 'seed',
      verificationStatus: 'verified',
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    const org = await getOrganization('org_1', 'anthropic')
    expect(org.error).toBeNull()
    expect(org.data?.key).toBe('anthropic')

    repository.findHarnessModelById.mockResolvedValue({
      id: 'aihm_9',
      harnessKey: 'junie',
      modelKey: 'gpt-6.1-sol',
      routeKey: 'native',
      rawModelIdentifier: 'gpt',
      displayName: 'GPT',
      status: 'active',
      optionDescriptors: [],
      sourceKey: 'jetbrains',
      firstSeenAt: null,
      lastSeenAt: null,
      lastVerifiedAt: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    const binding = await getHarnessModel('org_1', 'aihm_9')
    expect(binding.error).toBeNull()
    expect(binding.data?.rawModelIdentifier).toBe('gpt')
  })
})

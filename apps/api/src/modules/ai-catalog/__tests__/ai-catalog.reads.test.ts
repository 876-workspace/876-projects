import { beforeEach, describe, expect, it, vi } from 'vitest'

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
  getModel,
  listObservations,
  listProviderModels,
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
})

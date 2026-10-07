import { beforeEach, describe, expect, it, vi } from 'vitest'

const { deliveryMod, repository } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  repository: {
    listProviders: vi.fn(),
    listHarnesses: vi.fn(),
    listModels: vi.fn(),
    listRoutes: vi.fn(),
    listHarnessRoutes: vi.fn(),
    findProvider: vi.fn(),
    findHarness: vi.fn(),
    findModel: vi.fn(),
    findRoute: vi.fn(),
    findHarnessRoute: vi.fn(),
  },
}))

vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../ai-catalog.repository.js', () => repository)

import {
  listHarnesses,
  listModels,
  listProviders,
  resolveAttribution,
} from '../ai-catalog.service.js'

const CREATED_AT = 1788400000n

beforeEach(() => {
  vi.clearAllMocks()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  repository.listProviders.mockResolvedValue([])
  repository.listHarnesses.mockResolvedValue([])
  repository.listModels.mockResolvedValue([])
  repository.listRoutes.mockResolvedValue([])
  repository.listHarnessRoutes.mockResolvedValue([])
  repository.findProvider.mockResolvedValue(null)
  repository.findHarness.mockResolvedValue(null)
  repository.findModel.mockResolvedValue(null)
  repository.findRoute.mockResolvedValue(null)
  repository.findHarnessRoute.mockResolvedValue(null)
})

describe('list endpoints', () => {
  it('serializes registry providers from the database', async () => {
    repository.listProviders.mockResolvedValue([
      {
        id: 'aipvd_1',
        key: 'openai',
        name: 'OpenAI',
        iconKey: 'openai',
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])
    const result = await listProviders('org_1')
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject([
      { object: 'projects.ai-provider', id: 'aipvd_1', key: 'openai' },
    ])
  })

  it('returns an empty harness list when the registry is unseeded', async () => {
    const result = await listHarnesses('org_1')
    expect(result.error).toBeNull()
    expect(result.data).toEqual([])
  })

  it('serializes registry models from the database', async () => {
    repository.listModels.mockResolvedValue([
      {
        id: 'aimod_1',
        key: 'gpt-6-sol',
        name: 'GPT 6 Sol',
        providerKey: 'openai',
        iconKey: null,
        aliases: [],
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])
    const result = await listModels('org_1')
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject([
      { object: 'projects.ai-model', id: 'aimod_1', key: 'gpt-6-sol' },
    ])
  })
})

describe('resolveAttribution', () => {
  it('resolves registry rows database-first', async () => {
    repository.findHarness.mockResolvedValue({
      id: 'aihar_1',
      key: 'opencode',
      name: 'OpenCode',
      iconKey: null,
      providerKey: null,
      capabilities: [],
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    repository.findModel.mockResolvedValue({
      id: 'aimod_1',
      key: 'gpt-6-sol',
      name: 'GPT 6 Sol',
      providerKey: 'openai',
      iconKey: null,
      aliases: [],
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    repository.findProvider.mockResolvedValue({
      id: 'aipvd_1',
      key: 'openai',
      name: 'OpenAI',
      iconKey: 'openai',
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    const result = await resolveAttribution('org_1', {
      harnessKey: 'opencode',
      modelKey: 'gpt-6-sol',
    })
    expect(result.error).toBeNull()
    expect(result.data?.harness?.id).toBe('aihar_1')
    expect(result.data?.model?.id).toBe('aimod_1')
    expect(result.data?.provider?.id).toBe('aipvd_1')
  })

  it('projects code-catalog keys the registry has not absorbed', async () => {
    const result = await resolveAttribution('org_1', {
      harnessKey: 'codex-cli',
      modelKey: 'gpt-6-sol',
    })
    expect(result.error).toBeNull()
    expect(result.data?.model?.id).toBe('code:gpt-6-sol')
    expect(result.data?.harness?.id).toBe('code:codex-cli')
  })

  it('returns null entries for unknown identities', async () => {
    const result = await resolveAttribution('org_1', {
      harnessKey: 'custom-harness',
      modelKey: 'custom-model',
    })
    expect(result.error).toBeNull()
    expect(result.data?.harness).toBeNull()
    expect(result.data?.model).toBeNull()
    expect(result.data?.provider).toBeNull()
  })
})

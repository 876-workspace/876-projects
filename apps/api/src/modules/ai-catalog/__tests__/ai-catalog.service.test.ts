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
  isKnownHarnessRoute,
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
    expect(result.data).toEqual([
      expect.objectContaining({
        object: 'projects.ai-provider',
        id: 'aipvd_1',
        key: 'openai',
      }),
    ])
  })

  it('returns only database harnesses with no code-catalog projection', async () => {
    const empty = await listHarnesses('org_1')
    expect(empty.error).toBeNull()
    expect(empty.data).toEqual([])

    repository.listHarnesses.mockResolvedValue([
      {
        id: 'aihar_1',
        key: 'codex-cli',
        name: 'Codex CLI',
        iconKey: 'harnesses/codex-cli',
        providerKey: null,
        capabilities: [],
        createdAt: CREATED_AT,
        updatedAt: CREATED_AT,
      },
    ])
    const result = await listHarnesses('org_1')
    expect(result.error).toBeNull()
    expect(result.data).toEqual([
      expect.objectContaining({ key: 'codex-cli', id: 'aihar_1' }),
    ])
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
    expect(result.data).toEqual([
      expect.objectContaining({
        object: 'projects.ai-model',
        id: 'aimod_1',
        key: 'gpt-6-sol',
      }),
    ])
  })
})

describe('resolveAttribution', () => {
  it('resolves registry rows from the database and preserves model creator identity', async () => {
    repository.findHarness.mockResolvedValue({
      id: 'aihar_1',
      key: 'codex-cli',
      name: 'Codex CLI',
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
    repository.findRoute.mockResolvedValue({
      id: 'airte_1',
      key: 'openrouter',
      name: 'OpenRouter',
      gatewayProviderKey: 'openrouter',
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
      harnessKey: 'codex-cli',
      routeKey: 'openrouter',
      modelKey: 'gpt-6-sol',
    })
    expect(result.error).toBeNull()
    expect(result.data?.harness?.id).toBe('aihar_1')
    expect(result.data?.model?.id).toBe('aimod_1')
    expect(result.data?.provider?.id).toBe('aipvd_1')
  })

  it('falls back to route gateway or harness route provider when model is absent', async () => {
    repository.findHarness.mockResolvedValue({
      id: 'aihar_1',
      key: 'claude-code',
      name: 'Claude Code',
      iconKey: null,
      providerKey: null,
      capabilities: [],
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    repository.findRoute.mockResolvedValue({
      id: 'airte_1',
      key: 'native',
      name: 'Native',
      gatewayProviderKey: null,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })
    repository.findHarnessRoute.mockResolvedValue({
      id: 'aihrt_1',
      harnessKey: 'claude-code',
      routeKey: 'native',
      providerKey: 'anthropic',
      createdAt: CREATED_AT,
    })
    repository.findProvider.mockResolvedValue({
      id: 'aipvd_2',
      key: 'anthropic',
      name: 'Anthropic',
      iconKey: 'providers/anthropic',
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    })

    const result = await resolveAttribution('org_1', {
      harnessKey: 'claude-code',
      routeKey: 'native',
    })
    expect(result.error).toBeNull()
    expect(result.data?.provider?.key).toBe('anthropic')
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

describe('isKnownHarnessRoute', () => {
  it('returns null when either harness or route is unknown in the database', async () => {
    expect(await isKnownHarnessRoute('custom', 'native')).toBeNull()
  })

  it('returns false when both harness and route exist without a link', async () => {
    repository.findHarness.mockResolvedValue({ key: 'codex-cli' })
    repository.findRoute.mockResolvedValue({ key: 'cline-free' })
    repository.findHarnessRoute.mockResolvedValue(null)
    expect(await isKnownHarnessRoute('codex-cli', 'cline-free')).toBe(false)
  })

  it('returns true when the harness-route link exists', async () => {
    repository.findHarness.mockResolvedValue({ key: 'codex-cli' })
    repository.findRoute.mockResolvedValue({ key: 'native' })
    repository.findHarnessRoute.mockResolvedValue({
      id: 'aihrt_1',
      harnessKey: 'codex-cli',
      routeKey: 'native',
    })
    expect(await isKnownHarnessRoute('codex-cli', 'native')).toBe(true)
  })
})

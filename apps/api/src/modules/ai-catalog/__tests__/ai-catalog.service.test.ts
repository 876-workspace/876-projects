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

describe('resolveAttribution', () => {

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
})

describe('isKnownHarnessRoute', () => {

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

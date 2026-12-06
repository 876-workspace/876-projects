import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockDb, resolverMocks, repoMocks } = vi.hoisted(() => ({
  mockDb: {
    aiModelObservation: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    aiModel: {
      findUnique: vi.fn(),
    },
    aiHarnessModel: {
      findFirst: vi.fn(),
    },
    aiHarness: {
      findUnique: vi.fn(),
    },
    execution: {
      updateMany: vi.fn(),
    },
  },
  resolverMocks: {
    resolveCatalogModel: vi.fn(),
  },
  repoMocks: {
    listReconciliationCandidates: vi.fn(),
    reconcileObservation: vi.fn(),
  },
}))

vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => mockDb,
  withCatalogTransaction: async <T>(work: () => Promise<T>) => work(),
}))

import { reconcileObservation } from '../ai-catalog.observation-repository.js'

describe('reconcileObservation backfill', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockDb.aiHarnessModel.findFirst.mockResolvedValue(null)
    mockDb.aiHarness.findUnique.mockResolvedValue(null)
    mockDb.execution.updateMany.mockResolvedValue({ count: 0 })
  })

  it('backfills reasoningCanonical and reasoningEffort (when null) on an effortInModelId harness and returns executionsUpdated', async () => {
    const obs = {
      id: 'aiobs_1',
      tenantId: 'tnt_1',
      rawModelIdentifier: 'gemini-4-neon-high',
      harnessKey: 'antigravity',
      routeKey: null,
      reportedProviderKey: null,
    }
    const model = {
      id: 'aimod_1',
      key: 'gemini-4-neon',
      familyKey: 'gemini-neon',
      developerOrgKey: 'google',
      providerKey: 'google',
    }
    mockDb.aiModelObservation.findFirst.mockResolvedValue(obs)
    mockDb.aiModel.findUnique.mockResolvedValue(model)
    mockDb.aiModelObservation.update.mockResolvedValue({
      ...obs,
      resolutionStatus: 'resolved',
      resolvedModelKey: model.key,
    })
    mockDb.aiHarness.findUnique.mockResolvedValue({
      effortInModelId: true,
    })
    mockDb.execution.updateMany
      .mockResolvedValueOnce({ count: 3 }) // both reasoningCanonical and reasoningEffort null
      .mockResolvedValueOnce({ count: 1 }) // reasoningCanonical null only
      .mockResolvedValueOnce({ count: 2 }) // reasoning already present

    const result = await reconcileObservation({
      tenantId: 'tnt_1',
      id: 'aiobs_1',
      action: 'resolve',
      modelKey: 'gemini-4-neon',
      note: 'Exact catalogue reconciliation',
      now: 1796500000n,
    })

    expect(result?.executionsUpdated).toBe(6)
    expect(mockDb.execution.updateMany).toHaveBeenCalledTimes(3)
    expect(mockDb.execution.updateMany).toHaveBeenNthCalledWith(1, {
      where: expect.objectContaining({
        tenantId: 'tnt_1',
        canonicalModelKey: null,
        harnessKey: 'antigravity',
        routeKey: null,
        reasoningCanonical: null,
        reasoningEffort: null,
      }),
      data: {
        canonicalModelKey: 'gemini-4-neon',
        modelFamily: 'gemini-neon',
        modelDeveloperOrgKey: 'google',
        modelProviderKey: 'google',
        reasoningCanonical: 'high',
        reasoningEffort: 'high',
      },
    })
    expect(mockDb.execution.updateMany).toHaveBeenNthCalledWith(2, {
      where: expect.objectContaining({
        tenantId: 'tnt_1',
        canonicalModelKey: null,
        reasoningCanonical: null,
      }),
      data: {
        canonicalModelKey: 'gemini-4-neon',
        modelFamily: 'gemini-neon',
        modelDeveloperOrgKey: 'google',
        modelProviderKey: 'google',
        reasoningCanonical: 'high',
      },
    })
    expect(mockDb.execution.updateMany).toHaveBeenNthCalledWith(3, {
      where: expect.objectContaining({
        tenantId: 'tnt_1',
        canonicalModelKey: null,
      }),
      data: {
        canonicalModelKey: 'gemini-4-neon',
        modelFamily: 'gemini-neon',
        modelDeveloperOrgKey: 'google',
        modelProviderKey: 'google',
      },
    })
  })

  it('does not touch reasoning columns when the harness does not have effortInModelId', async () => {
    const obs = {
      id: 'aiobs_2',
      tenantId: 'tnt_1',
      rawModelIdentifier: 'qwen-4-max',
      harnessKey: 'opencode',
      routeKey: 'native',
      reportedProviderKey: null,
    }
    const model = {
      id: 'aimod_2',
      key: 'qwen-4-max',
      familyKey: 'qwen',
      developerOrgKey: 'alibaba',
      providerKey: 'alibaba',
    }
    mockDb.aiModelObservation.findFirst.mockResolvedValue(obs)
    mockDb.aiModel.findUnique.mockResolvedValue(model)
    mockDb.aiModelObservation.update.mockResolvedValue(obs)
    mockDb.aiHarness.findUnique.mockResolvedValue({ effortInModelId: false })
    mockDb.execution.updateMany.mockResolvedValueOnce({ count: 4 })

    const result = await reconcileObservation({
      tenantId: 'tnt_1',
      id: 'aiobs_2',
      action: 'resolve',
      modelKey: 'qwen-4-max',
      now: 1796500000n,
    })

    expect(result?.executionsUpdated).toBe(4)
    expect(mockDb.execution.updateMany).toHaveBeenCalledTimes(1)
    expect(mockDb.execution.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tnt_1',
        canonicalModelKey: null,
        harnessKey: 'opencode',
        routeKey: 'native',
      }),
      data: {
        canonicalModelKey: 'qwen-4-max',
        modelFamily: 'qwen',
        modelDeveloperOrgKey: 'alibaba',
        modelProviderKey: 'alibaba',
      },
    })
  })

  it('does not backfill when reportedProviderKey is set', async () => {
    const obs = {
      id: 'aiobs_3',
      tenantId: 'tnt_1',
      rawModelIdentifier: 'custom-model',
      harnessKey: 'opencode',
      routeKey: null,
      reportedProviderKey: 'azure',
    }
    mockDb.aiModelObservation.findFirst.mockResolvedValue(obs)
    mockDb.aiModel.findUnique.mockResolvedValue({
      id: 'aimod_3',
      key: 'gpt-6-sol',
      familyKey: 'gpt-6',
      developerOrgKey: 'openai',
      providerKey: 'openai',
    })
    mockDb.aiModelObservation.update.mockResolvedValue(obs)

    const result = await reconcileObservation({
      tenantId: 'tnt_1',
      id: 'aiobs_3',
      action: 'resolve',
      modelKey: 'gpt-6-sol',
      now: 1796500000n,
    })

    expect(result?.executionsUpdated).toBe(0)
    expect(mockDb.execution.updateMany).not.toHaveBeenCalled()
  })
})

describe('reconcileAllExactObservations paging', () => {
  it('pages through all candidates until nextCursor is null and sums examined, resolved, and executionsUpdated', async () => {
    vi.resetModules()
    vi.doMock('../ai-catalog.resolver.js', () => resolverMocks)
    vi.doMock('../ai-catalog.repository.js', () => repoMocks)

    const { reconcileAllExactObservations } =
      await import('../ai-catalog.reconciliation.js')

    repoMocks.listReconciliationCandidates
      .mockResolvedValueOnce([
        {
          id: 'aiobs_1',
          tenantId: 'tnt_1',
          rawModelIdentifier: 'gemini-4-neon-high',
          harnessKey: 'antigravity',
          routeKey: null,
          reportedProviderKey: null,
        },
        {
          id: 'aiobs_2',
          tenantId: 'tnt_1',
          rawModelIdentifier: 'still-unknown',
          harnessKey: 'opencode',
          routeKey: null,
          reportedProviderKey: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'aiobs_3',
          tenantId: 'tnt_1',
          rawModelIdentifier: 'gpt-6.2-sol',
          harnessKey: 'codex-cli',
          routeKey: null,
          reportedProviderKey: null,
        },
      ])

    resolverMocks.resolveCatalogModel.mockImplementation(
      async (input: { rawModelIdentifier: string }) => {
        if (input.rawModelIdentifier === 'gemini-4-neon-high') {
          return { canonicalModelKey: 'gemini-4-neon', impliedEffort: 'high' }
        }
        if (input.rawModelIdentifier === 'gpt-6.2-sol') {
          return { canonicalModelKey: 'gpt-6.2-sol', impliedEffort: null }
        }
        return { canonicalModelKey: null, impliedEffort: null }
      }
    )

    repoMocks.reconcileObservation
      .mockResolvedValueOnce({
        observation: { id: 'aiobs_1' },
        executionsUpdated: 4,
      })
      .mockResolvedValueOnce({
        observation: { id: 'aiobs_3' },
        executionsUpdated: 2,
      })

    const totals = await reconcileAllExactObservations(2)

    expect(totals).toEqual({
      examined: 3,
      resolved: 2,
      executionsUpdated: 6,
    })
    expect(repoMocks.listReconciliationCandidates).toHaveBeenCalledTimes(2)
    expect(repoMocks.listReconciliationCandidates).toHaveBeenNthCalledWith(
      1,
      2,
      undefined
    )
    expect(repoMocks.listReconciliationCandidates).toHaveBeenNthCalledWith(
      2,
      2,
      'aiobs_2'
    )
  })
})

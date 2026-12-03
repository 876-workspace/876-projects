import { beforeEach, describe, expect, it, vi } from 'vitest'

const { fakeDb } = vi.hoisted(() => ({
  fakeDb: {
    aiDiscoveredHarnessModel: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    aiModelObservation: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    aiModel: {
      findUnique: vi.fn(),
    },
    execution: {
      updateMany: vi.fn(),
    },
  },
}))

vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => fakeDb,
  withCatalogTransaction: async <T>(work: () => Promise<T>) => work(),
}))

import {
  backfillDiscoveredModelsForResolution,
  markMissingDiscoveredHarnessModels,
  upsertDiscoveredHarnessModel,
} from '../ai-catalog.discovered-repository.js'
import { reconcileObservation } from '../ai-catalog.observation-repository.js'

function createUpsertInput(
  overrides: Partial<Parameters<typeof upsertDiscoveredHarnessModel>[0]> = {}
): Parameters<typeof upsertDiscoveredHarnessModel>[0] {
  return {
    id: 'aidhm_1',
    tenantId: 'tnt_1',
    machineId: 'machine_1',
    harnessKey: 'codex-cli',
    accountRef: 'acct_1',
    rawModelIdentifier: 'gpt-6-astra',
    canonicalModelKey: 'gpt-6-astra',
    observationId: null,
    source: 'probe',
    harnessVersion: '1.2.0',
    loginFingerprint: 'fp_1',
    configLocation: '~/.codex',
    firstSeenAt: 1_750_000_500n,
    lastSeenAt: 1_750_000_500n,
    createdAt: 1_750_000_500n,
    updatedAt: 1_750_000_500n,
    ...overrides,
  }
}

describe('ai-catalog discovered repository and observation backfill', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('creates a new discovered harness model with incoming source and lastSeenAt when none exists', async () => {
    const input = createUpsertInput({
      source: 'config',
      lastSeenAt: 1_750_000_400n,
    })
    fakeDb.aiDiscoveredHarnessModel.findUnique.mockResolvedValue(null)
    fakeDb.aiDiscoveredHarnessModel.upsert.mockResolvedValue({
      ...input,
      status: 'active',
    })

    const saved = await upsertDiscoveredHarnessModel(input)

    expect(saved.source).toBe('config')
    expect(saved.lastSeenAt).toBe(1_750_000_400n)
    expect(fakeDb.aiDiscoveredHarnessModel.findUnique).toHaveBeenCalledTimes(1)
    expect(fakeDb.aiDiscoveredHarnessModel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { ...input, status: 'active' },
        update: expect.objectContaining({
          source: 'config',
          lastSeenAt: 1_750_000_400n,
          status: 'active',
        }),
      })
    )
  })

  it.each([
    ['probe', 'launch'],
    ['probe', 'config'],
    ['launch', 'config'],
  ] as const)(
    'keeps existing higher-precedence source %s when a lower-precedence %s report arrives',
    async (existingSource, incomingSource) => {
      const input = createUpsertInput({
        source: incomingSource,
        lastSeenAt: 1_750_000_600n,
      })
      fakeDb.aiDiscoveredHarnessModel.findUnique.mockResolvedValue({
        source: existingSource,
        lastSeenAt: 1_750_000_500n,
      })
      fakeDb.aiDiscoveredHarnessModel.upsert.mockImplementation(
        async ({ update }: { update: Record<string, unknown> }) => ({
          ...input,
          ...update,
        })
      )

      const saved = await upsertDiscoveredHarnessModel(input)

      expect(saved.source).toBe(existingSource)
      expect(fakeDb.aiDiscoveredHarnessModel.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            source: existingSource,
          }),
        })
      )
    }
  )

  it.each([
    ['config', 'launch'],
    ['config', 'probe'],
    ['launch', 'probe'],
  ] as const)(
    'upgrades existing source %s to higher-precedence incoming source %s',
    async (existingSource, incomingSource) => {
      const input = createUpsertInput({
        source: incomingSource,
        lastSeenAt: 1_750_000_600n,
      })
      fakeDb.aiDiscoveredHarnessModel.findUnique.mockResolvedValue({
        source: existingSource,
        lastSeenAt: 1_750_000_500n,
      })
      fakeDb.aiDiscoveredHarnessModel.upsert.mockImplementation(
        async ({ update }: { update: Record<string, unknown> }) => ({
          ...input,
          ...update,
        })
      )

      const saved = await upsertDiscoveredHarnessModel(input)

      expect(saved.source).toBe(incomingSource)
      expect(fakeDb.aiDiscoveredHarnessModel.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({
            source: incomingSource,
          }),
        })
      )
    }
  )

  it('never moves lastSeenAt backwards when an older report arrives', async () => {
    const input = createUpsertInput({
      source: 'probe',
      lastSeenAt: 1_750_000_200n,
      updatedAt: 1_750_000_700n,
    })
    fakeDb.aiDiscoveredHarnessModel.findUnique.mockResolvedValue({
      source: 'probe',
      lastSeenAt: 1_750_000_500n,
    })
    fakeDb.aiDiscoveredHarnessModel.upsert.mockImplementation(
      async ({ update }: { update: Record<string, unknown> }) => ({
        ...input,
        ...update,
      })
    )

    const saved = await upsertDiscoveredHarnessModel(input)

    expect(saved.lastSeenAt).toBe(1_750_000_500n)
    expect(fakeDb.aiDiscoveredHarnessModel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          lastSeenAt: 1_750_000_500n,
          updatedAt: 1_750_000_700n,
        }),
      })
    )
  })

  it('advances lastSeenAt when a newer report arrives', async () => {
    const input = createUpsertInput({
      source: 'probe',
      lastSeenAt: 1_750_000_900n,
      updatedAt: 1_750_000_950n,
    })
    fakeDb.aiDiscoveredHarnessModel.findUnique.mockResolvedValue({
      source: 'probe',
      lastSeenAt: 1_750_000_500n,
    })
    fakeDb.aiDiscoveredHarnessModel.upsert.mockImplementation(
      async ({ update }: { update: Record<string, unknown> }) => ({
        ...input,
        ...update,
      })
    )

    const saved = await upsertDiscoveredHarnessModel(input)

    expect(saved.lastSeenAt).toBe(1_750_000_900n)
    expect(fakeDb.aiDiscoveredHarnessModel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          lastSeenAt: 1_750_000_900n,
        }),
      })
    )
  })

  it('marks nothing missing when activeRawModelIdentifiers is empty', async () => {
    const count = await markMissingDiscoveredHarnessModels({
      tenantId: 'tnt_1',
      machineId: 'machine_1',
      harnessKey: 'codex-cli',
      accountRef: 'acct_1',
      activeRawModelIdentifiers: [],
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_1',
      now: 1_750_000_100n,
    })

    expect(count).toBe(0)
    expect(fakeDb.aiDiscoveredHarnessModel.findMany).not.toHaveBeenCalled()
    expect(fakeDb.aiDiscoveredHarnessModel.updateMany).not.toHaveBeenCalled()
  })

  it('marks omitted probe rows and stale-context launch rows missing while keeping same-context launch rows', async () => {
    fakeDb.aiDiscoveredHarnessModel.findMany.mockResolvedValue([
      {
        id: 'aidhm_probe_removed',
        source: 'probe',
        harnessVersion: '1.0.0',
        loginFingerprint: 'fp_1',
      },
      {
        id: 'aidhm_launch_same_ctx',
        source: 'launch',
        harnessVersion: '1.0.0',
        loginFingerprint: 'fp_1',
      },
      {
        id: 'aidhm_launch_old_login',
        source: 'launch',
        harnessVersion: '1.0.0',
        loginFingerprint: 'fp_old',
      },
      {
        id: 'aidhm_config_old_version',
        source: 'config',
        harnessVersion: '0.9.0',
        loginFingerprint: 'fp_1',
      },
    ])
    fakeDb.aiDiscoveredHarnessModel.updateMany.mockResolvedValue({ count: 3 })

    const count = await markMissingDiscoveredHarnessModels({
      tenantId: 'tnt_1',
      machineId: 'machine_1',
      harnessKey: 'codex-cli',
      accountRef: 'acct_1',
      activeRawModelIdentifiers: ['gpt-6-astra'],
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_1',
      now: 1_750_000_100n,
    })

    expect(count).toBe(3)
    expect(fakeDb.aiDiscoveredHarnessModel.updateMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: [
            'aidhm_probe_removed',
            'aidhm_launch_old_login',
            'aidhm_config_old_version',
          ],
        },
      },
      data: {
        status: 'missing',
        updatedAt: 1_750_000_100n,
      },
    })
  })

  it('backfills discovered harness models when an observation is resolved', async () => {
    fakeDb.aiModelObservation.findFirst.mockResolvedValue({
      id: 'aiobs_1',
      tenantId: 'tnt_1',
      rawModelIdentifier: 'gpt-7-canary',
      harnessKey: 'codex-cli',
      routeKey: null,
      reportedProviderKey: null,
    })
    fakeDb.aiModel.findUnique.mockResolvedValue({
      id: 'aimdl_1',
      key: 'gpt-7',
      family: 'gpt-7',
      developerOrgKey: 'openai',
      providerKey: 'openai',
    })
    fakeDb.aiModelObservation.update.mockResolvedValue({
      id: 'aiobs_1',
      resolutionStatus: 'resolved',
      resolvedModelKey: 'gpt-7',
    })
    fakeDb.execution.updateMany.mockResolvedValue({ count: 0 })
    fakeDb.aiDiscoveredHarnessModel.updateMany.mockResolvedValue({ count: 2 })

    const row = await reconcileObservation({
      tenantId: 'tnt_1',
      id: 'aiobs_1',
      action: 'resolve',
      modelKey: 'gpt-7',
      now: 1_750_000_200n,
    })

    expect(row?.resolvedModelKey).toBe('gpt-7')
    expect(fakeDb.aiDiscoveredHarnessModel.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tnt_1',
        canonicalModelKey: null,
        OR: [
          { observationId: 'aiobs_1' },
          {
            harnessKey: 'codex-cli',
            rawModelIdentifier: 'gpt-7-canary',
          },
        ],
      },
      data: {
        canonicalModelKey: 'gpt-7',
        updatedAt: 1_750_000_200n,
      },
    })
  })

  it('backfills by observationId alone when observation has no harnessKey', async () => {
    fakeDb.aiDiscoveredHarnessModel.updateMany.mockResolvedValue({ count: 1 })

    await backfillDiscoveredModelsForResolution({
      tenantId: 'tnt_1',
      observationId: 'aiobs_2',
      harnessKey: null,
      rawModelIdentifier: 'custom-model',
      canonicalModelKey: 'canonical-model',
      now: 1_750_000_300n,
    })

    expect(fakeDb.aiDiscoveredHarnessModel.updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tnt_1',
        canonicalModelKey: null,
        OR: [{ observationId: 'aiobs_2' }],
      },
      data: {
        canonicalModelKey: 'canonical-model',
        updatedAt: 1_750_000_300n,
      },
    })
  })
})

import { usageWindowStatus } from '@876/projects/usage-ledger'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../db/generated/prisma/client.js'
import {
  usageSummaryQuerySchema,
  limitSnapshotInputSchema,
} from '@876/projects'

const m = vi.hoisted(() => ({
  createMany: vi.fn(),
  findMany: vi.fn(),
  findFirst: vi.fn(),
  deleteMany: vi.fn(),
  queryRaw: vi.fn(),
  executionFind: vi.fn(),
  executionFindMany: vi.fn(),
  executionUsageFind: vi.fn(),
  pricingFind: vi.fn(),
  modelFind: vi.fn(),
  routeFindUnique: vi.fn(),
  routeFindMany: vi.fn(),
  runFindFirst: vi.fn(),
  issueFindFirst: vi.fn(),
  goalFindFirst: vi.fn(),
  projectFind: vi.fn(),
  snapshotFind: vi.fn(),
  snapshotFindMany: vi.fn(),
  snapshotCreate: vi.fn(),
  snapshotUpdate: vi.fn(),
  upsertExecutionUsage: vi.fn(),
  findExecutionIdsWithDescendants: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveRun: vi.fn(),
  findOpenParentExecutionIds: vi.fn(),
  createExecutionNotice: vi.fn(),
  clearBucketRouteSuspensions: vi.fn(),
  listAccounts: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveCatalogModel: vi.fn(),
  resolveForProject: vi.fn(),
  recordReading: vi.fn(),
}))

vi.mock('../../db/index.js', () => {
  const client = {
    usageObservation: {
      createMany: m.createMany,
      findMany: m.findMany,
      findFirst: m.findFirst,
      deleteMany: m.deleteMany,
    },
    execution: { findFirst: m.executionFind, findMany: m.executionFindMany },
    executionUsage: { findFirst: m.executionUsageFind },
    $queryRaw: m.queryRaw,
    $transaction: async (
      opsOrFn: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)
    ) =>
      typeof opsOrFn === 'function' ? opsOrFn(client) : Promise.all(opsOrFn),
    aiModelRoutePricing: { findMany: m.pricingFind },
    aiModel: { findFirst: m.modelFind },
    aiRoute: { findUnique: m.routeFindUnique, findMany: m.routeFindMany },
    run: { findFirst: m.runFindFirst },
    issue: { findFirst: m.issueFindFirst },
    goal: { findFirst: m.goalFindFirst },
    project: { findFirst: m.projectFind },
    agentLimitSnapshot: {
      findFirst: m.snapshotFind,
      findMany: m.snapshotFindMany,
      create: m.snapshotCreate,
      updateMany: m.snapshotUpdate,
    },
  }
  return { prisma: client }
})
vi.mock('./delivery.repository.js', () => ({
  upsertExecutionUsage: m.upsertExecutionUsage,
  findExecutionIdsWithDescendants: m.findExecutionIdsWithDescendants,
  retrieveExecution: m.retrieveExecution,
  retrieveRun: m.retrieveRun,
  findOpenParentExecutionIds: m.findOpenParentExecutionIds,
  createExecutionNotice: m.createExecutionNotice,
  clearBucketRouteSuspensions: m.clearBucketRouteSuspensions,
}))
vi.mock('./delivery.usage-history.js', () => ({
  recordReadingIfChanged: m.recordReading,
}))
vi.mock('./delivery.accounts-repository.js', () => ({
  listAccounts: m.listAccounts,
}))
vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: m.resolveEnabledTenant,
}))
vi.mock('../ai-catalog/index.js', () => ({
  resolveCatalogModel: m.resolveCatalogModel,
}))
vi.mock('../preferences/index.js', () => ({
  resolveForProject: m.resolveForProject,
}))

import {
  checkBudgets,
  executionServiceTier,
  getExecutionUsage,
  observationCacheSavings,
  observationCost,
  pricingRowsFor,
  recordClientUsage,
  recordLimitSnapshots,
  recordUsage,
  usageByRun,
  usageSummary,
} from './delivery.usage.js'
import { loadModelsDevSnapshot } from '../ai-catalog/sources/models-dev.snapshot.js'
import { parseModelsDevCatalog } from '../ai-catalog/sources/models-dev.js'
import { mapModelsDevCatalog } from '../ai-catalog/sources/models-dev.mapping.js'
import { extractModelsDevPricing } from '../ai-catalog/sources/pricing.js'
import {
  buildFleetAccounts,
  buildUsageAccountLimits,
} from './delivery.quota-windows.js'

const observation = {
  source: 'live-event' as const,
  sourceEventId: 'e1',
  rawModel: 'claude-x',
  inputTokens: 1_000_000,
  cachedInputTokens: 200_000,
  cacheWriteTokens: 0,
  outputTokens: 100_000,
  reasoningTokens: 0,
  quality: 'reported' as const,
  observedAt: 1000,
}

function stored(overrides: Record<string, unknown> = {}) {
  return {
    ...observation,
    executionId: 'ex1',
    runId: 'r1',
    projectId: 'p1',
    harnessKey: 'claude-code',
    modelKey: 'claude-x',
    rawModel: 'claude-x',
    source: 'live-event',
    sourceFingerprint: null,
    reportedCost: null,
    observedAt: 1000n,
    ...overrides,
  }
}

const price = {
  id: 'price_1',
  modelKey: 'claude-x',
  routeKey: 'direct:anthropic',
  providerKey: 'anthropic',
  serviceTier: null,
  pricingRules: [],
  inputPerMillion: new Prisma.Decimal(3),
  outputPerMillion: new Prisma.Decimal(15),
  cachedInputPerMillion: new Prisma.Decimal('0.3'),
  cacheWritePerMillion: null,
  reasoningPerMillion: null,
  currency: 'USD',
  effectiveFrom: 0n,
  effectiveTo: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  m.resolveEnabledTenant.mockResolvedValue({ data: { id: 't1' }, error: null })
  m.retrieveExecution.mockResolvedValue({
    id: 'ex1',
    runId: 'r1',
    harnessKey: 'claude-code',
    modelKey: 'claude-x',
    rawModelIdentifier: 'claude-x',
  })
  m.retrieveRun.mockResolvedValue({ projectId: 'p1' })
  m.resolveCatalogModel.mockResolvedValue({ canonicalModelKey: 'claude-x' })
  m.executionFind.mockResolvedValue({
    routeKey: 'native',
    runtimeConfiguration: null,
  })
  m.executionFindMany.mockResolvedValue([
    {
      id: 'ex1',
      routeKey: 'native',
      reasoningCanonical: 'high',
      runtimeConfiguration: null,
      harnessSession: { userId: 'u1' },
      usage: null,
    },
  ])
  m.executionUsageFind.mockResolvedValue(null)
  m.modelFind.mockResolvedValue({ providerKey: 'anthropic' })
  m.routeFindUnique.mockResolvedValue({
    key: 'native',
    kind: 'native',
    gatewayProviderKey: null,
  })
  m.routeFindMany.mockResolvedValue([
    { key: 'native', kind: 'native', gatewayProviderKey: null },
  ])
  m.findExecutionIdsWithDescendants.mockResolvedValue(['ex1'])
  m.pricingFind.mockResolvedValue([price])
  m.createMany.mockResolvedValue({ count: 1 })
  m.findMany.mockResolvedValue([stored()])
  m.findFirst.mockResolvedValue(null)
  m.queryRaw.mockResolvedValue([{ id: 'ex1' }])
  m.snapshotFindMany.mockResolvedValue([])
  m.listAccounts.mockResolvedValue([])
  m.clearBucketRouteSuspensions.mockResolvedValue(0)
  m.resolveForProject.mockResolvedValue([])
  m.projectFind.mockResolvedValue({ name: 'Project Alpha' })
  m.findOpenParentExecutionIds.mockResolvedValue(['ex_parent'])
  m.createExecutionNotice.mockImplementation(async (n) => n)
})

describe('recordUsage', () => {
  it('counts duplicates and keeps the rollup unchanged', async () => {
    const first = await recordUsage('org', 'ex1', {
      observations: [observation],
    })
    m.createMany.mockResolvedValue({ count: 0 })
    const second = await recordUsage('org', 'ex1', {
      observations: [observation],
    })
    expect(first.data?.inserted).toBe(1)
    expect(second.data).toMatchObject({ inserted: 0, duplicates: 1 })
    expect(second.data?.rollup).toEqual(first.data?.rollup)
    expect(m.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true })
    )
    // The duplicate post inserted nothing, so no budget work is done for it.
    expect(m.resolveForProject).toHaveBeenCalledTimes(1)
  })

  it('stores rows with the Execution model as the fallback and rolls up only reported and estimated quality', async () => {
    const { rawModel: _rawModel, ...withoutModel } = observation
    await recordUsage('org', 'ex1', { observations: [withoutModel] })
    expect(m.createMany.mock.calls[0]![0].data[0]).toMatchObject({
      tenantId: 't1',
      executionId: 'ex1',
      projectId: 'p1',
      rawModel: 'claude-x',
      modelKey: 'claude-x',
    })
    expect(m.resolveCatalogModel).toHaveBeenCalledWith(
      expect.objectContaining({ rawModelIdentifier: 'claude-x' })
    )
    expect(m.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        executionId: 'ex1',
        quality: { in: ['reported', 'estimated'] },
      },
    })
  })

  it('checks budgets with the organization id, not the tenant id', async () => {
    await recordUsage('org', 'ex1', { observations: [observation] })
    expect(m.resolveForProject).toHaveBeenCalledWith('org', 'p1', [
      'usage.budget',
    ])
  })

  it('writes cacheReads and counts a client report only when nothing else describes the Execution', async () => {
    m.findMany.mockResolvedValue([
      stored(),
      stored({ source: 'client-report', inputTokens: 5_000_000 }),
    ])
    const result = await recordUsage('org', 'ex1', {
      observations: [observation],
    })
    expect(result.data?.rollup).toMatchObject({
      inputTokens: 1_000_000,
      requestCount: 1,
    })
    expect(m.upsertExecutionUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        cacheWrites: 0,
        cacheReads: 200_000,
        cachedInputTokens: 200_000,
        inputTokens: 1_000_000,
      }),
      expect.anything()
    )
    expect(m.upsertExecutionUsage.mock.calls[0]![0]).not.toHaveProperty(
      'cacheWriteTokens'
    )

    m.findMany.mockResolvedValue([
      stored({ source: 'client-report', inputTokens: 5_000_000 }),
    ])
    const only = await recordUsage('org', 'ex1', {
      observations: [observation],
    })
    expect(only.data?.rollup.inputTokens).toBe(5_000_000)
  })

  it('reports unpriced observations instead of presenting a partial total', async () => {
    m.findMany.mockResolvedValue([
      stored(),
      stored({ modelKey: null, rawModel: 'mystery', inputTokens: 10 }),
    ])
    const result = await recordUsage('org', 'ex1', {
      observations: [observation],
    })
    expect(result.data?.rollup.calculatedCost).toBeNull()
    expect(result.data?.rollup.calculatedCurrency).toBeNull()
    expect(result.data?.rollup.pricingId).toBeNull()
    expect(result.data?.rollup.unpricedObservations).toBe(1)
  })

  it('prices tokens with Decimal arithmetic', async () => {
    const result = await recordUsage('org', 'ex1', {
      observations: [observation],
    })
    expect(result.data?.rollup.calculatedCost).toBe('3.96')
    expect(result.data?.rollup.calculatedCurrency).toBe('USD')
    expect(result.data?.rollup.pricingId).toBe('price_1')
  })

  it('bills cache writes once and never goes negative', () => {
    const writePrice = {
      ...price,
      cacheWritePerMillion: new Prisma.Decimal('3.75'),
    }
    // input 1500 = 1000 plain + 300 read + 200 write.
    expect(
      observationCost(
        {
          inputTokens: 1500,
          cachedInputTokens: 300,
          cacheWriteTokens: 200,
          outputTokens: 0,
        },
        writePrice
      ).toString()
    ).toBe('0.00384')
    expect(
      observationCost(
        {
          inputTokens: 0,
          cachedInputTokens: 500,
          cacheWriteTokens: 0,
          outputTokens: 0,
        },
        writePrice
      ).toString()
    ).toBe('0.00015')
  })

  it('leaves the calculated cost null without a price and keeps the reported cost', async () => {
    m.pricingFind.mockResolvedValue([])
    m.findMany.mockResolvedValue([
      stored({ reportedCost: new Prisma.Decimal('1.5') }),
    ])
    const result = await recordUsage('org', 'ex1', {
      observations: [observation],
    })
    expect(result.data?.rollup.calculatedCost).toBeNull()
    expect(result.data?.rollup.reportedCost).toBe('1.5')
  })
})

describe('recordClientUsage', () => {
  it('replaces its one observation so repeats stay idempotent', async () => {
    await recordClientUsage('t1', 'ex1', { outputTokens: 5, durationMs: 9 })
    await recordClientUsage('t1', 'ex1', { outputTokens: 5, durationMs: 9 })
    expect(m.deleteMany).toHaveBeenCalledTimes(2)
    expect(m.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', executionId: 'ex1', source: 'client-report' },
    })
    const rows = m.createMany.mock.calls.map((c) => c[0].data)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveLength(1)
    expect(rows[0][0]).toMatchObject({
      source: 'client-report',
      sourceEventId: 'client:ex1',
      quality: 'reported',
      rawModel: 'claude-x',
      modelKey: 'claude-x',
    })
    expect(m.upsertExecutionUsage).toHaveBeenCalledWith(
      expect.objectContaining({ durationMs: 9 }),
      expect.anything()
    )
  })

  it('preserves previously reported client usage fields on partial updates', async () => {
    const previousCost = new Prisma.Decimal('0.12345678')
    const existingRow = stored({
      source: 'client-report',
      inputTokens: 1000,
      cachedInputTokens: 100,
      cacheWriteTokens: 50,
      outputTokens: 300,
      reasoningTokens: 25,
      reportedCost: previousCost,
    })
    m.findFirst.mockResolvedValueOnce(existingRow)
    m.findMany.mockResolvedValueOnce([{ ...existingRow, outputTokens: 350 }])
    m.executionUsageFind.mockResolvedValueOnce({ reportedCurrency: 'EUR' })
    await recordClientUsage('t1', 'ex1', { outputTokens: 350 })
    expect(m.queryRaw).toHaveBeenCalledOnce()
    expect(m.findFirst).toHaveBeenCalledWith({
      where: { tenantId: 't1', executionId: 'ex1', source: 'client-report' },
    })
    const inserted = m.createMany.mock.calls[0]![0].data[0]
    expect(inserted).toMatchObject({
      source: 'client-report',
      inputTokens: 1000,
      cachedInputTokens: 100,
      cacheWriteTokens: 50,
      outputTokens: 350,
      reasoningTokens: 25,
      reportedCost: previousCost,
    })
    expect(m.upsertExecutionUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        reportedCost: previousCost,
        reportedCurrency: 'EUR',
      }),
      expect.anything()
    )
  })

  it('records cacheReads when cachedInputTokens is omitted', async () => {
    m.findFirst.mockResolvedValueOnce(null)
    m.findMany.mockResolvedValueOnce([
      stored({
        source: 'client-report',
        inputTokens: 1000,
        cachedInputTokens: 400,
        outputTokens: 100,
      }),
    ])
    await recordClientUsage('t1', 'ex1', {
      inputTokens: 1000,
      cacheReads: 400,
      outputTokens: 100,
    })
    const inserted = m.createMany.mock.calls[0]![0].data[0]
    expect(inserted).toMatchObject({
      inputTokens: 1000,
      cachedInputTokens: 400,
      outputTokens: 100,
    })
    expect(m.upsertExecutionUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        cachedInputTokens: 400,
        cacheReads: 400,
      }),
      expect.anything()
    )
  })

  it('clears stale reportedCurrency when direct observations supersede reportedCost with null', async () => {
    m.executionUsageFind.mockResolvedValueOnce({ reportedCurrency: 'EUR' })
    m.findMany.mockResolvedValueOnce([
      stored({ source: 'live-event', reportedCost: null }),
    ])
    await recordUsage('org', 'ex1', { observations: [observation] })
    expect(m.upsertExecutionUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        reportedCost: null,
        reportedCurrency: null,
      }),
      expect.anything()
    )
  })
})

describe('recordClientUsage with a malformed report', () => {
  it('skips it instead of failing the Execution update', async () => {
    await expect(
      recordClientUsage('t1', 'ex1', {
        outputTokens: 1,
        reportedCost: Infinity,
      })
    ).resolves.toBeUndefined()
    expect(m.createMany).not.toHaveBeenCalled()
  })
})

describe('recordLimitSnapshots', () => {
  const snapshot = {
    observedOnMachineId: 'h',
    harnessKey: 'claude-code',
    accountRef: 'a'.repeat(64),
    windowKind: 'weekly' as const,
    bucket: 'claude',
    windowMinutes: 10080,
    state: 'available' as const,
    provenance: 'reported' as const,
    scopeModel: null,
    usedPercent: 10,
    resetsAt: null,
    observedAt: 5,
  }

  it('creates then replaces values for the same key', async () => {
    m.snapshotFind.mockResolvedValueOnce(null)
    await recordLimitSnapshots('org', { snapshots: [snapshot] })
    expect(m.snapshotCreate).toHaveBeenCalledOnce()
    m.snapshotFind.mockResolvedValueOnce({ id: 'lmtsnap_1', observedAt: 5n })
    await recordLimitSnapshots('org', {
      snapshots: [{ ...snapshot, usedPercent: 40 }],
    })
    expect(m.snapshotUpdate).toHaveBeenCalledWith({
      where: {
        id: 'lmtsnap_1',
        tenantId: 't1',
        OR: [{ observedAt: { lt: 5n } }, { observedAt: 5n, cleared: false }],
      },
      data: expect.objectContaining({ usedPercent: 40 }),
    })
  })

  it('refreshes only the time when the same reading is read again', async () => {
    const stored = {
      id: 'lmtsnap_1',
      observedAt: 5n,
      cleared: false,
      state: 'available',
      usedPercent: 10,
      used: null,
      limit: null,
      resetsAt: null,
      observedOnMachineId: 'h',
    }
    m.snapshotFind.mockResolvedValueOnce(stored)
    await recordLimitSnapshots('org', {
      snapshots: [{ ...snapshot, observedOnMachineId: 'other', observedAt: 9 }],
    })
    expect(m.snapshotUpdate).toHaveBeenCalledWith({
      where: expect.objectContaining({ id: 'lmtsnap_1' }),
      data: {
        observedAt: 9n,
        observedOnMachineId: 'other',
        receivedAt: expect.any(BigInt),
        unreadableReason: null,
        unreadableAt: null,
      },
    })
    expect(m.recordReading).not.toHaveBeenCalled()
  })

  it('treats redelivery of the same reading as a no-op', async () => {
    m.snapshotFind.mockResolvedValueOnce({
      id: 'lmtsnap_1',
      observedAt: 5n,
      cleared: false,
      state: 'available',
      usedPercent: 10,
      used: null,
      limit: null,
      resetsAt: null,
      observedOnMachineId: 'h',
    })
    await recordLimitSnapshots('org', { snapshots: [snapshot] })
    expect(m.snapshotUpdate).not.toHaveBeenCalled()
    expect(m.snapshotCreate).not.toHaveBeenCalled()
    expect(m.recordReading).not.toHaveBeenCalled()
  })

  it('offers history a changed reading and finds an account-wide window by null, never any', async () => {
    m.snapshotFind.mockResolvedValueOnce(null)
    const { scopeModel: _omitted, ...withoutScope } = snapshot
    await recordLimitSnapshots('org', {
      snapshots: [withoutScope as typeof snapshot],
    })
    expect(m.snapshotFind).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ scopeModel: null }),
      })
    )
    expect(m.recordReading).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeModel: null,
        accountRef: snapshot.accountRef,
      }),
      expect.objectContaining({ usedPercent: 10, observedAt: 5n })
    )
  })

  it('marks the stored reading unreadable without making it look newer', async () => {
    m.snapshotFind.mockResolvedValueOnce({
      id: 'lmtsnap_1',
      observedAt: 5n,
      cleared: false,
      observedOnMachineId: 'h',
      unreadableAt: null,
    })
    await recordLimitSnapshots('org', {
      snapshots: [
        { ...snapshot, unreadableReason: 'auth-required', unreadableAt: 800 },
      ],
    })
    expect(m.snapshotUpdate).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'lmtsnap_1', tenantId: 't1', observedAt: 5n },
      data: { unreadableReason: 'auth-required', unreadableAt: 800n },
    })
    expect(m.recordReading).not.toHaveBeenCalled()
  })

  describe('a failed read', () => {
    const readAt = 100_000
    const stored = {
      id: 'lmtsnap_1',
      observedAt: BigInt(readAt),
      cleared: false,
      state: 'available',
      usedPercent: 10,
      used: null,
      limit: null,
      resetsAt: null,
      observedOnMachineId: 'h',
      unreadableAt: null,
    }
    const fail = async (
      machine: string,
      minutesLater: number,
      overrides: Record<string, unknown> = {}
    ) => {
      m.snapshotUpdate.mockClear()
      m.snapshotFind.mockResolvedValueOnce(stored)
      await recordLimitSnapshots('org', {
        snapshots: [
          {
            ...snapshot,
            observedAt: readAt,
            observedOnMachineId: machine,
            unreadableReason: 'reader-failed',
            unreadableAt: readAt + minutesLater * 60,
            ...overrides,
          },
        ],
      })
      return m.snapshotUpdate.mock.calls.length
    }

    it.each([
      ['another machine leaves a 5 minute old reading alone', 'other', 5, 0],
      ['another machine marks a 20 minute old reading', 'other', 20, 1],
      ['the same machine marks a 5 minute old reading', 'h', 5, 1],
    ])('on %s', async (_name, machine, minutes, updates) => {
      expect(await fail(machine, minutes)).toBe(updates)
    })

    it('on another machine does not replace a fresh percentage with an empty one', async () => {
      const newer = { observedAt: readAt + 60, usedPercent: null }
      expect(await fail('other', 5, newer)).toBe(0)
      expect(m.recordReading).not.toHaveBeenCalled()
      expect(await fail('other', 20, newer)).toBe(1)
      expect(await fail('h', 5, newer)).toBe(1)
    })
  })

  it('reports a window by when the provider produced it, whenever it was stored', () => {
    const [account] = buildUsageAccountLimits({
      accounts: [],
      now: 5000,
      snapshots: [{ ...snapshot, observedAt: 5, receivedAt: 4999n }],
    })
    expect(account?.windows[0]).toMatchObject({
      observedAt: 5,
      receivedAt: 4999,
    })
    expect(usageWindowStatus(account!.windows[0]!, 5000).status).toBe('stale')
  })

  it('keeps a newer reading when an older one arrives', async () => {
    m.snapshotFind.mockResolvedValueOnce({ id: 'lmtsnap_1', observedAt: 99n })
    await recordLimitSnapshots('org', { snapshots: [snapshot] })
    expect(m.snapshotUpdate).not.toHaveBeenCalled()
    expect(m.snapshotCreate).not.toHaveBeenCalled()
  })

  it('stores a clear without quota quantities and rejects a same-time replay', async () => {
    const cleared = { ...snapshot, cleared: true as const }
    expect(limitSnapshotInputSchema.safeParse(cleared).success).toBe(true)
    m.snapshotFind.mockResolvedValueOnce(null)
    await recordLimitSnapshots('org', { snapshots: [cleared] })
    expect(m.snapshotCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        cleared: true,
        usedPercent: null,
        used: null,
        limit: null,
        resetsAt: null,
      }),
    })
    m.snapshotFind.mockResolvedValueOnce({
      id: 'lmtsnap_1',
      observedAt: 5n,
      cleared: true,
    })
    await recordLimitSnapshots('org', { snapshots: [snapshot] })
    expect(m.snapshotUpdate).not.toHaveBeenCalled()
    expect(m.clearBucketRouteSuspensions).not.toHaveBeenCalled()
    expect(
      buildUsageAccountLimits({
        accounts: [],
        snapshots: [snapshot, cleared],
        now: 6,
      })
    ).toEqual([])
  })

  it('uses an account/bucket/window key across machines and accepts open windows without percentages', async () => {
    const row = {
      ...snapshot,
      observedOnMachineId: 'other-machine',
      bucket: 'pool-x',
      windowKind: '90m',
      windowMinutes: 90,
      scope: 'pool',
      rawId: 'raw_pool_x',
      unit: 'credits',
      used: 120,
      limit: 120,
      confidence: 'high' as const,
      state: 'exhausted' as const,
      provenance: 't3' as const,
      usedPercent: null,
    }
    expect(limitSnapshotInputSchema.safeParse(row).success).toBe(true)
    m.snapshotFind.mockResolvedValueOnce({ id: 'lmtsnap_1', observedAt: 4n })
    await recordLimitSnapshots('org', { snapshots: [row] })
    expect(m.snapshotFind).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        harnessKey: 'claude-code',
        accountRef: row.accountRef,
        bucket: 'pool-x',
        windowKind: '90m',
        scopeModel: null,
      },
      select: expect.objectContaining({
        id: true,
        observedAt: true,
        cleared: true,
      }),
    })
    expect(m.snapshotUpdate).toHaveBeenCalledWith({
      where: {
        id: 'lmtsnap_1',
        tenantId: 't1',
        OR: [{ observedAt: { lt: 5n } }, { observedAt: 5n, cleared: false }],
      },
      data: expect.objectContaining({
        observedOnMachineId: 'other-machine',
        scope: 'pool',
        rawId: 'raw_pool_x',
        unit: 'credits',
        used: 120,
        limit: 120,
        confidence: 'high',
        usedPercent: null,
        state: 'exhausted',
        provenance: 't3',
      }),
    })
    expect(m.snapshotCreate).not.toHaveBeenCalled()
    expect(m.clearBucketRouteSuspensions).not.toHaveBeenCalled()
  })

  it('clears quota-reason bucket route suspensions when an available snapshot arrives', async () => {
    m.snapshotFind.mockResolvedValueOnce(null)
    await recordLimitSnapshots('org', {
      snapshots: [
        {
          ...snapshot,
          provenance: 'reader',
          state: 'available',
          observedAt: 250,
        },
      ],
    })
    expect(m.clearBucketRouteSuspensions).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        harnessKey: 'claude-code',
        accountRef: snapshot.accountRef,
        bucket: 'claude',
        reasonOnly: 'quota',
        observedAtUpTo: 250n,
      })
    )
  })
})

describe('buildFleetAccounts', () => {
  const account = (accountRef: string, status: string) => ({
    accountRef,
    status,
    label: accountRef,
    providerKey: 'google',
    kind: 'subscription',
    planLabel: 'Pro',
    displayName: 're…@example.com',
    instances: [
      { machineId: 'm1', harnessKey: 'agy', configLocation: '~/.gemini' },
      { machineId: 'm2', harnessKey: 'agy', configLocation: '~/.gemini' },
    ],
  })
  const reading = (accountRef: string, observedAt: number) => ({
    harnessKey: 'agy',
    accountRef,
    bucket: 'gemini',
    windowKind: 'weekly',
    windowMinutes: null,
    scopeModel: null,
    usedPercent: 10,
    state: 'available',
    provenance: 'reported',
    resetsAt: null,
    observedAt,
    observedOnMachineId: 'm1',
  })
  const params = {
    accounts: [
      account('live', 'active'),
      account('lapsed', 'disabled'),
    ] as never,
    snapshots: [
      reading('lapsed', 200_000),
      reading('orphan-old', 100_000),
      reading('orphan-new', 199_000),
    ],
    suspendedRoutes: [],
    now: 200_000,
  }

  it('leaves out disabled accounts and day-old readings with no account', () => {
    const accounts = buildFleetAccounts(params)
    expect(accounts.map((row) => row.accountRef)).toEqual([
      'live',
      'orphan-new',
    ])
    expect(accounts[0]).toMatchObject({
      machines: ['m1', 'm2'],
      displayName: 're…@example.com',
      planLabel: 'Pro',
    })
    expect(accounts[0]?.installs).toHaveLength(2)
  })

  it('folds historical Argon snapshots into the Gemini window', () => {
    const snapshots = [
      { ...reading('live', 199_000), bucket: 'argon' },
      reading('live', 199_001),
    ]
    const [account] = buildFleetAccounts({ ...params, snapshots })
    expect(account?.windows).toHaveLength(1)
    expect(account?.windows[0]).toMatchObject({
      bucket: 'gemini',
      observedAt: 199_001,
    })
  })

  it('lists disabled accounts on request', () => {
    expect(
      buildFleetAccounts({ ...params, includeDisabled: true }).map((row) => [
        row.accountRef,
        row.status,
      ])
    ).toContainEqual(['lapsed', 'disabled'])
  })

  describe('a sign-in refusal', () => {
    const refusal = (observedAt: number) =>
      ({
        harnessKey: 'agy',
        accountRef: 'live',
        model: null,
        bucket: 'install:m1:~/.gemini',
        status: 'suspended',
        reason: 'auth',
        resetAt: null,
        observedAt,
      }) as never
    const live = (observedAt: number) =>
      buildFleetAccounts({
        accounts: [account('live', 'active')] as never,
        snapshots: [reading('live', 199_000)],
        suspendedRoutes: [refusal(observedAt)],
        now: 200_000,
      })[0]

    it('no longer blocks the account once a good reading is newer', () => {
      expect(live(198_000)).toMatchObject({
        status: 'active',
        suspendedModels: [],
        nextAvailableAt: null,
      })
    })

    it('blocks the account while it is the newest evidence', () => {
      expect(live(199_500)).toMatchObject({
        status: 'suspended',
        suspendedModels: ['* (install:m1:~/.gemini)'],
      })
    })
  })

  describe('accounts no machine has', () => {
    const gone = (overrides: Record<string, unknown>) =>
      ({ ...account('gone', 'active'), instances: [], ...overrides }) as never
    const listed = (
      accounts: never[],
      snapshots: ReturnType<typeof reading>[] = [],
      includeDisabled = false
    ) =>
      buildFleetAccounts({
        accounts,
        snapshots,
        suspendedRoutes: [],
        includeDisabled,
        now: 200_000,
      }).map((row) => row.accountRef)

    it('leaves out a subscription with no reading, unless disabled ones are asked for', () => {
      expect(listed([gone({})])).toEqual([])
      expect(listed([gone({})], [], true)).toEqual(['gone'])
    })

    it('leaves out a subscription whose readings are over a day old', () => {
      expect(listed([gone({})], [reading('gone', 100_000)])).toEqual([])
      expect(listed([gone({})], [reading('gone', 199_000)])).toEqual(['gone'])
    })

    it('keeps an API account and an account with a chosen plan', () => {
      expect(listed([gone({ kind: 'api' })])).toEqual(['gone'])
      expect(listed([gone({ planId: 'aipl_1' })])).toEqual(['gone'])
    })
  })

  it('attaches the linked catalogue plan summary when present and null otherwise', () => {
    const googlePro = {
      id: 'aipl_google_pro',
      key: 'google-ai-pro',
      name: 'Google AI Pro',
      prices: [{ amount: '19.99', currency: 'USD', period: 'month' }],
      buckets: [
        {
          key: 'gemini_five_hour',
          windowMinutes: 300,
          notes: 'Rolling 5-hour window',
        },
      ],
    }
    const accounts = buildFleetAccounts({
      ...params,
      accounts: [
        { ...account('live', 'active'), planId: 'aipl_google_pro' } as never,
      ],
      plansById: new Map([['aipl_google_pro', googlePro]]),
    })
    expect(accounts.find((row) => row.accountRef === 'live')?.plan).toEqual(
      googlePro
    )
    expect(
      accounts.find((row) => row.accountRef === 'orphan-new')?.plan
    ).toBeNull()
  })

  it('derives machines strictly from installs with no window fallback and includes configLocation on every install', () => {
    const oneMachine = {
      ...account('signed-in', 'active'),
      instances: [
        { machineId: 'm1', harnessKey: 'claude', configLocation: '~/.claude' },
      ],
    } as never
    const noInstalls = {
      ...account('uninstalled', 'active'),
      instances: [],
    } as never
    const accounts = buildFleetAccounts({
      accounts: [oneMachine, noInstalls],
      snapshots: [
        { ...reading('signed-in', 199_000), observedOnMachineId: 'm2' },
        { ...reading('uninstalled', 199_000), observedOnMachineId: 'm2' },
        { ...reading('orphan-new', 199_000), observedOnMachineId: 'm3' },
      ],
      suspendedRoutes: [],
      now: 200_000,
    })

    const signedIn = accounts.find((row) => row.accountRef === 'signed-in')
    expect(signedIn?.machines).toEqual(['m1'])
    expect(signedIn?.installs).toEqual([
      { machineId: 'm1', harnessKey: 'claude', configLocation: '~/.claude' },
    ])
    expect(signedIn?.duplicateLabels).toBeUndefined()

    const uninstalled = accounts.find((row) => row.accountRef === 'uninstalled')
    expect(uninstalled?.machines).toEqual([])
    expect(uninstalled?.installs).toEqual([])

    const orphan = accounts.find((row) => row.accountRef === 'orphan-new')
    expect(orphan?.machines).toEqual([])
    expect(orphan?.installs).toEqual([])
  })

  it('merges duplicate account labels sharing an accountRef and flags duplicateLabels', () => {
    const first = {
      ...account('shared-ref', 'active'),
      label: 'claude',
      instances: [
        { machineId: 'm1', harnessKey: 'claude', configLocation: '~/.claude' },
      ],
    } as never
    const second = {
      ...account('shared-ref', 'active'),
      label: 'claude-alt',
      instances: [
        {
          machineId: 'm1',
          harnessKey: 'claude',
          configLocation: '~/.claude-account2',
        },
      ],
    } as never
    const sameMachineDup = {
      ...account('single-row-dup', 'active'),
      label: 'claude-main',
      instances: [
        { machineId: 'm1', harnessKey: 'claude', configLocation: '~/.claude' },
        {
          machineId: 'm1',
          harnessKey: 'claude',
          configLocation: '~/.claude-account3',
        },
      ],
    } as never

    const accounts = buildFleetAccounts({
      accounts: [first, second, sameMachineDup],
      snapshots: [],
      suspendedRoutes: [],
      now: 200_000,
    })

    const merged = accounts.find((row) => row.accountRef === 'shared-ref')
    expect(merged?.machines).toEqual(['m1'])
    expect(merged?.installs).toEqual([
      { machineId: 'm1', harnessKey: 'claude', configLocation: '~/.claude' },
      {
        machineId: 'm1',
        harnessKey: 'claude',
        configLocation: '~/.claude-account2',
      },
    ])
    expect(merged?.duplicateLabels).toEqual(['claude', 'claude-alt'])

    const singleRow = accounts.find(
      (row) => row.accountRef === 'single-row-dup'
    )
    expect(singleRow?.duplicateLabels).toEqual([
      '~/.claude',
      '~/.claude-account3',
    ])
  })
})

describe('usageSummary', () => {
  it('groups by model and by day with exact sums and excludes derived observations', async () => {
    const day1 = BigInt(Math.floor(Date.parse('2026-04-01T12:00:00Z') / 1000))
    const day2 = BigInt(Math.floor(Date.parse('2026-04-02T12:00:00Z') / 1000))
    m.findMany.mockResolvedValue([
      stored({ observedAt: day1 }),
      stored({ observedAt: day2 }),
      stored({
        observedAt: day2,
        modelKey: 'gpt-5',
        rawModel: 'gpt-5',
        inputTokens: 500_000,
        cachedInputTokens: 0,
        outputTokens: 50_000,
      }),
    ])
    m.pricingFind.mockImplementation(async ({ where }) =>
      where.modelKey === 'claude-x' ? [price] : []
    )

    const byModel = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-02',
      groupBy: 'model',
    })
    expect(m.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        quality: { in: ['reported', 'estimated'] },
        observedAt: {
          gte: BigInt(Date.parse('2026-04-01T00:00:00Z') / 1000),
          lt: BigInt(Date.parse('2026-04-03T00:00:00Z') / 1000),
        },
      },
    })
    expect(byModel.data).not.toHaveProperty('costLabel')
    expect(byModel.data?.groups).toEqual([
      {
        key: 'claude-x',
        inputTokens: 2_000_000,
        cachedInputTokens: 400_000,
        cacheWriteTokens: 0,
        outputTokens: 200_000,
        reasoningTokens: 0,
        cost: 7.92,
        costBasis: 'api-equivalent',
        currency: 'USD',
        unpricedObservations: 0,
        cacheHitRate: 0.2,
        cacheSavings: 1.08,
      },
      {
        key: 'gpt-5',
        inputTokens: 500_000,
        cachedInputTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 50_000,
        reasoningTokens: 0,
        cost: null,
        costBasis: 'unknown',
        currency: null,
        unpricedObservations: 1,
        cacheHitRate: 0,
        cacheSavings: null,
      },
    ])

    const byDay = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-02',
      groupBy: 'day',
    })
    expect(byDay.data?.groups).toEqual([
      {
        key: '2026-04-01',
        inputTokens: 1_000_000,
        cachedInputTokens: 200_000,
        cacheWriteTokens: 0,
        outputTokens: 100_000,
        reasoningTokens: 0,
        cost: 3.96,
        costBasis: 'api-equivalent',
        currency: 'USD',
        unpricedObservations: 0,
        cacheHitRate: 0.2,
        cacheSavings: 0.54,
      },
      {
        key: '2026-04-02',
        inputTokens: 1_500_000,
        cachedInputTokens: 200_000,
        cacheWriteTokens: 0,
        outputTokens: 150_000,
        reasoningTokens: 0,
        cost: 3.96,
        costBasis: 'api-equivalent',
        currency: 'USD',
        unpricedObservations: 1,
        cacheHitRate: 200_000 / 1_500_000,
        cacheSavings: 0.54,
      },
    ])
  })

  it('groups limits by account with tightestWindow and full window readings', async () => {
    const refA = 'a'.repeat(64)
    const refB = 'b'.repeat(64)
    m.listAccounts.mockResolvedValue([
      {
        id: 'acct_a',
        tenantId: 't1',
        accountRef: refA,
        ownerUserId: null,
        visibility: 'private',
        providerKey: 'anthropic',
        label: 'Claude Personal',
        kind: 'subscription',
        planId: null,
        planLabel: null,
        status: 'active',
        renewsAt: null,
        renew: null,
        notes: null,
        createdAt: 1n,
        updatedAt: 1n,
        instances: [],
      },
      {
        id: 'acct_b',
        tenantId: 't1',
        accountRef: refB,
        ownerUserId: null,
        visibility: 'organization',
        providerKey: 'anthropic',
        label: 'Claude Team',
        kind: 'subscription',
        planId: null,
        planLabel: null,
        status: 'active',
        renewsAt: null,
        renew: null,
        notes: null,
        createdAt: 1n,
        updatedAt: 1n,
        instances: [],
      },
    ])
    m.snapshotFindMany.mockResolvedValue([
      {
        id: 's2',
        tenantId: 't1',
        observedOnMachineId: 'host_b',
        harnessKey: 'claude-code',
        accountRef: refB,
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: 72,
        limit: 100,
        usedPercent: 72,
        bucket: 'claude',
        state: 'available',
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 1776456000n,
        observedAt: 200n,
      },
      {
        id: 's1',
        tenantId: 't1',
        observedOnMachineId: 'host_a',
        harnessKey: 'claude-code',
        accountRef: refA,
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: 30,
        limit: 100,
        usedPercent: 30,
        bucket: 'claude',
        state: 'available',
        provenance: 'reader',
        confidence: 'medium',
        resetsAt: 1776456000n,
        observedAt: 100n,
      },
    ])

    const res = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-02',
      groupBy: 'model',
    })
    expect(res.data?.limits).toEqual([
      {
        accountRef: refA,
        label: 'Claude Personal',
        providerKey: 'anthropic',
        kind: 'subscription',
        status: 'active',
        tightestWindow: expect.objectContaining({
          accountRef: refA,
          harnessKey: 'claude-code',
          windowKind: 'weekly',
          usedPercent: 30,
          provenance: 'reader',
          confidence: 'medium',
          observedOnMachineId: 'host_a',
        }),
        windows: [
          expect.objectContaining({
            accountRef: refA,
            windowKind: 'weekly',
            usedPercent: 30,
          }),
        ],
      },
      {
        accountRef: refB,
        label: 'Claude Team',
        providerKey: 'anthropic',
        kind: 'subscription',
        status: 'active',
        tightestWindow: expect.objectContaining({
          accountRef: refB,
          harnessKey: 'claude-code',
          windowKind: 'weekly',
          usedPercent: 72,
          provenance: 'reported',
          confidence: 'high',
          observedOnMachineId: 'host_b',
        }),
        windows: [
          expect.objectContaining({
            accountRef: refB,
            windowKind: 'weekly',
            usedPercent: 72,
          }),
        ],
      },
    ])
  })
})

describe('usage summary query', () => {
  it('rejects impossible dates, reversed ranges and oversized windows', () => {
    expect(
      usageSummaryQuerySchema.safeParse({ since: '2026-13-01' }).success
    ).toBe(false)
    expect(
      usageSummaryQuerySchema.safeParse({ since: '2026-02-30' }).success
    ).toBe(false)
    expect(
      usageSummaryQuerySchema.safeParse({
        since: '2026-05-02',
        until: '2026-05-01',
      }).success
    ).toBe(false)
    expect(
      usageSummaryQuerySchema.safeParse({
        since: '2024-01-01',
        until: '2026-01-01',
      }).success
    ).toBe(false)
    expect(
      usageSummaryQuerySchema.safeParse({
        since: '2026-05-01',
        until: '2026-05-02',
      }).success
    ).toBe(true)
  })
})

describe('checkBudgets', () => {
  const budget = {
    key: 'usage.budget',
    value: {
      period: 'month',
      amount: 4,
      currency: 'USD',
      warnAtPercent: [50, 80],
      mode: 'warn',
    },
    source: 'project',
    locked: false,
  }
  const monthStart = Math.floor(
    Date.parse(`${new Date().toISOString().slice(0, 7)}-01T00:00:00Z`) / 1000
  )

  beforeEach(() => {
    m.findMany.mockResolvedValue([
      stored({ observedAt: BigInt(monthStart + 60) }),
    ])
  })

  it('produces nothing when no budget is configured', async () => {
    m.resolveForProject.mockResolvedValue([
      { key: 'usage.budget', value: null, source: 'default', locked: false },
    ])
    const notices = await checkBudgets('org', 't1', 'p1')
    expect(notices).toEqual([])
    expect(m.createExecutionNotice).not.toHaveBeenCalled()
  })

  it('resolves the budget by organization id and notifies the project orchestrators once per threshold', async () => {
    m.resolveForProject.mockResolvedValue([budget])
    const seen = new Set<string>()
    m.createExecutionNotice.mockImplementation(async (n) => {
      if (seen.has(n.dedupeKey)) return null
      seen.add(n.dedupeKey)
      return n
    })

    // One observation costs 3.96 USD: 99% of the 4 USD budget, past both thresholds.
    const first = await checkBudgets('org', 't1', 'p1')
    expect(m.resolveForProject).toHaveBeenCalledWith('org', 'p1', [
      'usage.budget',
    ])
    expect(m.findOpenParentExecutionIds).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 't1', projectId: 'p1' })
    )
    expect(first).toHaveLength(2)
    expect(first[0]).toMatchObject({
      kind: 'usage.budget-warning',
      recipientExecutionId: 'ex_parent',
      summary:
        'Estimated usage for Project Alpha reached 50% of the month budget (4 USD).',
      dedupeKey: expect.stringMatching(/^budget:p1:\d{4}-\d{2}:50:ex_parent$/),
    })
    expect(first[1]).toMatchObject({
      summary:
        'Estimated usage for Project Alpha reached 80% of the month budget (4 USD).',
    })

    expect(await checkBudgets('org', 't1', 'p1')).toEqual([])
  })

  it('compares with Decimal arithmetic at the threshold', async () => {
    // 3.96 USD is exactly 99% of 4 and below 100%.
    m.resolveForProject.mockResolvedValue([
      { ...budget, value: { ...budget.value, warnAtPercent: [99, 100] } },
    ])
    const notices = await checkBudgets('org', 't1', 'p1')
    expect(notices.map((n) => n.dedupeKey.split(':')[3])).toEqual(['99'])
  })

  it('skips a budget whose currency differs from the prices', async () => {
    m.resolveForProject.mockResolvedValue([
      { ...budget, value: { ...budget.value, currency: 'EUR' } },
    ])
    expect(await checkBudgets('org', 't1', 'p1')).toEqual([])
    expect(m.createExecutionNotice).not.toHaveBeenCalled()
  })

  it('does not count unpriced observations as spend', async () => {
    m.resolveForProject.mockResolvedValue([budget])
    m.findMany.mockResolvedValue([
      stored({
        observedAt: BigInt(monthStart + 60),
        modelKey: null,
        rawModel: 'mystery',
      }),
    ])
    expect(await checkBudgets('org', 't1', 'p1')).toEqual([])
  })
})

describe('pricing choice, tiers, rollups, and worked example', () => {
  it('routes native and subscription executions to direct:<developer>, and gateway routes to gateway rows only', async () => {
    m.modelFind.mockResolvedValue({ providerKey: 'anthropic' })
    m.pricingFind.mockImplementation(async ({ where }) =>
      where.routeKey === 'direct:anthropic' ? [price] : []
    )

    // Native route -> direct:anthropic
    const nativeRows = await pricingRowsFor('claude-x', {
      key: 'native',
      kind: 'native',
      gatewayProviderKey: null,
    })
    expect(nativeRows).toEqual([price])
    expect(m.pricingFind).toHaveBeenLastCalledWith({
      where: { modelKey: 'claude-x', routeKey: 'direct:anthropic' },
    })

    // Subscription route (even with a gatewayProviderKey like muse) -> direct:anthropic
    const subRows = await pricingRowsFor('claude-x', {
      key: 'muse',
      kind: 'subscription',
      gatewayProviderKey: 'meta',
    })
    expect(subRows).toEqual([price])
    expect(m.pricingFind).toHaveBeenLastCalledWith({
      where: { modelKey: 'claude-x', routeKey: 'direct:anthropic' },
    })

    // Missing route -> direct:anthropic
    const missingRows = await pricingRowsFor('claude-x', null)
    expect(missingRows).toEqual([price])

    // Gateway route without rows -> empty (never falls back to direct:anthropic)
    const emptyGwRows = await pricingRowsFor('claude-x', {
      key: 'openrouter',
      kind: 'gateway',
      gatewayProviderKey: 'openrouter',
    })
    expect(emptyGwRows).toEqual([])
    expect(m.pricingFind).toHaveBeenLastCalledWith({
      where: { modelKey: 'claude-x', routeKey: 'openrouter' },
    })

    // Gateway route with rows -> returns gateway rows only
    const gwPrice = { ...price, id: 'price_or', routeKey: 'openrouter' }
    m.pricingFind.mockImplementation(async ({ where }) =>
      where.routeKey === 'openrouter' ? [gwPrice] : [price]
    )
    const gwRows = await pricingRowsFor('claude-x', {
      key: 'openrouter',
      kind: 'gateway',
      gatewayProviderKey: 'openrouter',
    })
    expect(gwRows).toEqual([gwPrice])
  })

  it('applies context tiers strictly above threshold and falls back missing rule rates to base row', () => {
    const tieredPrice = {
      ...price,
      inputPerMillion: new Prisma.Decimal(3),
      outputPerMillion: new Prisma.Decimal(15),
      cachedInputPerMillion: new Prisma.Decimal('0.3'),
      cacheWritePerMillion: new Prisma.Decimal('3.75'),
      pricingRules: [
        { type: 'context', above: 200_000, input: '6', output: '22.5' },
        {
          type: 'context',
          above: 500_000,
          input: '10',
          output: '30',
          cacheRead: '1',
        },
      ],
    }

    // Below threshold (150k): base rate -> 150k * 3 / 1e6 + 10k * 15 / 1e6 = 0.45 + 0.15 = 0.60
    expect(
      observationCost(
        {
          inputTokens: 150_000,
          cachedInputTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 10_000,
        },
        tieredPrice
      ).toString()
    ).toBe('0.6')

    // Exactly at threshold (200k): NOT applied -> 200k * 3 / 1e6 + 10k * 15 / 1e6 = 0.60 + 0.15 = 0.75
    expect(
      observationCost(
        {
          inputTokens: 200_000,
          cachedInputTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 10_000,
        },
        tieredPrice
      ).toString()
    ).toBe('0.75')

    // Above 200k (200,001 = 100,001 plain + 100,000 cached): uses 200k rule for input/output, falls back to base 0.3 for cacheRead
    // 100,001 * 6 / 1e6 + 100,000 * 0.3 / 1e6 + 10,000 * 22.5 / 1e6 = 0.600006 + 0.03 + 0.225 = 0.855006
    expect(
      observationCost(
        {
          inputTokens: 200_001,
          cachedInputTokens: 100_000,
          cacheWriteTokens: 0,
          outputTokens: 10_000,
        },
        tieredPrice
      ).toString()
    ).toBe('0.855006')

    // Above 500k (600,000 = 400,000 plain + 200,000 cached): uses 500k rule (highest matching rule)
    // 400,000 * 10 / 1e6 + 200,000 * 1 / 1e6 + 10,000 * 30 / 1e6 = 4 + 0.2 + 0.3 = 4.5
    expect(
      observationCost(
        {
          inputTokens: 600_000,
          cachedInputTokens: 200_000,
          cacheWriteTokens: 0,
          outputTokens: 10_000,
        },
        tieredPrice
      ).toString()
    ).toBe('4.5')
  })

  it('selects fast tier pricing only when Execution.runtimeConfiguration records fast', async () => {
    const fastPrice = {
      ...price,
      id: 'price_fast',
      serviceTier: 'fast',
      inputPerMillion: new Prisma.Decimal(6),
      outputPerMillion: new Prisma.Decimal(30),
      cachedInputPerMillion: new Prisma.Decimal('0.6'),
    }
    m.pricingFind.mockResolvedValue([price, fastPrice])
    m.executionFind.mockResolvedValue({
      routeKey: 'native',
      runtimeConfiguration: {
        options: [{ semanticKey: 'service-tier', effectiveValue: 'fast' }],
      },
    })
    expect(
      executionServiceTier({
        options: [{ semanticKey: 'service-tier', effectiveValue: 'fast' }],
      })
    ).toBe('fast')
    expect(
      executionServiceTier({
        options: [{ semanticKey: 'service-tier', effectiveValue: 'priority' }],
      })
    ).toBeNull()

    const fastResult = await getExecutionUsage('org', 'ex1')
    expect(fastResult.data?.pricingId).toBe('price_fast')
    expect(fastResult.data?.calculatedCost).toBe('7.92')
    expect(fastResult.data?.cacheHitRate).toBe(0.2)
    expect(fastResult.data?.cacheSavings).toBe(1.08)
  })

  it('computes mixed, reported, api-equivalent, and unknown bases with partial totals and cache figures', async () => {
    const day1 = BigInt(Math.floor(Date.parse('2026-04-01T12:00:00Z') / 1000))
    m.findMany.mockResolvedValue([
      // Execution 1 (native subscription) -> api-equivalent ($3.96, cacheSavings $0.54)
      stored({ executionId: 'ex_sub', observedAt: day1 }),
      // Execution 2 (openrouter metered with reportedCost) -> reported ($5.00)
      stored({
        executionId: 'ex_gw',
        observedAt: day1,
        reportedCost: new Prisma.Decimal('5'),
        inputTokens: 1_000_000,
        cachedInputTokens: 0,
        outputTokens: 100_000,
      }),
      // Execution 3 (unpriced model) -> unpriced
      stored({
        executionId: 'ex_sub',
        observedAt: day1,
        modelKey: 'mystery-model',
        rawModel: 'mystery-model',
        inputTokens: 100_000,
        cachedInputTokens: 0,
        outputTokens: 10_000,
      }),
    ])
    m.executionFindMany.mockResolvedValue([
      {
        id: 'ex_sub',
        routeKey: 'native',
        reasoningCanonical: 'high',
        runtimeConfiguration: null,
        harnessSession: { userId: 'u1' },
        usage: null,
      },
      {
        id: 'ex_gw',
        routeKey: 'openrouter',
        reasoningCanonical: 'medium',
        runtimeConfiguration: null,
        harnessSession: { userId: 'u1' },
        usage: { reportedCurrency: 'USD' },
      },
    ])
    m.routeFindMany.mockResolvedValue([
      { key: 'native', kind: 'native', gatewayProviderKey: null },
      { key: 'openrouter', kind: 'gateway', gatewayProviderKey: 'openrouter' },
    ])
    m.pricingFind.mockImplementation(async ({ where }) =>
      where.modelKey === 'claude-x' && where.routeKey === 'direct:anthropic'
        ? [price]
        : []
    )

    const byDay = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-01',
      groupBy: 'day',
    })
    expect(byDay.data?.groups).toEqual([
      {
        key: '2026-04-01',
        inputTokens: 2_100_000,
        cachedInputTokens: 200_000,
        cacheWriteTokens: 0,
        outputTokens: 210_000,
        reasoningTokens: 0,
        cost: 8.96,
        costBasis: 'mixed',
        currency: 'USD',
        unpricedObservations: 1,
        cacheHitRate: 200_000 / 2_100_000,
        cacheSavings: 0.54,
      },
    ])

    const byExecution = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-01',
      groupBy: 'execution',
    })
    expect(byExecution.data?.groups).toEqual([
      expect.objectContaining({
        key: 'ex_sub',
        cost: 3.96,
        costBasis: 'api-equivalent',
        unpricedObservations: 1,
      }),
      expect.objectContaining({
        key: 'ex_gw',
        cost: 5,
        costBasis: 'reported',
        unpricedObservations: 0,
      }),
    ])

    const byReasoning = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-01',
      groupBy: 'reasoning',
    })
    expect(byReasoning.data?.groups.map((g) => g.key)).toEqual([
      'high',
      'medium',
    ])
  })

  it('rolls up Issue, Goal, and child executions in another run via findExecutionIdsWithDescendants', async () => {
    const day1 = BigInt(Math.floor(Date.parse('2026-04-01T12:00:00Z') / 1000))
    m.findExecutionIdsWithDescendants.mockResolvedValue([
      'ex_parent',
      'ex_child_other_run',
    ])
    m.findMany.mockResolvedValue([
      stored({ executionId: 'ex_parent', runId: 'run_1', observedAt: day1 }),
      stored({
        executionId: 'ex_child_other_run',
        runId: 'run_2',
        observedAt: day1,
      }),
    ])
    m.executionFindMany.mockResolvedValue([
      {
        id: 'ex_parent',
        routeKey: 'native',
        reasoningCanonical: 'high',
        runtimeConfiguration: null,
        harnessSession: { userId: 'u1' },
        usage: null,
      },
      {
        id: 'ex_child_other_run',
        routeKey: 'native',
        reasoningCanonical: 'medium',
        runtimeConfiguration: null,
        harnessSession: { userId: 'u1' },
        usage: null,
      },
    ])

    // Issue filter
    const byIssue = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-01',
      groupBy: 'run',
      issueId: 'iss_1',
    })
    expect(m.findExecutionIdsWithDescendants).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({ issueId: 'iss_1' })
    )
    expect(m.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        executionId: { in: ['ex_parent', 'ex_child_other_run'] },
      }),
    })
    // Both parent run and child's other run are included!
    expect(byIssue.data?.groups.map((g) => g.key)).toEqual(['run_1', 'run_2'])

    // Goal filter
    const byGoal = await usageSummary('org', {
      since: '2026-04-01',
      until: '2026-04-01',
      groupBy: 'model',
      goalId: 'ms_1',
    })
    expect(m.findExecutionIdsWithDescendants).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({ goalId: 'ms_1' })
    )
    expect(byGoal.data?.groups[0]).toMatchObject({
      key: 'claude-x',
      cost: 7.92,
      costBasis: 'api-equivalent',
    })
  })

  it('worked example: prices anthropic/claude-sonnet-5-5 from the models.dev snapshot', async () => {
    const rawSnapshot = await loadModelsDevSnapshot()
    const parsed = parseModelsDevCatalog(rawSnapshot)
    const mapped = mapModelsDevCatalog(parsed)
    const offering = mapped.providerModels.find(
      (pm) =>
        pm.providerKey === 'anthropic' && pm.modelKey === 'claude-sonnet-5-5'
    )
    expect(offering).toBeDefined()

    const extracted = extractModelsDevPricing(offering!)
    const standard = extracted.find((row) => row.serviceTier === null)
    expect(standard).toBeDefined()
    expect(standard!.routeKey).toBe('direct:anthropic')
    expect(standard!.inputPerMillion.toString()).toBe('2')
    expect(standard!.outputPerMillion.toString()).toBe('10')
    expect(standard!.cachedInputPerMillion?.toString()).toBe('0.1')
    expect(standard!.cacheWritePerMillion?.toString()).toBe('2.5')

    const obs = {
      inputTokens: 1_000_000,
      cachedInputTokens: 800_000,
      cacheWriteTokens: 0,
      outputTokens: 50_000,
    }
    // 200k plain * $2/1M = $0.40; 800k cached * $0.1/1M = $0.08; 50k output * $10/1M = $0.50 -> $0.98
    const cost = observationCost(obs, standard!)
    expect(cost.toString()).toBe('0.98')
    // 800k cached * ($2 - $0.1) / 1M = $1.52
    const savings = observationCacheSavings(obs, standard!)
    expect(savings.toString()).toBe('1.52')
    // 10k reads * $1.90 less 3k writes * $0.50, and writes alone cost money.
    const written = {
      inputTokens: 13_100,
      cachedInputTokens: 10_000,
      cacheWriteTokens: 3_000,
    }
    expect(observationCacheSavings(written, standard!).toString()).toBe(
      '0.0175'
    )
    expect(
      observationCacheSavings(
        { ...written, cachedInputTokens: 0 },
        standard!
      ).toString()
    ).toBe('-0.0015')
  })

  it('counts cached and reasoning tokens of a Run once', async () => {
    m.findMany.mockResolvedValue([
      {
        ...observation,
        runId: 'run_1',
        executionId: 'exec_1',
        modelKey: null,
        reportedCost: null,
        observedAt: 100n,
        inputTokens: 13_100,
        cachedInputTokens: 10_000,
        cacheWriteTokens: 3_000,
        outputTokens: 500,
        reasoningTokens: 100,
      },
    ])
    const usage = await usageByRun('t1', ['run_1'])
    expect(usage.get('run_1')).toEqual({ tokens: 13_600, cost: null })
  })
})

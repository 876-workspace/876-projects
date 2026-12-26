import { usageWindowStatus } from '@876/projects/usage-ledger'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../db/generated/prisma/client.js'
import {
  usageSummaryQuerySchema,
  limitSnapshotInputSchema,
} from '@876/projects'

const m = vi.hoisted(() => ({
  findMany: vi.fn(),
  executionFind: vi.fn(),
  executionFindMany: vi.fn(),
  executionUsageFind: vi.fn(),
  pricingFind: vi.fn(),
  modelFind: vi.fn(),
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
  findOpenParentExecutionIds: vi.fn(),
  createExecutionNotice: vi.fn(),
  clearBucketRouteSuspensions: vi.fn(),
  listAccounts: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveForProject: vi.fn(),
  recordReading: vi.fn(),
}))

vi.mock('../../db/index.js', () => {
  const client = {
    usageObservation: {
      findMany: m.findMany,
    },
    execution: { findFirst: m.executionFind, findMany: m.executionFindMany },
    executionUsage: { findFirst: m.executionUsageFind },
    aiModelRoutePricing: { findMany: m.pricingFind },
    aiModel: { findMany: m.modelFind },
    aiRoute: { findMany: m.routeFindMany },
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
vi.mock('../preferences/index.js', () => ({
  resolveForProject: m.resolveForProject,
}))

import {
  checkBudgets,
  recomputeExecutionUsage,
  recordLimitSnapshots,
  usageSummary,
} from './delivery.usage.js'
import {
  buildFleetAccounts,
  buildUsageAccountLimits,
} from './delivery.quota-windows.js'

const observation = {
  source: 'transcript' as const,
  requestKey: 'claude:req_1',
  rawModel: 'claude-x',
  inputTokens: 1_000_000,
  cachedInputTokens: 200_000,
  cacheWrite5mTokens: 0,
  cacheWrite1hTokens: 0,
  outputTokens: 100_000,
  reasoningTokens: 0,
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
    accountId: null,
    funding: 'unknown',
    grain: 'request',
    speed: null,
    webSearchRequests: null,
    billedCost: null,
    billedCurrency: null,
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
  cacheWrite1hPerMillion: null,
  webSearchPerRequest: null,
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
  m.executionFind.mockResolvedValue({
    id: 'ex1',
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
  m.modelFind.mockResolvedValue([{ key: 'claude-x', providerKey: 'anthropic' }])
  m.routeFindMany.mockResolvedValue([
    { key: 'native', kind: 'native', gatewayProviderKey: null },
  ])
  m.findExecutionIdsWithDescendants.mockResolvedValue(['ex1'])
  m.pricingFind.mockResolvedValue([price])
  m.findMany.mockResolvedValue([stored()])
  m.snapshotFindMany.mockResolvedValue([])
  m.listAccounts.mockResolvedValue([])
  m.clearBucketRouteSuspensions.mockResolvedValue(0)
  m.resolveForProject.mockResolvedValue([])
  m.projectFind.mockResolvedValue({ name: 'Project Alpha' })
  m.findOpenParentExecutionIds.mockResolvedValue(['ex_parent'])
  m.createExecutionNotice.mockImplementation(async (n) => n)
})

describe('recomputeExecutionUsage', () => {
  /** What the only writer stored. */
  const recompute = async () => {
    await recomputeExecutionUsage('t1', 'ex1')
    return m.upsertExecutionUsage.mock.lastCall![0]
  }

  it('counts a self-report only when nothing else describes the Execution', async () => {
    const report = stored({ source: 'self-report', inputTokens: 5_000_000 })
    m.findMany.mockResolvedValue([stored(), report])
    expect(await recompute()).toMatchObject({
      inputTokens: 1_000_000,
      requestCount: 1,
    })

    m.findMany.mockResolvedValue([report])
    expect(await recompute()).toMatchObject({
      inputTokens: 5_000_000,
      completeness: 'partial',
      incompleteReasons: ['self-reported'],
    })
  })

  it('keeps a count that nobody reported unknown', async () => {
    m.findMany.mockResolvedValue([
      stored({ reasoningTokens: null, cacheWrite5mTokens: null }),
      stored({ reasoningTokens: null, cacheWrite5mTokens: 5 }),
    ])
    expect(await recompute()).toMatchObject({
      reasoningTokens: null,
      cacheWrite5mTokens: 5,
    })
  })

  it('says what the value leaves out, and never stores an unknown payment as 0', async () => {
    m.findMany.mockResolvedValue([
      stored(),
      stored({ modelKey: null, rawModel: 'mystery', inputTokens: 10 }),
      stored({ outputTokens: null }),
    ])
    const usage = await recompute()
    expect(usage.apiValue.toString()).toBe('3.96')
    expect(usage).toMatchObject({
      apiValueCurrency: 'USD',
      unpricedRequests: 2,
      cash: null,
      cashState: 'unknown',
      unknownFundingRequests: 3,
    })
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

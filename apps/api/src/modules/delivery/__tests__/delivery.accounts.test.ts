import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computeAccountRef,
  computeInstallAccountRef,
} from '@876/projects/agent-daemon'
import { SEED_PLANS } from '@876/projects/ai-catalog/seed'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { Prisma } from '../../../db/generated/prisma/client.js'

const store = vi.hoisted(() => ({
  salt: null as string | null,
  machines: new Map<
    string,
    {
      id: string
      tenantId: string
      label: string
      role: string
      osFingerprint: string
      facts: Record<string, unknown>
      inventories: Record<string, unknown> | null
      draining: boolean
      sampledAt: bigint | null
      lastHeartbeatAt: bigint | null
      snapshot: unknown
      observedProcesses: unknown
      createdAt: bigint
      updatedAt: bigint
    }
  >(),
  accounts: new Map<
    string,
    {
      id: string
      tenantId: string
      accountRef: string
      ownerUserId: string | null
      visibility: string
      providerKey: string
      label: string
      kind: string
      planId: string | null
      planLabel: string | null
      status: string
      renewsAt: bigint | null
      renew: string | null
      notes: string | null
      createdAt: bigint
      updatedAt: bigint
    }
  >(),
  instances: new Map<
    string,
    {
      id: string
      tenantId: string
      accountId: string
      machineId: string
      harnessKey: string
      configLocation: string
      t3InstanceId: string | null
      harnessInstallationId?: string | null
      lastSeenAt: bigint | null
      createdAt: bigint
      updatedAt: bigint
    }
  >(),
  snapshots: new Map<
    string,
    {
      id: string
      tenantId: string
      observedOnMachineId: string
      harnessKey: string
      accountRef: string
      bucket: string
      windowKind: string
      windowMinutes: number | null
      scope: string
      rawId: string | null
      scopeModel: string | null
      unit: string | null
      used: number | null
      limit: number | null
      usedPercent: number | null
      state: string
      cleared?: boolean
      provenance: string
      confidence: string
      resetsAt: bigint | null
      observedAt: bigint
    }
  >(),
  routeHealth: new Map<
    string,
    {
      id: string
      tenantId: string
      scopeKey: string
      harnessKey: string
      accountRef: string | null
      model: string | null
      bucket: string | null
      status: string
      reason: string | null
      resetAt: bigint | null
      detail: string | null
      observedAt: bigint
      observedByExecutionId: string | null
      createdAt: bigint
      updatedAt: bigint
    }
  >(),
  aiPlans: [] as Array<{
    id: string
    tenantId: string | null
    providerKey: string
    key: string
    name: string
    prices: Array<{ amount: string; currency: string; period: string }>
    buckets: Array<{
      key: string
      windowMinutes: number | null
      notes: string | null
    }>
    aliasKeys: string[]
  }>,
}))

const snapKey = (k: {
  tenantId: string
  harnessKey: string
  accountRef: string
  bucket: string
  windowKind: string
  scopeModel: string | null
}) =>
  `${k.tenantId}\0${k.harnessKey}\0${k.accountRef}\0${k.bucket}\0${k.windowKind}\0${k.scopeModel ?? ''}`

const instKey = (k: {
  tenantId: string
  machineId: string
  harnessKey: string
  configLocation: string
}) => `${k.tenantId}\0${k.machineId}\0${k.harnessKey}\0${k.configLocation}`

vi.mock('../delivery.locks-repository.js', () => ({
  list: vi.fn(async () => []),
}))
vi.mock('../delivery.fleet-repository.js', async () => {
  const { fleetReadFrom } = await import('../__fixtures__/fleet-read.js')
  const machines = await import('../delivery.machine-repository.js')
  const accounts = await import('../delivery.accounts-repository.js')
  const { listRouteHealth } = await import('../delivery.repository.js')
  return fleetReadFrom({
    machines: machines.listMachines,
    bindings: () => [],
    limits: machines.listLimitSnapshots,
    locks: () => [],
    accounts: (tenantId) => accounts.listAccounts(tenantId),
    routes: (tenantId, now) =>
      listRouteHealth(tenantId, { active: true, nowSeconds: BigInt(now) }),
  })
})

vi.mock('../../../db/index.js', () => {
  const database = {
    $transaction: async <T>(run: (tx: unknown) => Promise<T>): Promise<T> =>
      run(database),
    $executeRaw: vi.fn(async () => 0),
    // The usage history, which these tests leave empty.
    $queryRaw: vi.fn(async () => [{ sections: '{"series":[],"leases":[]}' }]),
    harnessInstallation: {
      findMany: vi.fn(async (): Promise<{ id: string }[]> => []),
    },
    tenant: {
      findUnique: vi.fn(
        async ({ where }: { where: { organizationId?: string } }) =>
          where.organizationId === 'org_1'
            ? {
                id: 'tnt_1',
                organizationId: 'org_1',
                accountRefSalt: store.salt,
              }
            : null
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; accountRefSalt: null }
          data: { accountRefSalt: string }
        }) => {
          if (where.id === 'tnt_1' && store.salt === null) {
            store.salt = data.accountRefSalt
            return { count: 1 }
          }
          return { count: 0 }
        }
      ),
      findUniqueOrThrow: vi.fn(async () => ({ accountRefSalt: store.salt })),
    },
    organizationModule: {
      findFirst: vi.fn(async () => ({ isEnabled: true })),
      findUnique: vi.fn(async () => ({ isEnabled: true })),
    },
    machine: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId_id: { tenantId: string; id: string } }
        }) =>
          store.machines.get(
            `${where.tenantId_id.tenantId}\0${where.tenantId_id.id}`
          ) ?? null
      ),
      findMany: vi.fn(async ({ where }: { where: { tenantId: string } }) =>
        [...store.machines.values()].filter(
          (m) => m.tenantId === where.tenantId
        )
      ),
    },
    executionRuntimeBinding: {
      findMany: vi.fn(async () => []),
    },
    account: {
      upsert: vi.fn(async ({ where, create, update }) => {
        const key = `${where.tenantId_accountRef.tenantId}\0${where.tenantId_accountRef.accountRef}`
        const existing = store.accounts.get(key)
        if (!existing) {
          store.accounts.set(key, create)
          return create
        }
        const merged = { ...existing, ...update }
        store.accounts.set(key, merged)
        return merged
      }),
      findMany: vi.fn(async ({ where, include }) => {
        const rows = [...store.accounts.values()].filter((a) => {
          if (a.tenantId !== where.tenantId) return false
          if (where.providerKey && a.providerKey !== where.providerKey)
            return false
          if (where.kind && a.kind !== where.kind) return false
          if (where.visibility && a.visibility !== where.visibility)
            return false
          if (where.status && a.status !== where.status) return false
          if (
            where.accountRef?.in &&
            !where.accountRef.in.includes(a.accountRef)
          )
            return false
          return true
        })
        if (!include?.instances) return rows
        return rows.map((a) => ({
          ...a,
          instances: [...store.instances.values()].filter(
            (inst) => inst.accountId === a.id
          ),
        }))
      }),
      findUnique: vi.fn(async ({ where, include }) => {
        const key = `${where.tenantId_accountRef.tenantId}\0${where.tenantId_accountRef.accountRef}`
        const row = store.accounts.get(key)
        if (!row) return null
        if (!include?.instances) return row
        return {
          ...row,
          instances: [...store.instances.values()].filter(
            (inst) => inst.accountId === row.id
          ),
        }
      }),
      update: vi.fn(async ({ where, data }) => {
        for (const [k, v] of store.accounts.entries()) {
          if (v.id === where.id) {
            const updated = { ...v, ...data }
            store.accounts.set(k, updated)
            return updated
          }
        }
        throw new Error('Account not found')
      }),
    },
    accountInstance: {
      upsert: vi.fn(async ({ where, create, update }) => {
        const key = instKey(where.tenantId_machineId_harnessKey_configLocation)
        const existing = store.instances.get(key)
        if (!existing) {
          store.instances.set(key, create)
          return create
        }
        const updated = { ...existing, ...update }
        store.instances.set(key, updated)
        return updated
      }),
    },
    agentLimitSnapshot: {
      findFirst: vi.fn(async ({ where }) => {
        const row = store.snapshots.get(snapKey(where))
        return row
          ? {
              id: row.id,
              observedAt: row.observedAt,
              cleared: row.cleared ?? false,
            }
          : null
      }),
      create: vi.fn(async ({ data }) => {
        const key = snapKey(data)
        if (store.snapshots.has(key)) {
          throw new Prisma.PrismaClientKnownRequestError('dup', {
            code: 'P2002',
            clientVersion: '7.0.0',
          })
        }
        store.snapshots.set(key, data)
        return data
      }),
      updateMany: vi.fn(async ({ where, data }) => {
        for (const [k, row] of store.snapshots.entries()) {
          const matchesId = where.id
            ? row.id === where.id
            : k === snapKey(where)
          const [older, sameTime] = where.OR ?? []
          const matchesTime = where.observedAt
            ? row.observedAt <= where.observedAt.lte
            : row.observedAt < older.observedAt.lt ||
              (row.observedAt === sameTime.observedAt &&
                (row.cleared ?? false) === sameTime.cleared)
          if (matchesId && matchesTime) {
            store.snapshots.set(k, { ...row, ...data })
            return { count: 1 }
          }
        }
        return { count: 0 }
      }),
      findMany: vi.fn(async ({ where }) =>
        [...store.snapshots.values()].filter(
          (s) => s.tenantId === where.tenantId
        )
      ),
    },
    agentLimitReading: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      createMany: vi.fn(async ({ data }) => ({ count: data.length })),
    },
    accountCollectionLease: {
      findMany: vi.fn(async () => []),
    },
    agentRouteHealth: {
      findUnique: vi.fn(
        async ({ where }) =>
          store.routeHealth.get(
            `${where.tenantId_scopeKey.tenantId}\0${where.tenantId_scopeKey.scopeKey}`
          ) ?? null
      ),
      upsert: vi.fn(async ({ where, create, update }) => {
        const key = `${where.tenantId_scopeKey.tenantId}\0${where.tenantId_scopeKey.scopeKey}`
        const existing = store.routeHealth.get(key)
        if (!existing) {
          store.routeHealth.set(key, create)
          return create
        }
        const merged = { ...existing, ...update }
        store.routeHealth.set(key, merged)
        return merged
      }),
      updateMany: vi.fn(async ({ where, data }) => {
        let count = 0
        for (const [k, row] of store.routeHealth.entries()) {
          if (
            row.tenantId === where.tenantId &&
            row.harnessKey === where.harnessKey &&
            row.accountRef === where.accountRef &&
            row.bucket === where.bucket &&
            row.status === where.status &&
            (!where.reason || row.reason === where.reason) &&
            (!where.scopeKey?.not || row.scopeKey !== where.scopeKey.not) &&
            (!where.observedAt?.lte || row.observedAt <= where.observedAt.lte)
          ) {
            store.routeHealth.set(k, { ...row, ...data })
            count += 1
          }
        }
        return { count }
      }),
      findMany: vi.fn(async ({ where }) =>
        [...store.routeHealth.values()].filter((row) => {
          if (row.tenantId !== where.tenantId) return false
          if (where.harnessKey && row.harnessKey !== where.harnessKey)
            return false
          if (!where.OR) return true
          return (
            row.status === 'suspended' &&
            (row.resetAt === null || row.resetAt > where.OR[0].OR[1].resetAt.gt)
          )
        })
      ),
    },
    usageObservation: {
      findMany: vi.fn(async () => []),
    },
    execution: {
      findMany: vi.fn(async () => []),
    },
    executionNotice: {
      create: vi.fn(async () => null),
    },
    aiPlan: {
      findFirst: vi.fn(async ({ where }) => {
        return (
          store.aiPlans.find((row) => {
            if ('tenantId' in where && row.tenantId !== where.tenantId)
              return false
            if (where.providerKey && row.providerKey !== where.providerKey)
              return false
            if (where.key && row.key !== where.key) return false
            const aliasFilter = where.aliases?.some?.aliasKey
            if (typeof aliasFilter === 'string') {
              if (!row.aliasKeys.includes(aliasFilter)) return false
            } else if (aliasFilter?.in) {
              if (
                !aliasFilter.in.some((candidate: string) =>
                  row.aliasKeys.includes(candidate)
                )
              ) {
                return false
              }
            }
            return true
          }) ?? null
        )
      }),
      findMany: vi.fn(async ({ where }) => {
        const ids: string[] = where?.id?.in ?? []
        const allowedTenants: Array<string | null> | undefined = where?.OR?.map(
          (clause: { tenantId: string | null }) => clause.tenantId
        )
        return store.aiPlans.filter((row) => {
          if (!ids.includes(row.id)) return false
          if (allowedTenants && !allowedTenants.includes(row.tenantId))
            return false
          return true
        })
      }),
    },
  }
  return { prisma: database }
})

vi.mock('../delivery.machine-repository.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.machine-repository.js')>()
  return {
    ...actual,
    enrollMachine: vi.fn(async ({ tenantId, enrollment, now }) => {
      store.machines.set(`${tenantId}\0${enrollment.machineId}`, {
        id: enrollment.machineId,
        tenantId,
        label: enrollment.label,
        role: enrollment.role,
        osFingerprint: enrollment.facts.osFingerprint,
        facts: enrollment.facts,
        inventories: null,
        draining: false,
        sampledAt: now,
        lastHeartbeatAt: now,
        snapshot: null,
        observedProcesses: null,
        createdAt: now,
        updatedAt: now,
      })
      return 'enrolled' as const
    }),
  }
})

import { createDeliveryRouter } from '../delivery.routes.js'
import { enrollMachine, fleetStatus } from '../delivery.machine-service.js'
import {
  listAccounts,
  retrieveAccount,
  updateAccount,
  upsertAccount,
  upsertAccountInstance,
} from '../delivery.accounts-service.js'
import { upsertRouteHealth } from '../delivery.route-health-service.js'
import { recordLimitSnapshots, usageSummary } from '../delivery.usage.js'

const base = '/v1/organizations/org_1/delivery'

function createTestApp() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

const makeEnrollment = (machineId: string, label: string) => ({
  machineId,
  label,
  role: 'agents' as const,
  facts: {
    os: 'linux',
    arch: 'x64',
    kernel: '6.8.0',
    cpuModel: 'AMD EPYC',
    cpuCount: 8,
    totalMemoryBytes: 16_000_000_000,
    diskTotalBytes: 100_000_000_000,
    diskFreeBytes: 50_000_000_000,
    osFingerprint: Buffer.from(machineId)
      .toString('hex')
      .padEnd(64, '0')
      .slice(0, 64),
  },
})

describe('Accounts, AccountInstances, and cross-machine convergence', () => {
  beforeEach(() => {
    store.salt = null
    store.machines.clear()
    store.aiPlans = SEED_PLANS.map((plan, index) => ({
      id: `aipl_seed_${index}_${plan.key}`,
      tenantId: null,
      providerKey: plan.providerKey,
      key: plan.key,
      name: plan.name,
      prices: plan.prices,
      buckets: plan.buckets,
      aliasKeys: plan.aliases.map((alias) =>
        alias.trim().replace(/\s+/g, ' ').toLowerCase()
      ),
    }))
    store.accounts.clear()
    store.instances.clear()
    store.snapshots.clear()
    store.routeHealth.clear()
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
  })

  afterEach(() => {
    setServiceAuthenticatorForTests(null)
  })

  it('converges two machines sharing one subscription account into 1 Account, 1 window set, and 2 AccountInstances', async () => {
    const enroll1 = await enrollMachine(
      'org_1',
      makeEnrollment('mach_1', 'box-a'),
      null
    )
    const enroll2 = await enrollMachine(
      'org_1',
      makeEnrollment('mach_2', 'box-b'),
      null
    )
    expect(enroll1.error).toBeNull()
    expect(enroll2.error).toBeNull()
    expect(enroll1.data!.accountRefSalt).toBe(enroll2.data!.accountRefSalt)
    const salt = enroll1.data!.accountRefSalt

    const sharedRef = computeAccountRef({
      salt,
      providerKey: 'openai',
      identity: 'org_openai_acct_42',
    })

    // Machine 1 and Machine 2 both upsert the same logical Account and register local instances.
    const a1 = await upsertAccount('org_1', {
      accountRef: sharedRef,
      providerKey: 'openai',
      label: 'Codex Team',
      kind: 'subscription',
      planLabel: 'Pro',
    })
    const a2 = await upsertAccount('org_1', {
      accountRef: sharedRef,
      providerKey: 'openai',
      label: 'Codex Team',
      kind: 'subscription',
    })
    expect(a1.error).toBeNull()
    expect(a2.error).toBeNull()
    expect(a2.data!.id).toBe(a1.data!.id)
    expect(a2.data!.planLabel).toBe('Pro')
    expect(a2.data!.visibility).toBe('organization')

    const inst1 = await upsertAccountInstance('org_1', {
      accountRef: sharedRef,
      machineId: 'mach_1',
      harnessKey: 'codex',
      configLocation: '~/.codex/auth.json',
      lastSeenAt: 1000,
    })
    const inst2 = await upsertAccountInstance('org_1', {
      accountRef: sharedRef,
      machineId: 'mach_2',
      harnessKey: 'codex',
      configLocation: '/home/ci/.codex/auth.json',
      lastSeenAt: 1100,
    })
    expect(inst1.error).toBeNull()
    expect(inst2.error).toBeNull()
    expect(inst1.data!.accountId).toBe(a1.data!.id)
    expect(inst2.data!.accountId).toBe(a1.data!.id)

    // Both machines report readings for the same five_hour window; newer reading from mach_2 wins.
    await recordLimitSnapshots('org_1', {
      snapshots: [
        {
          observedOnMachineId: 'mach_1',
          harnessKey: 'codex',
          accountRef: sharedRef,
          bucket: 'codex',
          windowKind: 'five_hour',
          windowMinutes: 300,
          scope: 'account',
          rawId: 'primary',
          scopeModel: null,
          unit: 'percent',
          used: 60,
          limit: 100,
          usedPercent: 60,
          state: 'available',
          provenance: 'reader',
          confidence: 'high',
          resetsAt: 5000,
          observedAt: 1000,
        },
      ],
    })
    await recordLimitSnapshots('org_1', {
      snapshots: [
        {
          observedOnMachineId: 'mach_2',
          harnessKey: 'codex',
          accountRef: sharedRef,
          bucket: 'codex',
          windowKind: 'five_hour',
          windowMinutes: 300,
          scope: 'account',
          rawId: 'primary',
          scopeModel: null,
          unit: 'percent',
          used: 90,
          limit: 100,
          usedPercent: 90,
          state: 'available',
          provenance: 't3',
          confidence: 'high',
          resetsAt: 5000,
          observedAt: 1100,
        },
        {
          observedOnMachineId: 'mach_2',
          harnessKey: 'codex',
          accountRef: sharedRef,
          bucket: 'codex',
          windowKind: 'weekly',
          windowMinutes: 10080,
          scope: 'account',
          rawId: 'secondary',
          scopeModel: null,
          unit: 'percent',
          used: 25,
          limit: 100,
          usedPercent: 25,
          state: 'available',
          provenance: 'reader',
          confidence: 'high',
          resetsAt: 90000,
          observedAt: 1100,
        },
      ],
    })

    // Storage has 1 Account, 2 AccountInstances, and 1 converged window set (2 rows total).
    expect(store.accounts.size).toBe(1)
    expect(store.instances.size).toBe(2)
    expect(store.snapshots.size).toBe(2)

    const listed = await listAccounts('org_1')
    expect(listed.error).toBeNull()
    expect(listed.data!.accounts).toHaveLength(1)
    expect(listed.data!.accounts[0]!.instances.map((i) => i.machineId)).toEqual(
      ['mach_1', 'mach_2']
    )

    // Bucket-scoped suspension keyed by accountRef reflects on fleetStatus, then clears on available snapshot.
    await upsertRouteHealth(
      'org_1',
      {
        harnessKey: 'codex',
        accountRef: sharedRef,
        model: 'gpt-5.4',
        bucket: 'codex',
        status: 'suspended',
        reason: 'quota',
        resetAt: 5000,
      },
      null,
      1150
    )

    const fleetSuspended = await fleetStatus('org_1', undefined, 1200)
    expect(fleetSuspended.error).toBeNull()
    expect(fleetSuspended.data!.accounts).toEqual([
      expect.objectContaining({
        accountRef: sharedRef,
        label: 'Codex Team',
        providerKey: 'openai',
        kind: 'subscription',
        status: 'suspended',
        machines: ['mach_1', 'mach_2'],
        suspendedModels: ['gpt-5.4'],
        stale: false,
        nextAvailableAt: 5000,
        tightestWindow: expect.objectContaining({
          windowKind: 'five_hour',
          usedPercent: 90,
          provenance: 't3',
          resetsIn: 3800,
        }),
      }),
    ])
    expect(fleetSuspended.data!.accounts[0]!.windows).toHaveLength(2)

    // Recording an available snapshot at t=1300 clears the quota-reason bucket suspension.
    await recordLimitSnapshots('org_1', {
      snapshots: [
        {
          observedOnMachineId: 'mach_1',
          harnessKey: 'codex',
          accountRef: sharedRef,
          bucket: 'codex',
          windowKind: 'five_hour',
          windowMinutes: 300,
          scope: 'account',
          rawId: 'primary',
          scopeModel: null,
          unit: 'percent',
          used: 5,
          limit: 100,
          usedPercent: 5,
          state: 'available',
          provenance: 'reader',
          confidence: 'high',
          resetsAt: 19300,
          observedAt: 1300,
        },
      ],
    })

    const fleetCleared = await fleetStatus('org_1', undefined, 1300)
    expect(fleetCleared.data!.suspendedRoutes).toEqual([])
    expect(fleetCleared.data!.accounts[0]).toMatchObject({
      status: 'active',
      suspendedModels: [],
      nextAvailableAt: null,
    })

    const summary = await usageSummary('org_1', {
      since: '2026-11-14',
      until: '2026-11-15',
      groupBy: 'model',
    })
    expect(summary.error).toBeNull()
    expect(summary.data!.limits).toHaveLength(1)
    expect(summary.data!.limits[0]).toMatchObject({
      accountRef: sharedRef,
      label: 'Codex Team',
      providerKey: 'openai',
      kind: 'subscription',
      status: 'active',
    })
    expect(summary.data!.limits[0]!.windows).toHaveLength(2)
  })

  it('keeps per-machine OpenCode install accounts separate per machine', async () => {
    const enroll1 = await enrollMachine(
      'org_1',
      makeEnrollment('mach_1', 'box-a'),
      null
    )
    const salt = enroll1.data!.accountRefSalt
    await enrollMachine('org_1', makeEnrollment('mach_2', 'box-b'), null)

    const ref1 = computeInstallAccountRef({
      salt,
      providerKey: 'opencode',
      machineId: 'mach_1',
      configLocation: '~/.local/share/opencode/auth.json',
    })
    const ref2 = computeInstallAccountRef({
      salt,
      providerKey: 'opencode',
      machineId: 'mach_2',
      configLocation: '~/.local/share/opencode/auth.json',
    })
    expect(ref1).not.toBe(ref2)

    await upsertAccount('org_1', {
      accountRef: ref1,
      providerKey: 'opencode',
      label: 'OpenCode (box-a)',
      kind: 'install',
    })
    await upsertAccount('org_1', {
      accountRef: ref2,
      providerKey: 'opencode',
      label: 'OpenCode (box-b)',
      kind: 'install',
    })
    await upsertAccountInstance('org_1', {
      accountRef: ref1,
      machineId: 'mach_1',
      harnessKey: 'opencode',
      configLocation: '~/.local/share/opencode/auth.json',
    })
    await upsertAccountInstance('org_1', {
      accountRef: ref2,
      machineId: 'mach_2',
      harnessKey: 'opencode',
      configLocation: '~/.local/share/opencode/auth.json',
    })

    const res = await listAccounts('org_1', { kind: 'install' })
    expect(res.error).toBeNull()
    expect(res.data!.accounts).toHaveLength(2)
    expect(res.data!.accounts[0]!.instances).toHaveLength(1)
    expect(res.data!.accounts[1]!.instances).toHaveLength(1)
  })

  it('supports HTTP CRUD routes and rejects unknown accounts or machines cleanly', async () => {
    await enrollMachine('org_1', makeEnrollment('mach_1', 'box-a'), null)
    const app = createTestApp()
    const hdr = { 'x-876-service-token': 'platform' }
    const httpRef = 'a'.repeat(64)

    for (const body of [
      {
        path: 'accounts',
        providerKey: 'anthropic',
        label: 'Short',
        kind: 'subscription',
      },
      {
        path: 'account-instances',
        machineId: 'mach_1',
        harnessKey: 'claude',
        configLocation: '~/.claude',
      },
    ]) {
      const { path, ...input } = body
      const refused = await request(app)
        .post(`${base}/${path}`)
        .set(hdr)
        .send({ ...input, accountRef: 'a'.repeat(12) })
      expect(refused.status).toBeGreaterThanOrEqual(400)
      expect(JSON.stringify(refused.body)).toContain(
        'accountRef must be the full 64-character reference.'
      )
    }
    // A malformed stored record can still be looked up.
    const lookup = await request(app)
      .get(`${base}/accounts/${'a'.repeat(12)}`)
      .set(hdr)
    expect(lookup.status).toBe(404)

    const created = await request(app).post(`${base}/accounts`).set(hdr).send({
      accountRef: httpRef,
      providerKey: 'anthropic',
      label: 'Work Claude',
      kind: 'subscription',
      visibility: 'organization',
      renew: 'auto',
    })
    expect(created.status).toBe(200)
    expect(created.body.data).toMatchObject({
      accountRef: httpRef,
      label: 'Work Claude',
      visibility: 'organization',
      status: 'active',
      renew: 'auto',
    })
    expect(created.body.data).not.toHaveProperty('tenantId')

    const inst = await request(app)
      .post(`${base}/account-instances`)
      .set(hdr)
      .send({
        accountRef: httpRef,
        machineId: 'mach_1',
        harnessKey: 'claude',
        configLocation: '~/.claude',
        t3InstanceId: 't3_1',
      })
    expect(inst.status).toBe(200)
    expect(inst.body.data).toMatchObject({
      accountRef: httpRef,
      machineId: 'mach_1',
      t3InstanceId: 't3_1',
    })
    expect(inst.body.data).not.toHaveProperty('tenantId')

    const patched = await request(app)
      .patch(`${base}/accounts/${httpRef}`)
      .set(hdr)
      .send({
        label: 'Work Claude Max',
        planLabel: 'Max 20x',
        notes: 'Primary',
      })
    expect(patched.status).toBe(200)
    expect(patched.body.data).toMatchObject({
      label: 'Work Claude Max',
      planLabel: 'Max 20x',
      notes: 'Primary',
    })

    const retrieved = await request(app)
      .get(`${base}/accounts/${httpRef}`)
      .set(hdr)
    expect(retrieved.status).toBe(200)
    expect(retrieved.body.data.instances).toHaveLength(1)

    const missing = await retrieveAccount('org_1', 'ref_missing')
    expect(missing.error?.code).toBe('projects/account-not-found')

    const missingUpdate = await updateAccount('org_1', 'ref_missing', {
      label: 'Nope',
    })
    expect(missingUpdate.error?.code).toBe('projects/account-not-found')

    const missingMachine = await upsertAccountInstance('org_1', {
      accountRef: httpRef,
      machineId: 'mach_missing',
      harnessKey: 'claude',
      configLocation: '~/.claude',
    })
    expect(missingMachine.error?.code).toBe('projects/invalid-request')

    const missingAccountInst = await upsertAccountInstance('org_1', {
      accountRef: 'ref_missing',
      machineId: 'mach_1',
      harnessKey: 'claude',
      configLocation: '~/.claude',
    })
    expect(missingAccountInst.error?.code).toBe('projects/account-not-found')
  })

  describe('data treatment flags', () => {
    it('lets the owner override the plan default and clear it again', async () => {
      await upsertAccount('org_1', {
        accountRef: 'ref_treated',
        providerKey: 'anthropic',
        label: 'Contributor mode',
        kind: 'subscription',
        ownerUserId: 'user_owner',
      })
      const opted = await updateAccount('org_1', 'ref_treated', {
        trainsOnInputs: false,
        zeroRetention: true,
        actorUserId: 'user_owner',
      })
      expect(opted.error).toBeNull()
      expect(opted.data).toMatchObject({
        trainsOnInputs: false,
        zeroRetention: true,
      })
      const cleared = await updateAccount('org_1', 'ref_treated', {
        trainsOnInputs: null,
        actorUserId: 'user_owner',
      })
      expect(cleared.data).toMatchObject({
        trainsOnInputs: null,
        zeroRetention: true,
      })
    })

    it('refuses anyone but the owner of an owned account', async () => {
      await upsertAccount('org_1', {
        accountRef: 'ref_owned',
        providerKey: 'anthropic',
        label: 'Owned',
        kind: 'subscription',
        ownerUserId: 'user_owner',
      })
      const other = await updateAccount('org_1', 'ref_owned', {
        trainsOnInputs: false,
        actorUserId: 'user_other',
      })
      expect(other.error?.code).toBe('projects/forbidden')
      const anonymous = await updateAccount('org_1', 'ref_owned', {
        zeroRetention: true,
      })
      expect(anonymous.error?.code).toBe('projects/forbidden')
      const unrelated = await updateAccount('org_1', 'ref_owned', {
        notes: 'Anyone with operator access can edit other fields.',
      })
      expect(unrelated.error).toBeNull()
    })

    it('lets an operator state treatment for an account nobody owns', async () => {
      await upsertAccount('org_1', {
        accountRef: 'ref_unowned',
        providerKey: 'openai',
        label: 'Discovered',
        kind: 'install',
      })
      const result = await updateAccount('org_1', 'ref_unowned', {
        trainsOnInputs: true,
      })
      expect(result.data?.trainsOnInputs).toBe(true)
    })

    it('does not let a daemon upsert overwrite the owner flags', async () => {
      const account = {
        accountRef: 'ref_treated',
        providerKey: 'anthropic',
        label: 'Contributor mode',
        kind: 'subscription' as const,
      }
      await upsertAccount('org_1', account)
      await updateAccount('org_1', 'ref_treated', { zeroRetention: true })
      const upserted = await upsertAccount('org_1', account)
      expect(upserted.data?.zeroRetention).toBe(true)
    })
  })

  describe('catalogue plan resolution on upsert', () => {
    it('sets planId to the seeded Claude Pro plan when upserting anthropic with planLabel "pro" and exposes plan in fleetStatus', async () => {
      const claudePro = store.aiPlans.find(
        (plan) => plan.providerKey === 'anthropic' && plan.key === 'claude-pro'
      )!
      const result = await upsertAccount('org_1', {
        accountRef: 'ref_claude_pro',
        providerKey: 'anthropic',
        label: 'claude',
        kind: 'subscription',
        planLabel: 'pro',
      })
      expect(result.error).toBeNull()
      expect(result.data?.planLabel).toBe('pro')
      expect(result.data?.planId).toBe(claudePro.id)

      const fleet = await fleetStatus('org_1', undefined, 5000)
      expect(fleet.error).toBeNull()
      const fleetAccount = fleet.data?.accounts.find(
        (account) => account.accountRef === 'ref_claude_pro'
      )
      expect(fleetAccount?.plan).toEqual({
        id: claudePro.id,
        key: 'claude-pro',
        name: 'Claude Pro',
        prices: claudePro.prices.map(
          ({
            amount,
            currency,
            period,
          }: {
            amount: string
            currency: string
            period: string
          }) => ({
            amount,
            currency,
            period,
          })
        ),
        buckets: claudePro.buckets.map(
          ({
            key,
            windowMinutes,
            notes,
          }: {
            key: string
            windowMinutes: number | null
            notes: string | null
          }) => ({
            key,
            windowMinutes,
            notes,
          })
        ),
      })
    })

    it('skips resolution when an explicit owner-set planId is provided', async () => {
      const result = await upsertAccount('org_1', {
        accountRef: 'ref_owner_override',
        providerKey: 'anthropic',
        label: 'claude-owner',
        kind: 'subscription',
        planId: 'aipl_owner_override',
        planLabel: 'pro',
      })
      expect(result.error).toBeNull()
      expect(result.data?.planId).toBe('aipl_owner_override')
      expect(result.data?.planLabel).toBe('pro')
    })

    it('follows a new reported plan, but never over a plan someone chose', async () => {
      const account = {
        accountRef: 'ref_upgraded',
        providerKey: 'anthropic',
        label: 'claude',
        kind: 'subscription',
      } as const
      const planId = (key: string) =>
        store.aiPlans.find((plan) => plan.key === key)!.id
      await upsertAccount('org_1', { ...account, planLabel: 'pro' })
      const upgraded = await upsertAccount('org_1', {
        ...account,
        planLabel: 'max',
      })
      expect(upgraded.data?.planId).toBe(planId('claude-max'))

      await updateAccount('org_1', account.accountRef, {
        planId: planId('claude-pro'),
      })
      for (const planLabel of ['max', 'ultra']) {
        const synced = await upsertAccount('org_1', { ...account, planLabel })
        expect(synced.data?.planId).toBe(planId('claude-pro'))
        expect(synced.data?.planLabel).toBe(planLabel)
      }
    })

    it('keeps planLabel "free" with null planId for google accounts', async () => {
      const result = await upsertAccount('org_1', {
        accountRef: 'ref_google_free',
        providerKey: 'google',
        label: 'agy-free',
        kind: 'subscription',
        planLabel: 'free',
      })
      expect(result.error).toBeNull()
      expect(result.data?.planLabel).toBe('free')
      expect(result.data?.planId).toBeNull()

      await enrollMachine('org_1', makeEnrollment('mach_1', 'box-a'), null)
      await upsertAccountInstance('org_1', {
        accountRef: 'ref_google_free',
        machineId: 'mach_1',
        harnessKey: 'agy',
        configLocation: '~/.gemini',
      })
      const fleet = await fleetStatus('org_1', undefined, 5000)
      const fleetAccount = fleet.data?.accounts.find(
        (account) => account.accountRef === 'ref_google_free'
      )
      expect(fleetAccount?.plan).toBeNull()
    })
  })
})

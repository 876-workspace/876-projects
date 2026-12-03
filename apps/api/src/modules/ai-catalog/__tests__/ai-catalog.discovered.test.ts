import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'

const { deliveryMod, fakeDb, resolver } = vi.hoisted(() => ({
  deliveryMod: { resolveEnabledTenant: vi.fn() },
  fakeDb: {
    machine: {
      findUnique: vi.fn(),
    },
    aiDiscoveredHarnessModel: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
  },
  resolver: {
    resolveCatalogModel: vi.fn(),
  },
}))

vi.mock('../../delivery/index.js', () => deliveryMod)
vi.mock('../ai-catalog.transaction-repository.js', () => ({
  db: () => fakeDb,
  withCatalogTransaction: async <T>(work: () => Promise<T>) => work(),
}))
vi.mock('../ai-catalog.resolver.js', () => resolver)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tnt_1', organizationId: 'org_1' })),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

import { createAiCatalogRouter } from '../ai-catalog.routes.js'
import {
  canonicalCatalogHarnessKey,
  listDiscoveredModels,
  recordDiscoveredModels,
} from '../ai-catalog.service.js'

function createApp() {
  const app = express()
  app.use(express.json())
  const runsRouter = express.Router({ mergeParams: true })
  runsRouter.use((req, _res, next) => {
    req.url = `/delivery${req.url}`
    next()
  })
  runsRouter.use(createAiCatalogRouter())
  app.use('/v1/organizations/:organizationId/runs', runsRouter)
  app.use('/v1/organizations/:organizationId', createAiCatalogRouter())
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

const BASE = '/v1/organizations/org_1/delivery/ai-catalog'
const RUNS_BASE = '/v1/organizations/org_1/runs/ai-catalog'

type StoredRow = {
  id: string
  tenantId: string
  machineId: string
  harnessKey: string
  accountRef: string
  rawModelIdentifier: string
  canonicalModelKey: string | null
  observationId: string | null
  source: string
  harnessVersion: string | null
  loginFingerprint: string | null
  configLocation: string | null
  status: string
  firstSeenAt: bigint
  lastSeenAt: bigint
  createdAt: bigint
  updatedAt: bigint
}

let store: Map<string, StoredRow>

function rowKey(
  tenantId: string,
  machineId: string,
  harnessKey: string,
  accountRef: string,
  rawModelIdentifier: string
) {
  return [tenantId, machineId, harnessKey, accountRef, rawModelIdentifier].join(
    '\0'
  )
}

type DiscoveredCompositeKey = {
  tenantId: string
  machineId: string
  harnessKey: string
  accountRef: string
  rawModelIdentifier: string
}

type StringMatch = string | { contains?: string; mode?: string }

type DiscoveredWhere = {
  tenantId?: string
  machineId?: string
  accountRef?: string
  harnessKey?: string
  source?: string
  status?: string
  rawModelIdentifier?: { notIn?: string[] }
  AND?: Array<{
    OR?: Array<{
      canonicalModelKey?: StringMatch
      rawModelIdentifier?: StringMatch
    }>
  }>
}

function matchesStringFilter(
  value: string | null,
  filter: StringMatch | undefined
): boolean {
  if (filter === undefined) return true
  if (typeof filter === 'string') return value === filter
  if (filter.contains !== undefined) {
    if (value === null) return false
    return filter.mode === 'insensitive'
      ? value.toLowerCase().includes(filter.contains.toLowerCase())
      : value.includes(filter.contains)
  }
  return true
}

beforeEach(() => {
  vi.resetAllMocks()
  store = new Map()
  deliveryMod.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tnt_1' },
    error: null,
  })
  fakeDb.machine.findUnique.mockImplementation(
    async ({ where }: { where: { tenantId_id: { id: string } } }) =>
      where.tenantId_id.id === 'machine_missing'
        ? null
        : { id: where.tenantId_id.id }
  )
  fakeDb.aiDiscoveredHarnessModel.findUnique.mockImplementation(
    async ({
      where,
    }: {
      where: {
        tenantId_machineId_harnessKey_accountRef_rawModelIdentifier: DiscoveredCompositeKey
      }
    }) => {
      const k =
        where.tenantId_machineId_harnessKey_accountRef_rawModelIdentifier
      const existing = store.get(
        rowKey(
          k.tenantId,
          k.machineId,
          k.harnessKey,
          k.accountRef,
          k.rawModelIdentifier
        )
      )
      return existing ? { ...existing } : null
    }
  )
  fakeDb.aiDiscoveredHarnessModel.upsert.mockImplementation(
    async ({
      where,
      create,
      update,
    }: {
      where: {
        tenantId_machineId_harnessKey_accountRef_rawModelIdentifier: DiscoveredCompositeKey
      }
      create: StoredRow
      update: Partial<StoredRow>
    }) => {
      const k =
        where.tenantId_machineId_harnessKey_accountRef_rawModelIdentifier
      const key = rowKey(
        k.tenantId,
        k.machineId,
        k.harnessKey,
        k.accountRef,
        k.rawModelIdentifier
      )
      const existing = store.get(key)
      const saved: StoredRow = existing
        ? { ...existing, ...update }
        : { ...create }
      store.set(key, saved)
      return { ...saved }
    }
  )
  fakeDb.aiDiscoveredHarnessModel.findMany.mockImplementation(
    async ({
      where = {},
      take,
    }: {
      where?: DiscoveredWhere
      take?: number
    }) => {
      const rows = [...store.values()].filter((row) => {
        if (where.tenantId && row.tenantId !== where.tenantId) return false
        if (where.machineId && row.machineId !== where.machineId) return false
        if (where.accountRef && row.accountRef !== where.accountRef)
          return false
        if (where.harnessKey && row.harnessKey !== where.harnessKey)
          return false
        if (where.source && row.source !== where.source) return false
        if (where.status && row.status !== where.status) return false
        if (
          where.rawModelIdentifier?.notIn &&
          where.rawModelIdentifier.notIn.includes(row.rawModelIdentifier)
        ) {
          return false
        }
        if (where.AND) {
          for (const clause of where.AND) {
            if (clause.OR) {
              const anyMatch = clause.OR.some(
                (cond) =>
                  (cond.canonicalModelKey !== undefined &&
                    matchesStringFilter(
                      row.canonicalModelKey,
                      cond.canonicalModelKey
                    )) ||
                  (cond.rawModelIdentifier !== undefined &&
                    matchesStringFilter(
                      row.rawModelIdentifier,
                      cond.rawModelIdentifier
                    ))
              )
              if (!anyMatch) return false
            }
          }
        }
        return true
      })
      return (take !== undefined ? rows.slice(0, take) : rows).map((row) => ({
        ...row,
      }))
    }
  )
  fakeDb.aiDiscoveredHarnessModel.updateMany.mockImplementation(
    async ({
      where,
      data,
    }: {
      where: { id?: { in?: string[] } }
      data: Partial<StoredRow>
    }) => {
      const ids = new Set(where.id?.in ?? [])
      let count = 0
      for (const row of store.values()) {
        if (ids.has(row.id)) {
          Object.assign(row, data)
          count += 1
        }
      }
      return { count }
    }
  )
  resolver.resolveCatalogModel.mockImplementation(
    async (input: { rawModelIdentifier: string }) => {
      if (input.rawModelIdentifier === 'gpt-6-astra') {
        return {
          canonicalModelKey: 'gpt-6-astra',
          modelFamily: 'gpt-6',
          modelDeveloperOrgKey: 'openai',
          nativeModelProviderKey: 'openai',
          observationId: null,
        }
      }
      return {
        canonicalModelKey: null,
        modelFamily: null,
        modelDeveloperOrgKey: null,
        nativeModelProviderKey: null,
        observationId: `aiobs_${input.rawModelIdentifier}`,
      }
    }
  )
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
})

afterEach(() => setServiceAuthenticatorForTests(null))

describe('canonicalCatalogHarnessKey', () => {
  it('normalizes CLI launch ids to canonical catalog harness keys', () => {
    expect(canonicalCatalogHarnessKey('codex')).toBe('codex-cli')
    expect(canonicalCatalogHarnessKey('claude')).toBe('claude-code')
    expect(canonicalCatalogHarnessKey('agy')).toBe('antigravity')
    expect(canonicalCatalogHarnessKey('grok')).toBe('grok-build')
    expect(canonicalCatalogHarnessKey('opencode')).toBe('opencode')
    expect(canonicalCatalogHarnessKey('codex-cli')).toBe('codex-cli')
  })
})

describe('ai-catalog discovered models endpoints and service', () => {
  it('requires authentication on POST and GET discovered-models routes', async () => {
    const app = createApp()
    const postUnauth = await request(app)
      .post(`${BASE}/discovered-models`)
      .send({
        machineId: 'machine_1',
        harnessKey: 'codex',
        accountRef: 'acct_1',
        models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'probe' }],
      })
    expect(postUnauth.status).toBe(401)

    const getUnauth = await request(app).get(`${BASE}/discovered-models`)
    expect(getUnauth.status).toBe(401)
  })

  it('rejects unknown machines, flag-like model tokens, and future timestamps', async () => {
    const app = createApp()
    const missingMachine = await request(app)
      .post(`${BASE}/discovered-models`)
      .set('x-876-service-token', 'platform')
      .send({
        machineId: 'machine_missing',
        harnessKey: 'codex',
        accountRef: 'acct_1',
        models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'probe' }],
      })
    expect(missingMachine.status).toBe(400)
    expect(missingMachine.body.error.message).toContain('Machine not found')

    const badToken = await request(app)
      .post(`${BASE}/discovered-models`)
      .set('x-876-service-token', 'platform')
      .send({
        machineId: 'machine_1',
        harnessKey: 'codex',
        accountRef: 'acct_1',
        models: [{ rawModelIdentifier: '--bad-flag', source: 'probe' }],
      })
    expect(badToken.status).toBe(400)

    const future = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'probe' }],
      discoveredAt: Math.floor(Date.now() / 1000) + 3600,
    })
    expect(future.data).toBeNull()
    expect(future.error?.code).toBe('projects/invalid-request')
  })

  it('records known and unknown models per machine and per account, normalizing harness keys and deduplicating sources', async () => {
    const app = createApp()
    const first = await request(app)
      .post(`${BASE}/discovered-models`)
      .set('x-876-service-token', 'platform')
      .send({
        machineId: 'machine_hz',
        harnessKey: 'codex',
        accountRef: 'acct_pro',
        mode: 'snapshot',
        harnessVersion: '1.2.0',
        loginFingerprint: 'fp_pro_1',
        configLocation: '~/.codex',
        models: [
          { rawModelIdentifier: 'gpt-6-astra', source: 'config' },
          { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
          { rawModelIdentifier: 'gpt-7-canary', source: 'probe' },
        ],
      })
    expect(first.status).toBe(200)
    expect(first.body.data).toMatchObject({
      object: 'projects.ai-discovered-harness-models-sync',
      machineId: 'machine_hz',
      harnessKey: 'codex-cli',
      accountRef: 'acct_pro',
      recorded: 2,
      markedMissing: 0,
      observationsCreatedOrUpdated: 1,
    })
    expect(first.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rawModelIdentifier: 'gpt-6-astra',
          canonicalModelKey: 'gpt-6-astra',
          observationId: null,
          source: 'probe',
          status: 'active',
        }),
        expect.objectContaining({
          rawModelIdentifier: 'gpt-7-canary',
          canonicalModelKey: null,
          observationId: 'aiobs_gpt-7-canary',
          source: 'probe',
          status: 'active',
        }),
      ])
    )
    expect(resolver.resolveCatalogModel).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tnt_1',
        rawModelIdentifier: 'gpt-7-canary',
        harnessKey: 'codex-cli',
        recordObservation: true,
      })
    )

    // Second account on another machine reports a different model set independently.
    const second = await request(app)
      .post(`${RUNS_BASE}/discovered-models`)
      .set('x-876-service-token', 'platform')
      .send({
        machineId: 'machine_foxy',
        harnessKey: 'agy',
        accountRef: 'acct_ultra',
        mode: 'snapshot',
        harnessVersion: '2.0.0',
        loginFingerprint: 'fp_ultra_1',
        configLocation: '~/agy2-home/.gemini',
        models: [{ rawModelIdentifier: 'gemini-4-neon-xhigh', source: 'probe' }],
      })
    expect(second.status).toBe(200)
    expect(second.body.data.harnessKey).toBe('antigravity')

    // Filter by launch id (`codex`) and account (`acct_pro`) returns only machine_hz / acct_pro.
    const filtered = await request(app)
      .get(`${BASE}/discovered-models`)
      .query({ harness: 'codex', account: 'acct_pro', machine: 'machine_hz' })
      .set('x-876-service-token', 'platform')
    expect(filtered.status).toBe(200)
    expect(filtered.body.data.data).toHaveLength(2)
    expect(
      filtered.body.data.data.map(
        (item: { rawModelIdentifier: string }) => item.rawModelIdentifier
      )
    ).toEqual(expect.arrayContaining(['gpt-6-astra', 'gpt-7-canary']))

    // Filter by unknown raw model id finds the exact machine & account offering it.
    const byModel = await listDiscoveredModels('org_1', {
      model: 'gemini-4-neon-xhigh',
    })
    expect(byModel.error).toBeNull()
    expect(byModel.data?.items).toHaveLength(1)
    expect(byModel.data?.items[0]).toMatchObject({
      machineId: 'machine_foxy',
      harnessKey: 'antigravity',
      accountRef: 'acct_ultra',
      rawModelIdentifier: 'gemini-4-neon-xhigh',
    })
  })

  it('tracks snapshot retirement vs merge additions without clobbering same-context launched models', async () => {
    // 1. Initial probe discovers gpt-6-astra and gpt-old
    await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'snapshot',
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_1',
      models: [
        { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
        { rawModelIdentifier: 'gpt-old', source: 'probe' },
      ],
    })

    // 2. Merge mode records a confirmed launched unknown model without retiring probed models
    const merged = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'merge',
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_1',
      models: [{ rawModelIdentifier: 'gpt-canary-launch', source: 'launch' }],
    })
    expect(merged.error).toBeNull()
    expect(merged.data?.markedMissing).toBe(0)

    // 3. Newer snapshot under same version+login drops gpt-old, keeps gpt-6-astra, preserves launched gpt-canary-launch
    const updated = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'snapshot',
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_1',
      models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'probe' }],
    })
    expect(updated.error).toBeNull()
    expect(updated.data?.markedMissing).toBe(1)

    const active = await listDiscoveredModels('org_1', {
      machine: 'machine_1',
      account: 'acct_1',
      status: 'active',
    })
    expect(active.data?.items.map((item) => item.rawModelIdentifier)).toEqual(
      expect.arrayContaining(['gpt-6-astra', 'gpt-canary-launch'])
    )
    expect(active.data?.items).toHaveLength(2)

    const missing = await listDiscoveredModels('org_1', {
      machine: 'machine_1',
      account: 'acct_1',
      status: 'missing',
    })
    expect(missing.data?.items.map((item) => item.rawModelIdentifier)).toEqual([
      'gpt-old',
    ])

    // 4. Snapshot after login change retires the old-login launched model too
    const afterLogin = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'snapshot',
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_2',
      models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'probe' }],
    })
    expect(afterLogin.error).toBeNull()
    expect(afterLogin.data?.markedMissing).toBe(1)
  })

  it('preserves higher-precedence source across repeat reports without downgrading probe or launch rows', async () => {
    const t0 = Math.floor(Date.now() / 1000) - 300

    // Seed probe row and config row
    const initial = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'merge',
      discoveredAt: t0,
      models: [
        { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
        { rawModelIdentifier: 'gpt-config-first', source: 'config' },
      ],
    })
    expect(initial.error).toBeNull()

    // Later launch and config reports must not downgrade probe; launch upgrades config
    const second = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'merge',
      discoveredAt: t0 + 10,
      models: [
        { rawModelIdentifier: 'gpt-6-astra', source: 'launch' },
        { rawModelIdentifier: 'gpt-config-first', source: 'launch' },
      ],
    })
    expect(second.error).toBeNull()
    expect(second.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rawModelIdentifier: 'gpt-6-astra',
          source: 'probe',
        }),
        expect.objectContaining({
          rawModelIdentifier: 'gpt-config-first',
          source: 'launch',
        }),
      ])
    )

    // Subsequent config report must not downgrade either probe or launch
    const third = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'merge',
      discoveredAt: t0 + 20,
      models: [
        { rawModelIdentifier: 'gpt-6-astra', source: 'config' },
        { rawModelIdentifier: 'gpt-config-first', source: 'config' },
      ],
    })
    expect(third.error).toBeNull()
    expect(third.data?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rawModelIdentifier: 'gpt-6-astra',
          source: 'probe',
        }),
        expect.objectContaining({
          rawModelIdentifier: 'gpt-config-first',
          source: 'launch',
        }),
      ])
    )

    // Probe report upgrades a launch row to probe
    const fourth = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'merge',
      discoveredAt: t0 + 30,
      models: [{ rawModelIdentifier: 'gpt-config-first', source: 'probe' }],
    })
    expect(fourth.error).toBeNull()
    expect(fourth.data?.items[0]).toMatchObject({
      rawModelIdentifier: 'gpt-config-first',
      source: 'probe',
    })
  })

  it('never moves lastSeenAt backwards on out-of-order or retried reports', async () => {
    const newer = Math.floor(Date.now() / 1000) - 100
    const older = newer - 600
    const newest = newer + 30

    const first = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'snapshot',
      discoveredAt: newer,
      models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'probe' }],
    })
    expect(first.error).toBeNull()
    expect(first.data?.items[0]?.lastSeenAt).toBe(newer)

    const retriedOlder = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'merge',
      discoveredAt: older,
      models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'launch' }],
    })
    expect(retriedOlder.error).toBeNull()
    expect(retriedOlder.data?.items[0]).toMatchObject({
      rawModelIdentifier: 'gpt-6-astra',
      source: 'probe',
      lastSeenAt: newer,
    })

    const advanced = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'snapshot',
      discoveredAt: newest,
      models: [{ rawModelIdentifier: 'gpt-6-astra', source: 'probe' }],
    })
    expect(advanced.error).toBeNull()
    expect(advanced.data?.items[0]?.lastSeenAt).toBe(newest)
  })

  it('marks nothing missing when a snapshot report contains zero models', async () => {
    await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'snapshot',
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_1',
      models: [
        { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
        { rawModelIdentifier: 'gpt-7-canary', source: 'probe' },
      ],
    })

    fakeDb.aiDiscoveredHarnessModel.findMany.mockClear()
    fakeDb.aiDiscoveredHarnessModel.updateMany.mockClear()

    const emptySnapshot = await recordDiscoveredModels('org_1', {
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_1',
      mode: 'snapshot',
      harnessVersion: '1.0.0',
      loginFingerprint: 'fp_1',
      models: [],
    })

    expect(emptySnapshot.error).toBeNull()
    expect(emptySnapshot.data).toMatchObject({
      recorded: 0,
      markedMissing: 0,
      observationsCreatedOrUpdated: 0,
      items: [],
    })
    expect(fakeDb.aiDiscoveredHarnessModel.findMany).not.toHaveBeenCalled()
    expect(fakeDb.aiDiscoveredHarnessModel.updateMany).not.toHaveBeenCalled()

    const active = await listDiscoveredModels('org_1', {
      machine: 'machine_1',
      account: 'acct_1',
      status: 'active',
    })
    expect(active.error).toBeNull()
    expect(active.data?.items.map((item) => item.rawModelIdentifier)).toEqual(
      expect.arrayContaining(['gpt-6-astra', 'gpt-7-canary'])
    )
    expect(active.data?.items).toHaveLength(2)
  })
})

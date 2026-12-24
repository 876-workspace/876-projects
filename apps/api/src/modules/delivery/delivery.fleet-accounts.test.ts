import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler, notFoundHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'

const mocks = vi.hoisted(() => ({
  repository: {
    listMachines: vi.fn(),
    listMachineIdentities: vi.fn(),
    listLimitSnapshots: vi.fn(),
    listActiveBindings: vi.fn(),
    listExecutionsByIds: vi.fn(),
  },
  accounts: { listAccounts: vi.fn() },
  shared: { resolveEnabledTenant: vi.fn() },
  routes: { listRouteHealth: vi.fn() },
  locks: { list: vi.fn() },
  trends: vi.fn(),
  plans: vi.fn(),
}))
vi.mock('./delivery.machine-repository.js', () => mocks.repository)
vi.mock('./delivery.accounts-repository.js', () => mocks.accounts)
vi.mock('./delivery.service.js', () => mocks.shared)
vi.mock('./delivery.repository.js', () => ({ listRepositories: vi.fn() }))
vi.mock('./delivery.route-health-service.js', () => ({
  ...mocks.routes,
  serializeRouteHealth: (row: unknown) => row,
}))
vi.mock('./delivery.locks-repository.js', () => mocks.locks)
vi.mock('./delivery.fleet-repository.js', async () => {
  const { fleetReadFrom } = await import('./__fixtures__/fleet-read.js')
  return fleetReadFrom({
    machines: mocks.repository.listMachines,
    bindings: mocks.repository.listActiveBindings,
    limits: mocks.repository.listLimitSnapshots,
    locks: mocks.locks.list,
    accounts: mocks.accounts.listAccounts,
    routes: async () => (await mocks.routes.listRouteHealth()).data,
  })
})
vi.mock('./delivery.usage-history.js', () => ({
  acquireCollectionLeases: vi.fn(),
  readAccountTrends: mocks.trends,
}))
vi.mock('./delivery.account-plan.js', async (load) => ({
  ...(await load<typeof import('./delivery.account-plan.js')>()),
  loadAccountPlansByIds: mocks.plans,
}))
vi.mock('../execution-requests/index.js', () => ({}))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant_1', organizationId: 'org_1' }),
}))

import { fleetAccounts, fleetStatus } from './delivery.machine-service.js'
import { createDeliveryRouter } from './delivery.routes.js'

const now = 5000
const viewer = { userId: 'usr_alice' }
const shared = 'a'.repeat(64)
const own = 'b'.repeat(64)
const hidden = 'c'.repeat(64)

/** What `listMachineIdentities` selects; `listMachines` returns more. */
const identity = (id: string, overrides: object = {}) => ({
  id,
  label: id,
  osFingerprint: id,
  lastHeartbeatAt: BigInt(now - 5),
  sampledAt: BigInt(now - 5),
  updatedAt: BigInt(now - 5),
  createdAt: 100n,
  ownerUserId: null as string | null,
  visibility: 'organization',
  enrollments: [{ revokedAt: null as bigint | null }],
  ...overrides,
})
const machines = [
  identity('mch_shared'),
  // The same computer enrolled earlier: its installs belong to `mch_shared`.
  identity('mch_former', {
    osFingerprint: 'mch_shared',
    lastHeartbeatAt: 100n,
    sampledAt: 100n,
    updatedAt: 100n,
    enrollments: [{ revokedAt: 200n }],
  }),
  identity('mch_bob', { ownerUserId: 'usr_bob', visibility: 'private' }),
]
const account = (accountRef: string, overrides: object = {}) => ({
  id: `acct_${accountRef[0]}`,
  tenantId: 'tenant_1',
  accountRef,
  label: `account-${accountRef[0]}`,
  providerKey: 'anthropic',
  kind: 'subscription',
  planId: null,
  planLabel: 'max',
  trainsOnInputs: null,
  zeroRetention: null,
  status: 'active',
  renewsAt: null,
  renew: null,
  notes: null,
  createdAt: 100n,
  updatedAt: 100n,
  ownerUserId: null,
  visibility: 'organization',
  instances: [
    {
      id: `instance_${accountRef[0]}`,
      accountId: `acct_${accountRef[0]}`,
      machineId: 'mch_former',
      harnessKey: 'claude',
      profileKey: null,
      enabled: true,
      createdAt: 100n,
      updatedAt: 100n,
    },
  ],
  ...overrides,
})
const limit = (accountRef: string, usedPercent: number) => ({
  accountRef,
  usedPercent,
  harnessKey: 'claude',
  bucket: 'claude',
  windowKind: 'five_hour',
  windowMinutes: 300,
  scope: 'account',
  rawId: null,
  scopeModel: null,
  unit: 'percent',
  used: null,
  limit: null,
  state: 'available',
  cleared: false,
  provenance: 'reported',
  confidence: 'high',
  resetsAt: BigInt(now + 3600),
  observedAt: BigInt(now - 10),
  observedOnMachineId: 'mch_shared',
})

function app() {
  const result = express()
  result.use('/v1/organizations/:organizationId', createDeliveryRouter())
  result.use(notFoundHandler)
  result.use(errorHandler)
  return result
}

beforeEach(() => {
  vi.clearAllMocks()
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
  mocks.shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant_1', organizationId: 'org_1' },
    error: null,
  })
  mocks.repository.listMachineIdentities.mockResolvedValue(machines)
  mocks.repository.listMachines.mockResolvedValue(
    machines.map((machine) => ({
      tenantId: 'tenant_1',
      role: 'agents',
      facts: null,
      snapshot: null,
      inventories: null,
      observedProcesses: null,
      stopCandidates: null,
      cleanupReport: null,
      heavyStats: null,
      t3EnvironmentId: null,
      t3Version: null,
      t3LinkedEnvironments: null,
      draining: false,
      ...machine,
    }))
  )
  mocks.repository.listActiveBindings.mockResolvedValue([])
  mocks.repository.listExecutionsByIds.mockResolvedValue([])
  mocks.locks.list.mockResolvedValue([])
  mocks.accounts.listAccounts.mockResolvedValue([
    account(shared, { planId: 'plan_max' }),
    account(own, { ownerUserId: 'usr_alice', visibility: 'private' }),
    account(hidden, { ownerUserId: 'usr_bob', visibility: 'private' }),
  ])
  mocks.repository.listLimitSnapshots.mockResolvedValue([
    limit(shared, 40),
    limit(own, 15),
    limit(hidden, 85),
  ])
  mocks.routes.listRouteHealth.mockResolvedValue({ data: [], error: null })
  mocks.plans.mockResolvedValue(
    new Map([
      ['plan_max', { id: 'plan_max', key: 'claude-max', name: 'Claude Max' }],
    ])
  )
  mocks.trends.mockResolvedValue(
    new Map([
      [
        shared,
        {
          history: [],
          collector: { machineId: 'mch_shared', expiresAt: 9000 },
        },
      ],
      [
        own,
        { history: [], collector: { machineId: 'mch_bob', expiresAt: 9000 } },
      ],
    ])
  )
})
afterEach(() => setServiceAuthenticatorForTests(null))

describe('fleet accounts read', () => {
  it('returns the accounts the whole fleet read returns', async () => {
    const fleet = await fleetStatus('org_1', undefined, now, viewer)
    const read = await fleetAccounts('org_1', viewer, { now })

    expect(read.error).toBeNull()
    expect(read.data).toHaveLength(2)
    expect(read.data).toEqual(fleet.data?.accounts)
  })

  it('keeps canonical machines, plans and collectors', async () => {
    const { data } = await fleetAccounts('org_1', viewer, { now })
    const accounts = new Map(data?.map((row) => [row.accountRef, row]))

    expect(accounts.get(shared)).toMatchObject({
      installs: [{ machineId: 'mch_shared' }],
      plan: { key: 'claude-max' },
      collector: { machineId: 'mch_shared' },
    })
    expect(accounts.get(own)?.collector).toBeNull()
    expect(accounts.get(own)?.readiness).toBeDefined()
  })

  it("never returns another member's private account", async () => {
    const { data } = await fleetAccounts('org_1', viewer, { now })

    expect(data?.map((row) => row.accountRef).sort()).toEqual([shared, own])
    expect(mocks.trends).toHaveBeenCalledWith('tenant_1', [shared, own], now)
  })

  it('reads no bindings, locks, executions or heartbeats', async () => {
    await fleetAccounts('org_1', viewer, { now })

    expect(mocks.repository.listActiveBindings).not.toHaveBeenCalled()
    expect(mocks.repository.listExecutionsByIds).not.toHaveBeenCalled()
    expect(mocks.locks.list).not.toHaveBeenCalled()
    expect(mocks.repository.listMachines).not.toHaveBeenCalled()
  })

  it('leaves disabled accounts out unless they are asked for', async () => {
    mocks.accounts.listAccounts.mockResolvedValue([
      account(shared, { status: 'disabled' }),
    ])
    mocks.repository.listLimitSnapshots.mockResolvedValue([limit(shared, 40)])

    expect((await fleetAccounts('org_1', viewer, { now })).data).toEqual([])
    expect(
      (await fleetAccounts('org_1', viewer, { now, includeDisabled: true }))
        .data
    ).toHaveLength(1)
  })

  it('answers GET /delivery/fleet/accounts for the attested actor', async () => {
    const response = await request(app())
      .get('/v1/organizations/org_1/delivery/fleet/accounts')
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_alice')

    expect(response.status).toBe(200)
    expect(response.body.data.object).toBe('fleet_accounts')
    expect(
      response.body.data.accounts
        .map((row: { accountRef: string }) => row.accountRef)
        .sort()
    ).toEqual([shared, own])
  })

  it('refuses a request without a machine operator', async () => {
    const response = await request(app()).get(
      '/v1/organizations/org_1/delivery/fleet/accounts'
    )
    expect(response.status).toBe(401)
  })
})

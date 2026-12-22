import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler, notFoundHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'

const { repository, accountsRepo, shared, delivery, routeHealth, locksRepo } =
  vi.hoisted(() => ({
    repository: {
      enrollMachine: vi.fn(),
      listMachines: vi.fn(),
      listLimitSnapshots: vi.fn(),
      findMachineCredential: vi.fn(),
      recordMachineHeartbeat: vi.fn(),
      recordCheckouts: vi.fn(),
      readClaimsVersion: vi.fn(),
      listActiveBindings: vi.fn(),
      listAcceptedT3Bindings: vi.fn(),
      listExecutionsByIds: vi.fn(),
      setMachineDraining: vi.fn(),
      revokeMachine: vi.fn(),
      takePendingCommands: vi.fn(),
    },
    accountsRepo: {
      listAccounts: vi.fn(),
    },
    shared: {
      resolveEnabledTenant: vi.fn(),
      ensureTenantAccountRefSalt: vi.fn(),
    },
    delivery: { listRepositories: vi.fn() },
    routeHealth: { listRouteHealth: vi.fn() },
    locksRepo: { list: vi.fn() },
  }))

vi.mock('./delivery.machine-repository.js', () => repository)
vi.mock('./delivery.accounts-repository.js', () => accountsRepo)
vi.mock('./delivery.service.js', () => shared)
vi.mock('./delivery.repository.js', () => delivery)
vi.mock('./delivery.route-health-service.js', () => routeHealth)
vi.mock('./delivery.locks-repository.js', () => locksRepo)
vi.mock('./delivery.usage-history.js', () => ({
  acquireCollectionLeases: vi.fn(),
  readAccountTrends: vi.fn(async () => new Map()),
}))

const executionRequests = vi.hoisted(() => ({
  claimExecutionRequest: vi.fn(),
  postExecutionRequest: vi.fn(),
  acknowledgeExecutionRequest: vi.fn(),
  releaseExecutionRequest: vi.fn(),
  finishExecutionRequest: vi.fn(),
  cancelExecutionRequest: vi.fn(),
  moveExecutionRequest: vi.fn(),
  executionBoard: vi.fn(),
  listExecutionRequests: vi.fn(),
}))
vi.mock('../execution-requests/index.js', () => executionRequests)
const reconcileTenantIfDue = vi.hoisted(() => vi.fn(async () => []))
vi.mock('../agent-sessions/agent-session.service.js', () => ({
  reconcileTenantIfDue,
}))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'tenant_1',
    organizationId: 'org_1',
  })),
}))

import { fleetStatus } from './delivery.machine-service.js'
import { createDeliveryRouter } from './delivery.routes.js'

const now = 5000

const baseMachine = {
  tenantId: 'tenant_1',
  role: 'agents',
  facts: null,
  osFingerprint: null,
  snapshot: null,
  sampledAt: BigInt(now - 5),
  lastHeartbeatAt: BigInt(now - 5),
  inventories: null,
  observedProcesses: null,
  stopCandidates: null,
  cleanupReport: null,
  heavyStats: null,
  t3EnvironmentId: null,
  t3Version: null,
  t3LinkedEnvironments: null,
  draining: false,
  createdAt: 100n,
  updatedAt: BigInt(now - 5),
  enrollments: [{ revokedAt: null }],
}

const baseAccount = {
  tenantId: 'tenant_1',
  providerKey: 'anthropic',
  kind: 'subscription',
  planId: null,
  planLabel: 'Max 20x',
  trainsOnInputs: null,
  zeroRetention: null,
  status: 'active',
  renewsAt: null,
  renew: null,
  notes: null,
  createdAt: 100n,
  updatedAt: 100n,
  instances: [],
}

const baseLimit = {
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
}

function app() {
  const result = express()
  result.use(express.json())
  result.use('/v1/organizations/:organizationId', createDeliveryRouter())
  result.use(notFoundHandler)
  result.use(errorHandler)
  return result
}

describe('fleet status and personal queue access with two owners', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
    shared.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'tenant_1', organizationId: 'org_1' },
      error: null,
    })
    routeHealth.listRouteHealth.mockResolvedValue({ data: [], error: null })
    repository.listActiveBindings.mockResolvedValue([])
    repository.listExecutionsByIds.mockResolvedValue([])
    locksRepo.list.mockResolvedValue([])

    repository.listMachines.mockResolvedValue([
      {
        ...baseMachine,
        id: 'mch_alice',
        label: 'alice-laptop',
        ownerUserId: 'usr_alice',
        visibility: 'private',
      },
      {
        ...baseMachine,
        id: 'mch_bob',
        label: 'bob-laptop',
        operatingSystem: 'linux',
        cpuCount: 8,
        memoryBytes: 34359738368n,
        harnessInventoryAt: 100n,
        harnessInstallations: [
          {
            id: 'install_bob',
            harnessKey: 'codex-cli',
            binary: 'codex',
            binaryPath: '/home/bob/private-bin/codex',
            version: '2.0',
            mcpState: 'configured',
            hooksState: null,
            checkResult: 'version-detected',
            source: 'daemon',
            lastSeenAt: 100n,
          },
        ],
        ownerUserId: 'usr_bob',
        visibility: 'private',
      },
      {
        ...baseMachine,
        id: 'mch_shared',
        label: 'shared-runner',
        ownerUserId: null,
        visibility: 'organization',
      },
    ])
    accountsRepo.listAccounts.mockResolvedValue([
      {
        ...baseAccount,
        id: 'acct_alice',
        accountRef: 'ref_alice',
        label: 'alice-claude',
        ownerUserId: 'usr_alice',
        visibility: 'private',
      },
      {
        ...baseAccount,
        id: 'acct_bob',
        accountRef: 'ref_bob',
        label: 'bob-claude',
        ownerUserId: 'usr_bob',
        visibility: 'private',
      },
      {
        ...baseAccount,
        id: 'acct_shared',
        accountRef: 'ref_shared',
        label: 'team-claude',
        ownerUserId: null,
        visibility: 'organization',
      },
    ])
    repository.listLimitSnapshots.mockResolvedValue([
      {
        ...baseLimit,
        accountRef: 'ref_alice',
        usedPercent: 15,
        observedOnMachineId: 'mch_alice',
      },
      {
        ...baseLimit,
        accountRef: 'ref_bob',
        usedPercent: 85,
        observedOnMachineId: 'mch_bob',
      },
      {
        ...baseLimit,
        accountRef: 'ref_shared',
        usedPercent: 40,
        observedOnMachineId: 'mch_shared',
      },
    ])
  })

  afterEach(() => {
    setServiceAuthenticatorForTests(null)
  })

  it('fleetStatus returns only each viewer visible machines and accounts in fleet mode', async () => {
    const aliceFleet = await fleetStatus('org_1', undefined, now, {
      userId: 'usr_alice',
      organizationId: 'org_1',
    })
    expect(aliceFleet.error).toBeNull()
    expect(aliceFleet.data?.machines.map((m) => m.id).sort()).toEqual([
      'mch_alice',
      'mch_shared',
    ])
    expect(aliceFleet.data?.accounts.map((a) => a.accountRef).sort()).toEqual([
      'ref_alice',
      'ref_shared',
    ])

    const bobFleet = await fleetStatus('org_1', undefined, now, {
      userId: 'usr_bob',
      organizationId: 'org_1',
    })
    expect(bobFleet.error).toBeNull()
    expect(bobFleet.data?.machines.map((m) => m.id).sort()).toEqual([
      'mch_bob',
      'mch_shared',
    ])
    expect(bobFleet.data?.accounts.map((a) => a.accountRef).sort()).toEqual([
      'ref_bob',
      'ref_shared',
    ])

    const serviceFleet = await fleetStatus('org_1', undefined, now, {
      userId: null,
    })
    expect(serviceFleet.error).toBeNull()
    expect(serviceFleet.data?.machines.map((m) => m.id).sort()).toEqual([
      'mch_alice',
      'mch_bob',
      'mch_shared',
    ])
    expect(serviceFleet.data?.accounts.map((a) => a.accountRef).sort()).toEqual(
      ['ref_alice', 'ref_bob', 'ref_shared']
    )
  })

  it('projects typed system facts and installation metadata only for a visible machine', async () => {
    const alice = await fleetStatus('org_1', undefined, now, {
      userId: 'usr_alice',
      organizationId: 'org_1',
    })
    expect(JSON.stringify(alice)).not.toContain('/home/bob/private-bin')
    const bob = await fleetStatus('org_1', undefined, now, {
      userId: 'usr_bob',
      organizationId: 'org_1',
    })
    expect(
      bob.data?.machines.find((machine) => machine.id === 'mch_bob')
    ).toMatchObject({
      system: { os: 'linux', cpuCount: 8, totalMemoryBytes: 34359738368 },
      harnessInstallations: [
        {
          id: 'install_bob',
          path: '/home/bob/private-bin/codex',
          checkResult: 'version-detected',
          mcpState: 'configured',
          hooksState: 'unknown',
          lastSeenAt: 100,
        },
      ],
    })
  })

  it('GET /delivery/fleet filters machines and accounts by attested actor user', async () => {
    const res = await request(app())
      .get('/v1/organizations/org_1/delivery/fleet')
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_alice')
    expect(res.status).toBe(200)
    expect(
      res.body.data.machines.map((m: { id: string }) => m.id).sort()
    ).toEqual(['mch_alice', 'mch_shared'])
    expect(
      res.body.data.accounts
        .map((a: { accountRef: string }) => a.accountRef)
        .sort()
    ).toEqual(['ref_alice', 'ref_shared'])
  })

  it('reconciles ended sessions and claims before reading the Fleet board', async () => {
    executionRequests.executionBoard.mockResolvedValueOnce({
      machines: [],
      claims: [],
    })
    const res = await request(app())
      .get('/v1/organizations/org_1/delivery/execution-requests')
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_alice')
    expect(res.status).toBe(200)
    expect(reconcileTenantIfDue).toHaveBeenCalledWith('tenant_1')
    expect(executionRequests.executionBoard).toHaveBeenCalledOnce()
    expect(reconcileTenantIfDue.mock.invocationCallOrder[0]).toBeLessThan(
      executionRequests.executionBoard.mock.invocationCallOrder[0]
    )
  })

  it('GET /delivery/execution-requests/queue passes the viewer to listExecutionRequests', async () => {
    executionRequests.listExecutionRequests.mockResolvedValueOnce([
      {
        id: 'rdi_alice',
        key: 'agex_alice',
        state: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reasonDetail: null,
        machineId: 'mch_shared',
        orchestratorId: 'agex_orch_alice',
        runId: 'run_alice',
        issueId: 'iss_alice',
        issueIdentifier: 'PROJ-296',
        memoryMb: 1500,
        accountRef: 'ref_alice',
        ageSeconds: 10,
        expiresAt: null,
        leaseId: null,
        attemptNumber: 0,
      },
    ])

    const res = await request(app())
      .get('/v1/organizations/org_1/delivery/execution-requests/queue')
      .set('x-876-service-token', 'platform')
      .set('x-actor-user-id', 'usr_alice')
    expect(res.status).toBe(200)
    expect(executionRequests.listExecutionRequests).toHaveBeenCalledWith(
      'tenant_1',
      { userId: 'usr_alice', organizationId: 'org_1' },
      expect.any(Number)
    )
    expect(res.body.data.requests).toHaveLength(1)
    expect(res.body.data.requests[0].key).toBe('agex_alice')
  })
})

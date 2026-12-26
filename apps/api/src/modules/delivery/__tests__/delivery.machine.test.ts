import { createHash } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'

const { repository, accountsRepo, shared, delivery, routeHealth, locksRepo } =
  vi.hoisted(() => ({
    repository: {
      enrollMachine: vi.fn(),
      listMachines: vi.fn(),
      listLimitSnapshots: vi.fn(),
      findMachineCredential: vi.fn(),
      recordMachineHeartbeat: vi.fn(),
      recordCheckouts: vi.fn(),
      readHeartbeatAnswer: vi.fn(),
      listActiveBindings: vi.fn(),
      listExecutionsByIds: vi.fn(),
      markBindingsLost: vi.fn(),
      setMachineDraining: vi.fn(),
      revokeMachine: vi.fn(),
      retireMachine: vi.fn(),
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
const sessions = vi.hoisted(() => ({
  listOpenOnMachine: vi.fn(),
  listNativeOnMachine: vi.fn(),
}))
vi.mock('../../agent-sessions/agent-session.machine-reads.js', () => sessions)
vi.mock('../delivery.machine-repository.js', () => repository)
vi.mock('../delivery.accounts-repository.js', () => accountsRepo)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../delivery.repository.js', () => delivery)
vi.mock('../delivery.route-health-service.js', () => ({
  ...routeHealth,
  serializeRouteHealth: (row: unknown) => row,
}))
vi.mock('../delivery.locks-repository.js', () => locksRepo)
vi.mock('../delivery.fleet-repository.js', async () => {
  const { fleetReadFrom } = await import('../__fixtures__/fleet-read.js')
  return fleetReadFrom({
    machines: repository.listMachines,
    bindings: repository.listActiveBindings,
    limits: repository.listLimitSnapshots,
    locks: locksRepo.list,
    accounts: accountsRepo.listAccounts,
    routes: async () => (await routeHealth.listRouteHealth()).data,
  })
})
const leases = vi.hoisted(() => ({
  acquireCollectionLeases: vi.fn(),
  readAccountTrends: vi.fn(async () => new Map()),
}))
vi.mock('../delivery.usage-history.js', () => leases)
const accountPlans = vi.hoisted(() => ({
  loadAccountPlansByIds: vi.fn(async () => new Map()),
}))
vi.mock('../delivery.account-plan.js', () => accountPlans)
const executionRequests = vi.hoisted(() => ({
  claimExecutionRequest: vi.fn(),
  postExecutionRequest: vi.fn(),
  acknowledgeExecutionRequest: vi.fn(),
  releaseExecutionRequest: vi.fn(),
  finishExecutionRequest: vi.fn(),
  cancelExecutionRequest: vi.fn(),
  moveExecutionRequest: vi.fn(),
  executionBoard: vi.fn(),
}))
vi.mock('../../execution-requests/index.js', () => executionRequests)
vi.mock('../../module-state/module-state.repository.js', () => ({
  list: async () => [],
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant', organizationId: 'org_1' })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'
import {
  endStuckAgents,
  enrollMachine,
  fleetStatus,
  machineHeartbeat,
} from '../delivery.machine-service.js'

const facts = {
  os: 'linux',
  arch: 'x64',
  kernel: '6.8',
  cpuModel: 'CPU',
  cpuCount: 4,
  totalMemoryBytes: 8000,
  diskTotalBytes: 10000,
  diskFreeBytes: 5000,
  osFingerprint: 'a'.repeat(64),
}
const enrollment = {
  machineId: 'machine',
  label: 'worker-1',
  facts,
  role: 'interactive' as const,
}
const row = {
  id: 'machine',
  tenantId: 'tenant',
  label: 'worker-1',
  role: 'interactive',
  facts,
  osFingerprint: facts.osFingerprint,
  snapshot: null,
  sampledAt: 1000n,
  lastHeartbeatAt: 1000n,
  inventories: null,
  observedProcesses: null,
  draining: false,
  createdAt: 1n,
  updatedAt: 1n,
}
const base = '/v1/organizations/org_1/delivery'
function app() {
  const result = express()
  result.use(express.json())
  result.use('/v1/organizations/:organizationId', createDeliveryRouter())
  result.use(notFoundHandler)
  result.use(errorHandler)
  return result
}
const heartbeatAnswer = {
  claimsVersion: '0:0:0:0',
  repositories: [],
  acceptedT3Bindings: [],
  commands: [],
}

beforeEach(() => {
  vi.resetAllMocks()
  shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant' },
    error: null,
  })
  shared.ensureTenantAccountRefSalt.mockResolvedValue('salt_tenant_1')
  repository.enrollMachine.mockResolvedValue('enrolled')
  repository.listMachines.mockResolvedValue([row])
  repository.listLimitSnapshots.mockResolvedValue([])
  accountsRepo.listAccounts.mockResolvedValue([])
  repository.findMachineCredential.mockResolvedValue({
    osFingerprint: row.osFingerprint,
  })
  repository.recordMachineHeartbeat.mockResolvedValue(row)
  repository.listActiveBindings.mockResolvedValue([])
  repository.readHeartbeatAnswer.mockResolvedValue(heartbeatAnswer)
  repository.listExecutionsByIds.mockResolvedValue([])
  routeHealth.listRouteHealth.mockResolvedValue({ data: [], error: null })
  locksRepo.list.mockResolvedValue([])
  leases.readAccountTrends.mockResolvedValue(new Map())
  accountPlans.loadAccountPlansByIds.mockResolvedValue(new Map())
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
})
afterEach(() => setServiceAuthenticatorForTests(null))

describe('delivery.machine enrollment and fleet routes', () => {
  it('lists open sessions for the calling machine and rejects callers the heartbeat rejects', async () => {
    sessions.listOpenOnMachine.mockResolvedValue([
      {
        id: 'exe_1',
        parentExecutionId: null,
        briefId: null,
        nativeRef: null,
        startedAt: 1000n,
        finishedAt: null,
        run: { projectId: 'prj_1' },
        usage: null,
        runtimeBinding: {
          provider: 'local',
          authority: 'observed',
          runtimeStatus: 'running',
          pid: 42,
          pidStartTime: '77',
          heartbeatAt: null,
          runtimeUpdatedAt: 2000n,
          metadata: null,
        },
      },
    ])
    const result = await request(app())
      .get(`${base}/machines/machine/open-sessions`)
      .set('x-876-machine-token', 'synthetic-credential')
    expect(result.status).toBe(200)
    expect(sessions.listOpenOnMachine).toHaveBeenCalledWith('tenant', 'machine')
    expect(result.body.data).toEqual([
      expect.objectContaining({
        id: 'exe_1',
        provider: 'local',
        pid: 42,
        pidStartTime: '77',
        updatedAt: new Date(2_000_000).toISOString(),
      }),
    ])
    sessions.listOpenOnMachine.mockClear()
    sessions.listNativeOnMachine.mockResolvedValue([])
    await request(app())
      .get(`${base}/machines/machine/open-sessions?ended=true&since=5&after=a`)
      .set('x-876-machine-token', 'synthetic-credential')
    expect(sessions.listNativeOnMachine).toHaveBeenCalledWith(
      'tenant',
      'machine',
      { ended: 'true', since: 5, after: 'a', limit: 200 }
    )
    expect(
      (await request(app()).get(`${base}/machines/machine/open-sessions`))
        .status
    ).toBe(403)
    repository.findMachineCredential.mockResolvedValue(null)
    expect(
      (
        await request(app())
          .get(`${base}/machines/other/open-sessions`)
          .set('x-876-machine-token', 'synthetic-credential')
      ).status
    ).toBe(403)
    expect(sessions.listOpenOnMachine).not.toHaveBeenCalled()
  })
  it('retires machines through the authenticated operator route', async () => {
    repository.retireMachine.mockResolvedValue('retired')
    const result = await request(app())
      .post(`${base}/machines/worker-1/retire`)
      .set('x-876-service-token', 'platform')
      .send({})
    expect(result.status).toBe(200)
    expect(result.body.data).toEqual({ retired: true })
    expect(repository.retireMachine).toHaveBeenCalledWith(
      'tenant',
      'worker-1',
      expect.any(BigInt)
    )
  })
  it('revokes one machine credential and denies subsequent ingestion', async () => {
    repository.revokeMachine.mockResolvedValue({ count: 1 })
    const result = await request(app())
      .post(`${base}/machines/machine/revoke`)
      .set('x-876-service-token', 'platform')
      .send({})
    expect(result.status).toBe(200)
    expect(result.body.data).toEqual({ revoked: true })
    expect(repository.revokeMachine).toHaveBeenCalledWith(
      'tenant',
      'machine',
      expect.any(BigInt)
    )
    repository.findMachineCredential.mockResolvedValue(null)
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/heartbeat`)
          .set('x-876-machine-token', 'synthetic-revoked-credential')
          .send({})
      ).status
    ).toBe(403)
  })
  it('hashes a per-machine credential; returns the secret and tenant salt only at enrollment', async () => {
    const result = await enrollMachine('org_1', enrollment, null)
    expect(result.error).toBeNull()
    const secret = result.data!.credential
    expect(result.data!.accountRefSalt).toBe('salt_tenant_1')
    expect(shared.ensureTenantAccountRefSalt).toHaveBeenCalledWith('tenant')
    expect(repository.enrollMachine).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        tokenHash: createHash('sha256').update(secret).digest('hex'),
        presentedHash: null,
      })
    )
    expect(
      JSON.stringify(repository.enrollMachine.mock.calls, (_key, value) =>
        typeof value === 'bigint' ? String(value) : value
      )
    ).not.toContain(secret)
  })
  it('records the enrolling person as the machine owner', async () => {
    await enrollMachine('org_1', enrollment, null, 'usr_alice')
    expect(repository.enrollMachine).toHaveBeenCalledWith(
      expect.objectContaining({ ownerUserId: 'usr_alice' })
    )
    await enrollMachine('org_1', enrollment, null)
    expect(repository.enrollMachine).toHaveBeenLastCalledWith(
      expect.objectContaining({ ownerUserId: null })
    )
  })
  it('grants collection leases only to a machine with a valid credential', async () => {
    leases.acquireCollectionLeases.mockResolvedValue({
      granted: ['a'],
      held: [],
    })
    const ok = await request(app())
      .post(`${base}/machines/machine/collection-lease`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ accountRefs: ['a', 'b'] })
    expect(ok.status).toBe(200)
    expect(ok.body.data).toEqual({ granted: ['a'], held: [] })
    expect(leases.acquireCollectionLeases).toHaveBeenCalledWith(
      'tenant',
      'machine',
      ['a', 'b'],
      expect.any(BigInt)
    )
    repository.findMachineCredential.mockResolvedValue(null)
    const denied = await request(app())
      .post(`${base}/machines/machine/collection-lease`)
      .set('x-876-machine-token', 'synthetic-revoked-credential')
      .send({ accountRefs: ['a'] })
    expect(denied.status).toBe(403)
  })
  it('serves execution request claims only to a machine with a valid credential', async () => {
    executionRequests.claimExecutionRequest.mockResolvedValue({
      claimed: null,
      waiting: [],
      ended: [],
    })
    const claim = {
      capacity: { maxWorkers: 2, availableMb: 4000, pressure: 0 },
      live: [{ key: 'exe_1', pid: 7 }],
    }
    const ok = await request(app())
      .post(`${base}/machines/machine/execution-requests/claim`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send(claim)
    expect(ok.status).toBe(200)
    expect(executionRequests.claimExecutionRequest).toHaveBeenCalledWith(
      'tenant',
      'machine',
      expect.objectContaining({ holds: [], live: claim.live }),
      expect.any(Number)
    )
    const malformed = await request(app())
      .post(`${base}/machines/machine/execution-requests/claim`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ capacity: { maxWorkers: 0, availableMb: 1, pressure: 0 } })
    expect(malformed.status).toBeGreaterThanOrEqual(400)
    repository.findMachineCredential.mockResolvedValue(null)
    const denied = await request(app())
      .post(`${base}/machines/machine/execution-requests/claim`)
      .set('x-876-machine-token', 'synthetic-revoked-credential')
      .send(claim)
    expect(denied.status).toBe(403)
    const deniedFinish = await request(app())
      .post(`${base}/machines/machine/execution-requests/exe_1/finish`)
      .set('x-876-machine-token', 'synthetic-revoked-credential')
      .send({ exitClass: 'oom' })
    expect(deniedFinish.status).toBe(403)
    expect(executionRequests.finishExecutionRequest).not.toHaveBeenCalled()
  })
  it('reuses the presented credential and refuses copied or revoked identities clearly', async () => {
    expect(
      (await enrollMachine('org_1', enrollment, 'synthetic-credential')).data
        ?.credential
    ).toBe('synthetic-credential')
    repository.enrollMachine.mockResolvedValueOnce('fingerprint-conflict')
    const copied = await enrollMachine(
      'org_1',
      enrollment,
      'synthetic-credential'
    )
    expect(copied.error?.message).toContain('different OS fingerprint')
    repository.enrollMachine.mockResolvedValueOnce('credential-invalid')
    expect(
      (await enrollMachine('org_1', enrollment, null)).error?.message
    ).toContain('revoked')
  })
  it('denies enrollment and drain without operator authentication', async () => {
    expect(
      (await request(app()).post(`${base}/machines/enroll`).send(enrollment))
        .status
    ).toBe(401)
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/drain`)
          .send({ draining: true })
      ).status
    ).toBe(401)
    expect(repository.enrollMachine).not.toHaveBeenCalled()
    expect(repository.setMachineDraining).not.toHaveBeenCalled()
  })
  it('allows authenticated enrollment with the assembled router', async () => {
    const result = await request(app())
      .post(`${base}/machines/enroll`)
      .set('x-876-service-token', 'platform')
      .send(enrollment)
    expect(result.status).toBe(200)
    expect(result.body.data.machineId).toBe('machine')
  })
  it('binds ingestion to the organization, machine and nonrevoked token', async () => {
    const result = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({})
    expect(result.status).toBe(200)
    expect(repository.listMachines).not.toHaveBeenCalled()
    expect(repository.findMachineCredential).toHaveBeenCalledWith(
      'tenant',
      'machine',
      createHash('sha256').update('synthetic-credential').digest('hex')
    )
    repository.findMachineCredential.mockResolvedValueOnce(null)
    expect(
      (
        await machineHeartbeat(
          'org_1',
          'other-machine',
          'synthetic-credential',
          {}
        )
      ).error?.code
    ).toBe('projects/forbidden')
    expect(
      (await request(app()).post(`${base}/machines/machine/heartbeat`).send({}))
        .status
    ).toBe(403)
  })
  it('rejects credential contents in inventories before persistence', async () => {
    const result = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({
        inventories: {
          refreshedAt: 1000,
          tools: [],
          checkouts: [],
          credentials: [
            {
              path: '/synthetic/auth.json',
              exists: true,
              mtime: 1000,
              contents: 'never-persist',
            },
          ],
        },
      })
    expect(result.status).toBe(400)
    expect(repository.recordMachineHeartbeat).not.toHaveBeenCalled()
  })
  it('persists account model lists in authenticated machine inventories', async () => {
    const inventories = {
      refreshedAt: 1000,
      tools: [],
      checkouts: [],
      credentials: [],
      accountModels: [
        { accountRef: 'acct-ref', harnessKey: 'codex', models: ['gpt-6-luna'] },
      ],
    }
    await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ inventories })
      .expect(200)
    expect(repository.recordMachineHeartbeat).toHaveBeenCalledWith(
      'tenant',
      'machine',
      { inventories },
      expect.any(BigInt)
    )
  })
  it('serializes learnedLimits from heavy snapshot and attaches non-expired OperationLocks matched by machineId', async () => {
    const gb = 1024 ** 3
    const baseSnapshot = {
      sampledAt: 1090,
      cpuUtilization: 0.3,
      freeMemoryBytes: 4 * gb,
      availableMemoryBytes: 6 * gb,
      totalMemoryBytes: 16 * gb,
      loadAverage: [1, 1, 1] as [number, number, number],
      swapTotalBytes: 0,
      swapFreeBytes: 0,
      cpuPressure: 0.5,
      memoryPressure: 1.0,
      diskTotalBytes: 100 * gb,
      diskFreeBytes: 60 * gb,
      processIds: [],
      queuedCount: 0,
      heavy: {
        entries: [],
        waiters: [],
        learnedLimits: ['vitest:cli needs 6.2 GB; this machine has 5.0 GB'],
        memAvailableMb: 6144,
        availableMemoryBytes: 6 * gb,
        memoryPressure: 1.0,
      },
    }
    const baseRow = {
      tenantId: 'ten_1',
      role: 'agents',
      osFingerprint: 'fp_1',
      facts: null,
      inventories: null,
      observedProcesses: [],
      draining: false,
      createdAt: 900n,
      updatedAt: 1090n,
      sampledAt: 1090n,
      lastHeartbeatAt: 1090n,
    }
    repository.listMachines.mockResolvedValueOnce([
      { ...baseRow, id: 'mach_1', label: 'hz-1', snapshot: baseSnapshot },
      { ...baseRow, id: 'mach_2', label: 'hz-2', snapshot: null },
    ])
    locksRepo.list.mockResolvedValueOnce([
      {
        scope: 'deploy:prod',
        holderExecutionId: 'agex_1',
        machineId: 'mach_1',
        fencingToken: 7n,
        expiresAt: 1200n,
      },
      {
        scope: 'stale:lock',
        holderExecutionId: 'agex_stale',
        machineId: 'mach_1',
        fencingToken: 8n,
        expiresAt: 1100n,
      },
      {
        scope: 'build:web',
        holderExecutionId: 'agex_2',
        machineId: 'mach_2',
        fencingToken: 9n,
        expiresAt: 1250n,
      },
    ])

    const res = await fleetStatus('org_1', undefined, 1100)
    expect(res.error).toBeNull()
    expect(res.data?.machines).toHaveLength(2)
    expect(res.data?.machines[0]?.learnedLimits).toEqual([
      'vitest:cli needs 6.2 GB; this machine has 5.0 GB',
    ])
    expect(res.data?.machines[0]?.locks).toEqual([
      {
        object: 'operation-lock',
        scope: 'deploy:prod',
        holderExecutionId: 'agex_1',
        machineId: 'mach_1',
        fencingToken: '7',
        expiresAt: 1200,
      },
    ])
    expect(res.data?.machines[1]?.learnedLimits).toEqual([])
    expect(res.data?.machines[1]?.locks).toEqual([
      {
        object: 'operation-lock',
        scope: 'build:web',
        holderExecutionId: 'agex_2',
        machineId: 'mach_2',
        fencingToken: '9',
        expiresAt: 1250,
      },
    ])
  })

  it('marks stale machines offline, keeps quiet machines online and returns inventories only on request', async () => {
    const fresh = await fleetStatus('org_1', undefined, 1180)
    expect(fresh.data?.machines[0]?.online).toBe(true)
    expect(fresh.data?.machines[0]?.facts).toEqual(facts)
    expect(fresh.data?.machines[0]).not.toHaveProperty('inventories')
    const stale = await fleetStatus('org_1', 'worker-1', 1181)
    expect(stale.data?.machines[0]?.online).toBe(false)
    expect(stale.data?.machines[0]?.facts).toEqual(facts)
  })
  it('drains only the selected tenant machine and does not return credential hashes', async () => {
    repository.setMachineDraining.mockResolvedValue({ ...row, draining: true })
    const result = await request(app())
      .post(`${base}/machines/worker-1/drain`)
      .set('x-876-service-token', 'platform')
      .send({ draining: true })
    expect(result.status).toBe(200)
    expect(result.body.data.draining).toBe(true)
    expect(repository.setMachineDraining).toHaveBeenCalledWith(
      'tenant',
      'machine',
      true,
      expect.any(BigInt)
    )
    expect(JSON.stringify(result.body)).not.toContain('tokenHash')
  })

  const observed = (change: Record<string, unknown>) => ({
    pid: 500,
    startTime: '9000',
    harness: 'claude',
    parents: [{ pid: 1, name: 'systemd' }],
    cwd: '/work',
    cpuPercent: 3,
    rssBytes: 1000,
    account: '~/.claude',
    executionId: null,
    protected: false,
    protectedReason: null,
    ...change,
  })

  it('stores the observed process set a heartbeat sends and rejects environment values', async () => {
    const processes = [observed({})]
    const accepted = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ processes })
    expect(accepted.status).toBe(200)
    expect(repository.recordMachineHeartbeat).toHaveBeenCalledWith(
      'tenant',
      'machine',
      expect.objectContaining({ processes }),
      expect.any(BigInt)
    )
    repository.recordMachineHeartbeat.mockClear()
    const rejected = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ processes: [observed({ env: { ANTHROPIC_API_KEY: 'x' } })] })
    expect(rejected.status).toBe(400)
    expect(repository.recordMachineHeartbeat).not.toHaveBeenCalled()
  })

  it('lists managed, reported and observed agents under their machine', async () => {
    repository.listMachines.mockResolvedValue([
      {
        ...row,
        observedProcesses: [
          // The managed worker's own process is not listed twice.
          observed({ pid: 100, executionId: 'exe_managed' }),
          observed({ pid: 501, executionId: 'exe_open', protected: true }),
          observed({ pid: 502, executionId: 'exe_gone' }),
          observed({ pid: 503, harness: 'opencode', account: null }),
        ],
      },
    ])
    const binding = (change: Record<string, unknown>) => ({
      executionId: 'exe_managed',
      machineId: 'machine',
      authority: 'projects',
      harness: 'claude',
      model: 'claude-sonnet-5-5',
      account: '~/.claude-account2',
      pid: 100,
      runtimeStatus: 'running',
      heartbeatAt: 1090n,
      execution: { runId: 'run_1', startedAt: 900n, createdAt: 800n },
      ...change,
    })
    repository.listActiveBindings.mockResolvedValue([
      binding({}),
      binding({
        executionId: 'exe_reported',
        authority: 'observed',
        pid: 101,
        execution: { runId: 'run_2', startedAt: null, createdAt: 700n },
      }),
      binding({ machineId: 'other', executionId: 'exe_elsewhere' }),
    ])
    repository.listExecutionsByIds.mockResolvedValue([
      { id: 'exe_open', runId: 'run_3', finishedAt: null },
      { id: 'exe_gone', runId: 'run_4', finishedAt: 5n },
    ])
    const fleet = await fleetStatus('org_1', undefined, 1100)
    expect(repository.listExecutionsByIds).toHaveBeenCalledWith('tenant', [
      'exe_managed',
      'exe_open',
      'exe_gone',
    ])
    const agents = fleet.data!.machines[0]!.agents
    expect(
      agents.map((agent) => [agent.provenance, agent.pid, agent.state])
    ).toEqual([
      ['managed', 100, 'running'],
      ['reported', 101, 'running'],
      ['observed', 501, 'running'],
      ['observed', 502, 'ended'],
      ['observed', 503, 'unlinked'],
    ])
    expect(agents[0]).toMatchObject({
      harness: 'claude',
      accountRef: '~/.claude-account2',
      accountLabel: null,
      model: 'claude-sonnet-5-5',
      runId: 'run_1',
      linked: true,
      startedAt: 900,
    })
    expect(agents[1]).toMatchObject({ runId: 'run_2', startedAt: 700 })
    expect(agents[2]).toMatchObject({
      runId: 'run_3',
      linked: true,
      protected: true,
    })
    expect(agents[4]).toMatchObject({
      runId: null,
      linked: false,
      executionId: null,
    })
  })

  it('splits silent bindings into stuck agents, one row per run', async () => {
    const now = 5000
    repository.listMachines.mockResolvedValue([
      {
        ...row,
        sampledAt: 4990n,
        lastHeartbeatAt: 4990n,
        observedProcesses: [observed({ pid: 300, executionId: 'exe_quiet' })],
      },
    ])
    const binding = (change: Record<string, unknown>) => ({
      executionId: 'exe_live',
      machineId: 'machine',
      authority: 'projects',
      harness: 'claude',
      model: 'claude-sonnet-5-5',
      account: null,
      pid: null,
      runtimeStatus: 'running',
      heartbeatAt: 4900n,
      runtimeUpdatedAt: 4000n,
      execution: {
        runId: 'run_live',
        startedAt: 4000n,
        createdAt: 4000n,
        finishedAt: null,
      },
      ...change,
    })
    repository.listActiveBindings.mockResolvedValue([
      binding({}),
      // Silent, but its process is still on the machine: live.
      binding({
        executionId: 'exe_quiet',
        heartbeatAt: 100n,
        execution: { runId: 'run_quiet', startedAt: 90n, createdAt: 90n },
      }),
      // Silent for over 15 minutes with no process: stuck, folded by run.
      binding({
        executionId: 'exe_old_1',
        heartbeatAt: 200n,
        execution: { runId: 'run_old', startedAt: 100n, createdAt: 100n },
      }),
      binding({
        executionId: 'exe_old_2',
        heartbeatAt: null,
        runtimeUpdatedAt: 300n,
        execution: { runId: 'run_old', startedAt: 250n, createdAt: 250n },
      }),
      // The run finished but the binding was never closed: stuck.
      binding({
        executionId: 'exe_done',
        execution: {
          runId: 'run_done',
          startedAt: 4500n,
          createdAt: 4500n,
          finishedAt: 4600n,
        },
      }),
    ])
    const fleet = await fleetStatus('org_1', undefined, now)
    const machine = fleet.data!.machines[0]!
    expect(machine.agents.map((agent) => agent.executionId)).toEqual([
      'exe_live',
      'exe_quiet',
    ])
    expect(machine.agents[0]).toMatchObject({ lastSeenAt: 4900 })
    expect(
      machine.stuckAgents?.map((agent) => [
        agent.runId,
        agent.attempts ?? 1,
        agent.executionIds ?? [agent.executionId],
      ])
    ).toEqual([
      ['run_done', 1, ['exe_done']],
      ['run_old', 2, ['exe_old_2', 'exe_old_1']],
    ])
  })

  it('marks only stuck bindings ended, re-checking silence in the write', async () => {
    const now = 5000
    repository.listMachines.mockResolvedValue([
      { ...row, sampledAt: 4990n, lastHeartbeatAt: 4990n },
    ])
    repository.listActiveBindings.mockResolvedValue([
      {
        executionId: 'exe_old',
        machineId: 'machine',
        authority: 'projects',
        harness: 'claude',
        model: null,
        account: null,
        pid: 77,
        runtimeStatus: 'running',
        heartbeatAt: 100n,
        execution: { runId: 'run_old', startedAt: 90n, createdAt: 90n },
      },
      {
        executionId: 'exe_live',
        machineId: 'machine',
        authority: 'projects',
        harness: 'claude',
        model: null,
        account: null,
        pid: 78,
        runtimeStatus: 'running',
        heartbeatAt: 4950n,
        execution: { runId: 'run_live', startedAt: 4000n, createdAt: 4000n },
      },
    ])
    repository.markBindingsLost.mockResolvedValue(1)
    const result = await endStuckAgents('org_1', 'machine', undefined, now)
    expect(result).toEqual({ data: { ended: 1 }, error: null })
    expect(repository.markBindingsLost).toHaveBeenCalledWith(
      'tenant',
      ['exe_old'],
      4100n,
      5000n,
      expect.stringContaining('no heartbeat for 15 minutes')
    )
  })

  it('does not write when a machine has no stuck agents', async () => {
    repository.listMachines.mockResolvedValue([
      { ...row, sampledAt: 4990n, lastHeartbeatAt: 4990n },
    ])
    const result = await endStuckAgents('org_1', 'machine', undefined, 5000)
    expect(result).toEqual({ data: { ended: 0 }, error: null })
    expect(repository.markBindingsLost).not.toHaveBeenCalled()
  })

  it('accepts heavy snapshot state on heartbeat, rejects malformed heavy fields, and returns heavy in GET /delivery/fleet', async () => {
    const heavySnapshot = {
      sampledAt: 1100,
      cpuUtilization: 0.4,
      freeMemoryBytes: 1_500_000_000,
      availableMemoryBytes: 2_500_000_000,
      totalMemoryBytes: 8_000_000_000,
      loadAverage: [1.1, 0.8, 0.5],
      swapTotalBytes: 0,
      swapFreeBytes: 0,
      cpuPressure: 2,
      memoryPressure: 6.5,
      diskTotalBytes: 100_000_000_000,
      diskFreeBytes: 60_000_000_000,
      processIds: ['exe_1'],
      queuedCount: 1,
      heavy: {
        entries: [
          {
            key: 'tsc:apps-api',
            class: 'check',
            provenance: 'guarded',
            who: 'orchestrator in 876-projects (exe_1 / run_1)',
            startedAt: 920,
            rssMb: 2969.6,
            peakMb: 3174.4,
            pidStart: '41822:987654',
          },
        ],
        waiters: [
          {
            key: 'vitest:cli',
            class: 'test',
            position: 1,
            who: 'worker (exe_2 / run_1)',
            waitedMs: 12000,
            behindKey: 'tsc:apps-api',
          },
        ],
        memAvailableMb: 2384,
        availableMemoryBytes: 2_500_000_000,
        memoryPressure: 6.5,
      },
    }
    const heartbeatResponse = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ sampledAt: 1100, snapshot: heavySnapshot })
    expect(heartbeatResponse.status).toBe(200)
    expect(repository.recordMachineHeartbeat).toHaveBeenCalledWith(
      'tenant',
      'machine',
      expect.objectContaining({ snapshot: heavySnapshot }),
      expect.any(BigInt)
    )

    repository.recordMachineHeartbeat.mockClear()
    const invalidHeartbeat = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({
        sampledAt: 1100,
        snapshot: {
          ...heavySnapshot,
          heavy: { ...heavySnapshot.heavy, extraField: 'nope' },
        },
      })
    expect(invalidHeartbeat.status).toBe(400)
    expect(repository.recordMachineHeartbeat).not.toHaveBeenCalled()

    const snapshotWithoutHeavy = {
      ...heavySnapshot,
      heavy: undefined,
    }
    delete snapshotWithoutHeavy.heavy
    repository.listMachines.mockResolvedValue([
      { ...row, snapshot: heavySnapshot },
      {
        ...row,
        id: 'machine_2',
        label: 'worker-2',
        osFingerprint: 'fp-machine-2',
        snapshot: snapshotWithoutHeavy,
      },
    ])
    const fleetResponse = await request(app())
      .get(`${base}/fleet`)
      .set('x-876-service-token', 'platform')
    expect(fleetResponse.status).toBe(200)
    expect(fleetResponse.body.data.machines[0].snapshot.heavy).toEqual(
      heavySnapshot.heavy
    )
    expect(fleetResponse.body.data.machines[1].snapshot).toEqual(
      snapshotWithoutHeavy
    )
  })

  it('serializes T3 machine metadata, T3 thread bindings, and acceptedT3Executions on heartbeat', async () => {
    const linked = [
      {
        id: 'env_peer',
        label: 'Workstation',
        url: 'https://t3.example.test',
        status: 'online',
      },
    ]
    repository.listMachines.mockResolvedValue([
      {
        ...row,
        t3EnvironmentId: 'env_local',
        t3Version: '0.12.0',
        t3LinkedEnvironments: linked,
        observedProcesses: [
          observed({
            pid: 701,
            t3Thread: true,
            threadRef: 'thr_obs',
            runRef: 'turn_obs',
          }),
        ],
      },
    ])
    repository.listActiveBindings.mockResolvedValue([
      {
        executionId: 'exe_t3',
        machineId: 'machine',
        provider: 't3',
        authority: 'external',
        harness: 'codex',
        model: 'gpt-5',
        account: null,
        pid: 702,
        threadRef: 'thr_bind',
        runRef: 'turn_bind',
        runtimeStatus: 'running',
        heartbeatAt: 1090n,
        execution: { runId: 'run_t3', startedAt: 950n, createdAt: 900n },
      },
    ])

    const fleet = await fleetStatus('org_1', undefined, 1100)
    expect(fleet.data?.machines[0]).toMatchObject({
      t3EnvironmentId: 'env_local',
      t3Version: '0.12.0',
      t3LinkedEnvironments: linked,
    })
    expect(fleet.data?.machines[0]?.agents).toEqual([
      expect.objectContaining({
        executionId: 'exe_t3',
        t3Thread: true,
        threadRef: 'thr_bind',
        runRef: 'turn_bind',
      }),
      expect.objectContaining({
        pid: 701,
        t3Thread: true,
        threadRef: 'thr_obs',
        runRef: 'turn_obs',
      }),
    ])

    repository.readHeartbeatAnswer.mockResolvedValue({
      ...heartbeatAnswer,
      acceptedT3Bindings: [
        {
          executionId: 'exe_accept',
          provider: 't3',
          harness: 'codex',
          threadRef: 'thr_accept',
          runRef: 'turn_accept',
          metadata: { environmentUrl: 'https://t3.example.test' },
        },
        {
          executionId: 'exe_stopped',
          provider: 't3',
          harness: 'codex',
          threadRef: 'thr_stopped',
          runRef: null,
          metadata: {
            t3Stopped: true,
            environmentUrl: 'https://t3.example.test',
          },
        },
        {
          executionId: 'exe_local_only',
          provider: 'local',
          harness: 'codex',
          threadRef: 'thr_other',
          runRef: null,
          metadata: {},
        },
      ],
    })

    const hb = await machineHeartbeat(
      'org_1',
      'machine',
      'synthetic-credential',
      {
        t3EnvironmentId: 'env_local',
        t3Version: '0.12.1',
        t3LinkedEnvironments: linked,
      }
    )
    expect(hb.error).toBeNull()
    expect(hb.data).toEqual({
      draining: false,
      claimsVersion: '0:0:0:0',
      repositories: [],
      commands: [],
      acceptedT3Executions: [
        {
          executionId: 'exe_accept',
          organizationId: 'tenant',
          threadRef: 'thr_accept',
          runRef: 'turn_accept',
          environmentUrl: 'https://t3.example.test',
        },
      ],
    })
  })

  it('builds fleet accounts with tightest window, machines, suspended models, staleness, and instance label lookup', async () => {
    const now = 4000
    accountsRepo.listAccounts.mockResolvedValueOnce([
      {
        id: 'acct_1',
        tenantId: 'tenant',
        accountRef: 'ref_claude',
        ownerUserId: null,
        visibility: 'private',
        providerKey: 'anthropic',
        label: 'Claude Personal',
        kind: 'subscription',
        planId: null,
        planLabel: 'Max',
        status: 'active',
        renewsAt: null,
        renew: null,
        notes: null,
        createdAt: 1n,
        updatedAt: 1n,
        instances: [
          {
            id: 'acinst_1',
            tenantId: 'tenant',
            accountId: 'acct_1',
            machineId: 'machine',
            harnessKey: 'claude',
            configLocation: '~/.claude-account2',
            t3InstanceId: null,
            lastSeenAt: 3900n,
            createdAt: 1n,
            updatedAt: 1n,
          },
          {
            id: 'acinst_2',
            tenantId: 'tenant',
            accountId: 'acct_1',
            machineId: 'machine-2',
            harnessKey: 'claude',
            configLocation: '/home/ci/.claude',
            t3InstanceId: null,
            lastSeenAt: 3950n,
            createdAt: 1n,
            updatedAt: 1n,
          },
        ],
      },
      {
        id: 'acct_api',
        tenantId: 'tenant',
        accountRef: 'ref_openrouter',
        ownerUserId: null,
        visibility: 'organization',
        providerKey: 'openrouter',
        label: 'OpenRouter Team Key',
        kind: 'api',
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
    repository.listActiveBindings.mockResolvedValueOnce([
      {
        executionId: 'exe_1',
        machineId: 'machine',
        authority: 'projects',
        harness: 'claude',
        model: 'claude-sonnet-4-6',
        account: '~/.claude-account2',
        pid: 120,
        runtimeStatus: 'running',
        heartbeatAt: 3500n,
        execution: { runId: 'run_1', startedAt: 3500n, createdAt: 3500n },
      },
    ])
    repository.listLimitSnapshots.mockResolvedValueOnce([
      {
        id: 'snap_1',
        tenantId: 'tenant',
        observedOnMachineId: 'machine',
        harnessKey: 'claude',
        accountRef: 'ref_claude',
        bucket: 'claude',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: 'five_hour',
        scopeModel: null,
        unit: 'percent',
        used: 85,
        limit: 100,
        usedPercent: 85,
        state: 'available',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: 4600n,
        observedAt: 2100n, // 1900s ago (> 1800s -> stale)
      },
      {
        id: 'snap_2',
        tenantId: 'tenant',
        observedOnMachineId: 'machine-2',
        harnessKey: 'claude',
        accountRef: 'ref_claude',
        bucket: 'claude',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: 30,
        limit: 100,
        usedPercent: 30,
        state: 'available',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: 90000n,
        observedAt: 2000n,
      },
    ])
    routeHealth.listRouteHealth.mockResolvedValueOnce({
      data: [
        {
          id: 'arth_1',
          scopeKey: 'claude|ref_claude|claude-opus-4-6|claude',
          harnessKey: 'claude',
          accountRef: 'ref_claude',
          model: 'claude-opus-4-6',
          bucket: 'claude',
          status: 'suspended',
          reason: 'quota',
          resetAt: 4900,
          detail: null,
          observedAt: 3800,
          observedByExecutionId: null,
          createdAt: 3800,
          updatedAt: 3800,
        },
      ],
      error: null,
    })

    const fleet = await fleetStatus('org_1', undefined, now)
    expect(fleet.error).toBeNull()
    expect(fleet.data?.machines[0]?.agents[0]).toMatchObject({
      accountRef: 'ref_claude',
      accountLabel: 'Claude Personal',
    })
    expect(fleet.data?.accounts).toEqual([
      expect.objectContaining({
        accountRef: 'ref_claude',
        label: 'Claude Personal',
        providerKey: 'anthropic',
        kind: 'subscription',
        status: 'suspended',
        machines: ['machine', 'machine-2'],
        suspendedModels: ['claude-opus-4-6'],
        stale: true,
        nextAvailableAt: 4900,
        tightestWindow: expect.objectContaining({
          bucket: 'claude',
          windowKind: 'five_hour',
          usedPercent: 85,
          resetsIn: 600,
        }),
      }),
      expect.objectContaining({
        accountRef: 'ref_openrouter',
        label: 'OpenRouter Team Key',
        kind: 'api',
        status: 'active',
        machines: [],
        suspendedModels: [],
        stale: false,
        nextAvailableAt: null,
        tightestWindow: null,
        windows: [],
      }),
    ])
  })

  it('computes nextAvailableAt as max within a bucket and min across independent buckets', async () => {
    const now = 4000
    repository.listLimitSnapshots.mockResolvedValueOnce([
      {
        id: 'snap_a',
        tenantId: 'tenant',
        observedOnMachineId: 'machine',
        harnessKey: 'agy',
        accountRef: 'ref_agy',
        bucket: 'claude',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: 'five_hour',
        scopeModel: null,
        unit: 'percent',
        used: 100,
        limit: 100,
        usedPercent: 100,
        state: 'exhausted',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: 4500n,
        observedAt: 3950n,
      },
      {
        id: 'snap_b',
        tenantId: 'tenant',
        observedOnMachineId: 'machine',
        harnessKey: 'agy',
        accountRef: 'ref_agy',
        bucket: 'claude',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scope: 'account',
        rawId: 'weekly',
        scopeModel: null,
        unit: 'percent',
        used: 100,
        limit: 100,
        usedPercent: 100,
        state: 'exhausted',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: 9000n,
        observedAt: 3950n,
      },
      {
        id: 'snap_c',
        tenantId: 'tenant',
        observedOnMachineId: 'machine',
        harnessKey: 'agy',
        accountRef: 'ref_agy',
        bucket: 'gemini',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: 'gemini_5h',
        scopeModel: null,
        unit: 'percent',
        used: 100,
        limit: 100,
        usedPercent: 100,
        state: 'exhausted',
        provenance: 'reader',
        confidence: 'high',
        resetsAt: 6000n,
        observedAt: 3950n,
      },
    ])

    const fleet = await fleetStatus('org_1', undefined, now)
    expect(fleet.error).toBeNull()
    expect(fleet.data?.accounts).toEqual([
      expect.objectContaining({
        accountRef: 'ref_agy',
        status: 'exhausted',
        nextAvailableAt: 6000,
      }),
    ])
  })

  it('canonicalizes duplicate machine rows in fleetStatus and rolls aliased bindings onto the active machine (PROJ-246)', async () => {
    const now = 4000
    repository.listMachines.mockResolvedValueOnce([
      {
        ...row,
        id: 'hz-main',
        label: 'hz-main',
        osFingerprint: null,
        sampledAt: null,
        lastHeartbeatAt: null,
        enrollments: [],
      },
      {
        ...row,
        id: 'mch_old',
        label: 'hz-main',
        osFingerprint: facts.osFingerprint,
        sampledAt: 1000n,
        lastHeartbeatAt: 1000n,
        enrollments: [{ revokedAt: 2000n }],
      },
      {
        ...row,
        id: 'mch_live',
        label: 'hz-main',
        osFingerprint: facts.osFingerprint,
        sampledAt: 3980n,
        lastHeartbeatAt: 3980n,
        enrollments: [{ revokedAt: null }],
      },
    ])
    repository.listActiveBindings.mockResolvedValueOnce([
      {
        executionId: 'exe_aliased',
        machineId: 'mch_old',
        provider: '876-daemon',
        authority: 'projects',
        harness: 'codex',
        model: 'gpt-5',
        account: null,
        pid: 901,
        threadRef: null,
        runRef: null,
        runtimeStatus: 'running',
        heartbeatAt: 3900n,
        execution: { runId: 'run_1', startedAt: 3900n, createdAt: 3900n },
      },
    ])

    const fleet = await fleetStatus('org_1', undefined, now)
    expect(fleet.error).toBeNull()
    expect(fleet.data?.machines).toHaveLength(1)
    expect(fleet.data?.machines[0]).toMatchObject({
      id: 'mch_live',
      label: 'hz-main',
      online: true,
    })
    expect(fleet.data?.machines[0]?.agents).toEqual([
      expect.objectContaining({
        executionId: 'exe_aliased',
        pid: 901,
      }),
    ])
  })

  it('shows unowned org machines, accounts with planLabel, and unregistered quota snapshots to signed-in web users while hiding another user private account', async () => {
    const now = 5000
    repository.listMachines.mockResolvedValueOnce([
      {
        ...row,
        id: 'mch_org_daemon',
        label: 'hz-main',
        ownerUserId: null,
        visibility: 'private',
        sampledAt: 4980n,
        lastHeartbeatAt: 4980n,
        enrollments: [{ revokedAt: null }],
      },
      {
        ...row,
        id: 'mch_other_private',
        label: 'other-laptop',
        osFingerprint: 'other-fp',
        ownerUserId: 'usr_other',
        visibility: 'private',
        sampledAt: 4980n,
        lastHeartbeatAt: 4980n,
        enrollments: [{ revokedAt: null }],
      },
    ])
    accountsRepo.listAccounts.mockResolvedValueOnce([
      {
        id: 'acct_org',
        tenantId: 'tenant',
        accountRef: 'ref_org_claude',
        ownerUserId: null,
        visibility: 'private',
        providerKey: 'anthropic',
        label: 'claude-team',
        kind: 'subscription',
        planId: 'plan_max',
        planLabel: 'Max 20x',
        status: 'active',
        renewsAt: null,
        renew: null,
        notes: null,
        createdAt: 1000n,
        updatedAt: 1000n,
        instances: [
          {
            id: 'inst_1',
            tenantId: 'tenant',
            accountId: 'acct_org',
            machineId: 'mch_org_daemon',
            harnessKey: 'claude',
            configLocation: '~/.claude',
            createdAt: 1000n,
            updatedAt: 1000n,
          },
        ],
      },
      {
        id: 'acct_other_private',
        tenantId: 'tenant',
        accountRef: 'ref_other_private',
        ownerUserId: 'usr_other',
        visibility: 'private',
        providerKey: 'anthropic',
        label: 'other-personal',
        kind: 'subscription',
        planId: null,
        planLabel: 'Pro',
        status: 'active',
        renewsAt: null,
        renew: null,
        notes: null,
        createdAt: 1000n,
        updatedAt: 1000n,
        instances: [],
      },
    ])
    repository.listLimitSnapshots.mockResolvedValueOnce([
      {
        harnessKey: 'claude',
        accountRef: 'ref_org_claude',
        bucket: 'claude',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: null,
        limit: null,
        usedPercent: 40,
        state: 'available',
        cleared: false,
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 7000n,
        observedAt: 4940n,
        observedOnMachineId: 'mch_org_daemon',
      },
      {
        harnessKey: 'agy',
        accountRef: 'ref_unregistered_agy',
        bucket: 'gemini-pro',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: null,
        limit: null,
        usedPercent: 15,
        state: 'available',
        cleared: false,
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 7000n,
        observedAt: 4950n,
        observedOnMachineId: 'mch_org_daemon',
      },
      {
        harnessKey: 'claude',
        accountRef: 'ref_other_private',
        bucket: 'claude',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: null,
        limit: null,
        usedPercent: 90,
        state: 'available',
        cleared: false,
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 7000n,
        observedAt: 4960n,
        observedOnMachineId: 'mch_other_private',
      },
    ])

    const claudeUltraPlan = {
      id: 'plan_max',
      key: 'claude-ultra',
      name: 'Claude Ultra',
      prices: [{ amount: '200', currency: 'USD', period: 'month' }],
      buckets: [
        {
          key: 'weekly',
          windowMinutes: 10080,
          notes: '10x Pro usage every week*',
        },
      ],
    }
    accountPlans.loadAccountPlansByIds.mockResolvedValueOnce(
      new Map([['plan_max', claudeUltraPlan]])
    )

    const fleet = await fleetStatus('org_1', undefined, now, {
      userId: 'usr_web_member',
    })
    expect(fleet.error).toBeNull()
    expect(fleet.data?.machines.map((m) => m.id)).toEqual(['mch_org_daemon'])
    expect(fleet.data?.accounts.map((a) => a.accountRef)).toEqual([
      'ref_org_claude',
      'ref_unregistered_agy',
    ])
    expect(fleet.data?.accounts[0]).toMatchObject({
      accountRef: 'ref_org_claude',
      label: 'claude-team',
      planLabel: 'Max 20x',
      plan: claudeUltraPlan,
    })
    expect(fleet.data?.accounts[1]?.plan).toBeNull()
    expect(fleet.data?.accounts[0]?.windows).toHaveLength(1)
    expect(fleet.data?.accounts[1]?.windows).toHaveLength(1)
  })

  it('derives account machines from canonicalized installs with configLocation and no window fallback', async () => {
    const now = 5000
    repository.listMachines.mockResolvedValueOnce([
      {
        ...row,
        id: 'mch_old',
        label: 'hz-main',
        osFingerprint: facts.osFingerprint,
        sampledAt: 1000n,
        lastHeartbeatAt: 1000n,
        enrollments: [{ revokedAt: 2000n }],
      },
      {
        ...row,
        id: 'mch_live',
        label: 'hz-main',
        osFingerprint: facts.osFingerprint,
        sampledAt: 4980n,
        lastHeartbeatAt: 4980n,
        enrollments: [{ revokedAt: null }],
      },
      {
        ...row,
        id: 'mch_collector',
        label: 'foxy-boxy',
        osFingerprint: 'b'.repeat(64),
        sampledAt: 4980n,
        lastHeartbeatAt: 4980n,
        enrollments: [{ revokedAt: null }],
      },
    ])
    accountsRepo.listAccounts.mockResolvedValueOnce([
      {
        id: 'acct_1',
        tenantId: 'tenant',
        accountRef: 'ref_claude_1',
        ownerUserId: null,
        visibility: 'organization',
        providerKey: 'anthropic',
        label: 'claude1',
        kind: 'subscription',
        planId: null,
        planLabel: 'pro',
        status: 'active',
        renewsAt: null,
        renew: null,
        notes: null,
        createdAt: 1000n,
        updatedAt: 1000n,
        instances: [
          {
            id: 'inst_old',
            tenantId: 'tenant',
            accountId: 'acct_1',
            machineId: 'mch_old',
            harnessKey: 'claude',
            configLocation: '~/.claude',
            createdAt: 1000n,
            updatedAt: 1000n,
          },
          {
            id: 'inst_live',
            tenantId: 'tenant',
            accountId: 'acct_1',
            machineId: 'mch_live',
            harnessKey: 'claude',
            configLocation: '~/.claude',
            createdAt: 2000n,
            updatedAt: 2000n,
          },
        ],
      },
      {
        id: 'acct_2',
        tenantId: 'tenant',
        accountRef: 'ref_claude_empty',
        ownerUserId: null,
        visibility: 'organization',
        providerKey: 'anthropic',
        label: 'claude-uninstalled',
        kind: 'subscription',
        planId: null,
        planLabel: 'pro',
        status: 'active',
        renewsAt: null,
        renew: null,
        notes: null,
        createdAt: 1000n,
        updatedAt: 1000n,
        instances: [],
      },
    ])
    repository.listLimitSnapshots.mockResolvedValueOnce([
      {
        harnessKey: 'claude',
        accountRef: 'ref_claude_1',
        bucket: 'claude',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: null,
        limit: null,
        usedPercent: 20,
        state: 'available',
        cleared: false,
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 7000n,
        observedAt: 4950n,
        observedOnMachineId: 'mch_collector',
      },
      {
        harnessKey: 'claude',
        accountRef: 'ref_claude_empty',
        bucket: 'claude',
        windowKind: 'five_hour',
        windowMinutes: 300,
        scope: 'account',
        rawId: null,
        scopeModel: null,
        unit: 'percent',
        used: null,
        limit: null,
        usedPercent: 10,
        state: 'available',
        cleared: false,
        provenance: 'reported',
        confidence: 'high',
        resetsAt: 7000n,
        observedAt: 4950n,
        observedOnMachineId: 'mch_collector',
      },
    ])

    const fleet = await fleetStatus('org_1', undefined, now)
    expect(fleet.error).toBeNull()
    const claude1 = fleet.data?.accounts.find(
      (a) => a.accountRef === 'ref_claude_1'
    )
    expect(claude1?.machines).toEqual(['mch_live'])
    expect(claude1?.installs).toEqual([
      {
        machineId: 'mch_live',
        harnessKey: 'claude',
        configLocation: '~/.claude',
      },
    ])
    expect(claude1?.duplicateLabels).toBeUndefined()

    const claudeEmpty = fleet.data?.accounts.find(
      (a) => a.accountRef === 'ref_claude_empty'
    )
    expect(claudeEmpty?.machines).toEqual([])
    expect(claudeEmpty?.installs).toEqual([])
  })
})

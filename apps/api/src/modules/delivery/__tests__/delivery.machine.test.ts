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

const { repository, shared, delivery, routeHealth, locksRepo } = vi.hoisted(() => ({
  repository: {
    enrollMachine: vi.fn(),
    listMachines: vi.fn(),
    listLimitSnapshots: vi.fn(),
    findMachineCredential: vi.fn(),
    recordMachineHeartbeat: vi.fn(),
    listActiveBindings: vi.fn(),
    listAcceptedT3Bindings: vi.fn(),
    listExecutionsByIds: vi.fn(),
    setMachineDraining: vi.fn(),
    revokeMachine: vi.fn(),
    takePendingCommands: vi.fn(),
  },
  shared: { resolveEnabledTenant: vi.fn() },
  delivery: { listRepositories: vi.fn() },
  routeHealth: { listRouteHealth: vi.fn() },
  locksRepo: { list: vi.fn() },
}))
vi.mock('../delivery.machine-repository.js', () => repository)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../delivery.repository.js', () => delivery)
vi.mock('../delivery.route-health-service.js', () => routeHealth)
vi.mock('../delivery.locks-repository.js', () => locksRepo)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant', organizationId: 'org_1' })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'
import {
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
  label: 'hz-main',
  facts,
  role: 'interactive' as const,
}
const row = {
  id: 'machine',
  tenantId: 'tenant',
  label: 'hz-main',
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
beforeEach(() => {
  vi.resetAllMocks()
  shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant' },
    error: null,
  })
  repository.enrollMachine.mockResolvedValue('enrolled')
  repository.listMachines.mockResolvedValue([row])
  repository.listLimitSnapshots.mockResolvedValue([])
  repository.findMachineCredential.mockResolvedValue({ id: 'credential' })
  repository.recordMachineHeartbeat.mockResolvedValue(row)
  repository.listActiveBindings.mockResolvedValue([])
  repository.listAcceptedT3Bindings.mockResolvedValue([])
  repository.listExecutionsByIds.mockResolvedValue([])
  repository.takePendingCommands.mockResolvedValue([])
  delivery.listRepositories.mockResolvedValue([])
  routeHealth.listRouteHealth.mockResolvedValue({ data: [], error: null })
  locksRepo.list.mockResolvedValue([])
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
})
afterEach(() => setServiceAuthenticatorForTests(null))

describe('delivery.machine enrollment and fleet routes', () => {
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
  it('hashes a per-machine credential; returns the secret only at enrollment', async () => {
    const result = await enrollMachine('org_1', enrollment, null)
    expect(result.error).toBeNull()
    const secret = result.data!.credential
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

  it('marks stale machines offline, keeps quiet machines online and returns details only on request', async () => {
    const fresh = await fleetStatus('org_1', undefined, 1180)
    expect(fresh.data?.machines[0]?.online).toBe(true)
    expect(fresh.data?.machines[0]).not.toHaveProperty('facts')
    const stale = await fleetStatus('org_1', 'hz-main', 1181)
    expect(stale.data?.machines[0]?.online).toBe(false)
    expect(stale.data?.machines[0]?.facts).toEqual(facts)
  })
  it('drains only the selected tenant machine and does not return credential hashes', async () => {
    repository.setMachineDraining.mockResolvedValue({ ...row, draining: true })
    const result = await request(app())
      .post(`${base}/machines/hz-main/drain`)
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
      account: '~/.claude-account2',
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
      { ...row, id: 'machine_2', label: 'foxy-boxy', snapshot: snapshotWithoutHeavy },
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

    repository.listAcceptedT3Bindings.mockResolvedValue([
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
    ])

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
      repositories: [],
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
})

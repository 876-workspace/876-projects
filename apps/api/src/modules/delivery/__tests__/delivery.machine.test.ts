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

const { repository, accountsRepo, shared, delivery, routeHealth } = vi.hoisted(
  () => ({
    repository: {
      enrollMachine: vi.fn(),
      listMachines: vi.fn(),
      listLimitSnapshots: vi.fn(),
      findMachineCredential: vi.fn(),
      recordMachineHeartbeat: vi.fn(),
      listActiveBindings: vi.fn(),
      listExecutionsByIds: vi.fn(),
      setMachineDraining: vi.fn(),
      revokeMachine: vi.fn(),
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
  })
)
vi.mock('../delivery.machine-repository.js', () => repository)
vi.mock('../delivery.accounts-repository.js', () => accountsRepo)
vi.mock('../delivery.service.js', () => shared)
vi.mock('../delivery.repository.js', () => delivery)
vi.mock('../delivery.route-health-service.js', () => routeHealth)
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
  shared.ensureTenantAccountRefSalt.mockResolvedValue('salt_tenant_1')
  repository.enrollMachine.mockResolvedValue('enrolled')
  repository.listMachines.mockResolvedValue([row])
  repository.listLimitSnapshots.mockResolvedValue([])
  accountsRepo.listAccounts.mockResolvedValue([])
  repository.findMachineCredential.mockResolvedValue({ id: 'credential' })
  repository.recordMachineHeartbeat.mockResolvedValue(row)
  repository.listActiveBindings.mockResolvedValue([])
  repository.listExecutionsByIds.mockResolvedValue([])
  delivery.listRepositories.mockResolvedValue([])
  routeHealth.listRouteHealth.mockResolvedValue({ data: [], error: null })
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
})

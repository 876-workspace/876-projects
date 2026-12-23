import { createHash } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PROTECTED_PROCESS_RULES } from '@876/projects/contracts'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'

const { repository, accountsRepo, locksRepo, shared, delivery, routeHealth } =
  vi.hoisted(() => ({
    repository: {
      listMachines: vi.fn(),
      listLimitSnapshots: vi.fn(),
      listAcceptedT3Bindings: vi.fn(),
      findMachineCredential: vi.fn(),
      recordMachineHeartbeat: vi.fn(),
      recordCheckouts: vi.fn(),
      readClaimsVersion: vi.fn(),
      listActiveBindings: vi.fn(),
      listExecutionsByIds: vi.fn(),
      takePendingCommands: vi.fn(),
      createMachineCommand: vi.fn(),
      recordCleanupReport: vi.fn(),
      listRunMachineIds: vi.fn(),
    },
    accountsRepo: { listAccounts: vi.fn() },
    locksRepo: { list: vi.fn() },
    shared: { resolveEnabledTenant: vi.fn() },
    delivery: { listRepositories: vi.fn(), retrieveRun: vi.fn() },
    routeHealth: { listRouteHealth: vi.fn() },
  }))
vi.mock('../delivery.machine-repository.js', () => repository)
vi.mock('../delivery.accounts-repository.js', () => accountsRepo)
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
vi.mock('../delivery.service.js', () => shared)
vi.mock('../delivery.repository.js', () => delivery)
vi.mock('../delivery.route-health-service.js', () => ({
  ...routeHealth,
  serializeRouteHealth: (row: unknown) => row,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant', organizationId: 'org_1' })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'

const candidate = {
  pid: 77,
  startTime: '123456',
  harness: 'claude',
  cwd: '/work/tree',
  executionId: 'exe_9',
  reason: 'its session exe_9 ended 25 min ago; idle for 12 min',
}
const report = {
  trigger: 'run',
  runId: 'run_1',
  commandId: 'cmd_1',
  startedAt: 1000,
  finishedAt: 1010,
  actions: [
    {
      kind: 'worktree',
      target: '/work/merged [phase]',
      reason: 'removed: clean and merged into main',
    },
  ],
  proposals: [
    {
      kind: 'worktree',
      target: '/repo/.claude/worktrees/agent-1',
      reason: 'removable: clean and merged into main; created by Claude Code',
    },
    {
      kind: 'pnpm-store',
      target: 'pnpm store prune',
      reason: 'home volume 82% used (at least 80%)',
    },
  ],
  kept: [
    {
      kind: 'worktree',
      target: '/work/dirty',
      reason: 'dirty: uncommitted or untracked changes; never removed',
    },
  ],
  disk: {
    path: '/root',
    totalBytes: 100,
    freeBytes: 18,
    usedPercent: 82,
    alert: false,
  },
}
const heavyStats = {
  sinceDays: 7,
  computedAt: 1000,
  keys: [
    {
      key: 'vitest:cli',
      p90PeakMb: 1536,
      p90DurationMs: 90_000,
      samples: 12,
      machineMb: 3814,
    },
  ],
  cannotFit: [{ key: 'next-build', reason: 'next-build needs 3.0 GB' }],
  daily: [{ date: '2026-11-14', waitMinutes: 4.5 }],
  totals: { waitMinutes: 4.5 },
}
const row = {
  id: 'machine',
  tenantId: 'tenant',
  label: 'worker-2',
  role: 'agents',
  facts: null,
  osFingerprint: 'a'.repeat(64),
  snapshot: null,
  sampledAt: 1000n,
  lastHeartbeatAt: 1000n,
  inventories: null,
  observedProcesses: null,
  stopCandidates: [candidate],
  cleanupReport: report,
  heavyStats,
  draining: false,
  createdAt: 1n,
  updatedAt: 1n,
}
const command = {
  id: 'cmd_1',
  tenantId: 'tenant',
  machineId: 'machine',
  kind: 'stop',
  runId: null,
  pid: 77,
  startTime: '123456',
  requestedBy: 'exe_orch',
  requestedAt: 1000n,
  deliveredAt: null,
  completedAt: null,
  result: null,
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
const operator = () =>
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
beforeEach(() => {
  vi.resetAllMocks()
  shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'tenant' },
    error: null,
  })
  repository.listMachines.mockResolvedValue([row])
  repository.findMachineCredential.mockResolvedValue({ id: 'credential' })
  repository.recordMachineHeartbeat.mockResolvedValue(row)
  repository.listLimitSnapshots.mockResolvedValue([])
  repository.listAcceptedT3Bindings.mockResolvedValue([])
  repository.listActiveBindings.mockResolvedValue([])
  accountsRepo.listAccounts.mockResolvedValue([])
  locksRepo.list.mockResolvedValue([])
  repository.listExecutionsByIds.mockResolvedValue([])
  repository.takePendingCommands.mockResolvedValue([])
  repository.createMachineCommand.mockImplementation(async (data) => ({
    ...command,
    ...data,
  }))
  repository.recordCleanupReport.mockResolvedValue(true)
  delivery.listRepositories.mockResolvedValue([])
  routeHealth.listRouteHealth.mockResolvedValue({ data: [], error: null })
  operator()
})
afterEach(() => setServiceAuthenticatorForTests(null))

describe('delivery.fleet stop candidates and cleanup', () => {
  it('shows stop candidates, the last cleanup pass and the protected rules in eight76 fleet', async () => {
    const fleet = await request(app())
      .get(`${base}/fleet`)
      .set('x-876-service-token', 'platform')
    expect(fleet.status).toBe(200)
    expect(fleet.body.data.protectedRules).toEqual([...PROTECTED_PROCESS_RULES])
    expect(fleet.body.data.machines[0]).toMatchObject({
      stopCandidates: [candidate],
      heavyStats,
      cleanup: {
        trigger: 'run',
        finishedAt: 1010,
        actions: 1,
        proposals: 2,
        diskUsedPercent: 82,
        diskAlert: false,
      },
    })
    expect(fleet.body.data.machines[0].cleanupReport).toBeUndefined()
    const detail = await request(app())
      .get(`${base}/fleet?machine=worker-2`)
      .set('x-876-service-token', 'platform')
    expect(detail.body.data.machines[0].cleanupReport).toEqual(report)
  })

  it('stores the candidate set the heartbeat sends', async () => {
    const result = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ stopCandidates: [candidate] })
    expect(result.status).toBe(200)
    expect(repository.recordMachineHeartbeat).toHaveBeenCalledWith(
      'tenant',
      'machine',
      { stopCandidates: [candidate] },
      expect.any(BigInt)
    )
  })

  it('stores the heavy-work statistics the heartbeat sends and reads bad stored data as none', async () => {
    const result = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ heavyStats })
    expect(result.status).toBe(200)
    expect(repository.recordMachineHeartbeat).toHaveBeenCalledWith(
      'tenant',
      'machine',
      { heavyStats },
      expect.any(BigInt)
    )
    const rejected = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({ heavyStats: { ...heavyStats, sinceDays: 0 } })
    expect(rejected.status).toBe(400)
    repository.listMachines.mockResolvedValue([
      { ...row, heavyStats: { bad: true } },
    ])
    const fleet = await request(app())
      .get(`${base}/fleet`)
      .set('x-876-service-token', 'platform')
    expect(fleet.body.data.machines[0].heavyStats).toBeNull()
  })

  it('queues a stop with its requester and delivers it with the next heartbeat', async () => {
    const queued = await request(app())
      .post(`${base}/machines/worker-2/commands`)
      .set('x-876-service-token', 'platform')
      .send({ kind: 'stop', pid: 77, startTime: '123456' })
    expect(queued.status).toBe(200)
    expect(repository.createMachineCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        machineId: 'machine',
        kind: 'stop',
        pid: 77,
        startTime: '123456',
        requestedBy: 'service',
      })
    )
    expect(queued.body.data).toMatchObject({
      kind: 'stop',
      pid: 77,
      startTime: '123456',
    })

    repository.takePendingCommands.mockResolvedValue([command])
    const heartbeat = await request(app())
      .post(`${base}/machines/machine/heartbeat`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send({})
    expect(heartbeat.body.data.commands).toEqual([
      {
        id: 'cmd_1',
        kind: 'stop',
        runId: null,
        pid: 77,
        startTime: '123456',
        requestedBy: 'exe_orch',
        requestedAt: 1000,
      },
    ])
  })

  it('refuses commands without operator authentication and with malformed targets', async () => {
    setServiceAuthenticatorForTests(null)
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/commands`)
          .send({ kind: 'cleanup' })
      ).status
    ).toBe(401)
    operator()
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/commands`)
          .set('x-876-service-token', 'platform')
          .send({ kind: 'stop', pid: 77 })
      ).status
    ).toBe(400)
    expect(repository.createMachineCommand).not.toHaveBeenCalled()
  })

  it('requests a Run cleanup on every machine that hosted its Executions', async () => {
    delivery.retrieveRun.mockResolvedValue({ id: 'run_1' })
    repository.listRunMachineIds.mockResolvedValue(['machine', 'other'])
    const result = await request(app())
      .post(`${base}/runs/run_1/cleanup`)
      .set('x-876-service-token', 'platform')
      .send({})
    expect(result.status).toBe(200)
    expect(
      result.body.data.data.map((item: { kind: string }) => item.kind)
    ).toEqual(['cleanup', 'cleanup'])
    expect(
      repository.createMachineCommand.mock.calls.map(([data]) => [
        data.machineId,
        data.runId,
      ])
    ).toEqual([
      ['machine', 'run_1'],
      ['other', 'run_1'],
    ])
    delivery.retrieveRun.mockResolvedValue(null)
    expect(
      (
        await request(app())
          .post(`${base}/runs/run_missing/cleanup`)
          .set('x-876-service-token', 'platform')
          .send({})
      ).status
    ).toBe(404)
  })

  it('ingests a cleanup report with the machine credential and completes its command', async () => {
    const result = await request(app())
      .post(`${base}/machines/machine/cleanup-report`)
      .set('x-876-machine-token', 'synthetic-credential')
      .send(report)
    expect(result.status).toBe(200)
    expect(result.body.data).toEqual({ recorded: true })
    expect(repository.findMachineCredential).toHaveBeenCalledWith(
      'tenant',
      'machine',
      createHash('sha256').update('synthetic-credential').digest('hex')
    )
    expect(repository.recordCleanupReport).toHaveBeenCalledWith(
      'tenant',
      'machine',
      report,
      'cmd_1',
      expect.any(BigInt)
    )
    repository.findMachineCredential.mockResolvedValue(null)
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/cleanup-report`)
          .set('x-876-machine-token', 'synthetic-revoked')
          .send(report)
      ).status
    ).toBe(403)
    expect(
      (
        await request(app())
          .post(`${base}/machines/machine/cleanup-report`)
          .send({ ...report, trigger: 'sometimes' })
      ).status
    ).toBe(400)
  })
})

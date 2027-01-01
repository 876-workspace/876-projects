import { createHash } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { setProvidersForTest } from '../../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'

const { commandsRepo, machineRepo, deliveryShared, locksRepo, routeHealth } =
  vi.hoisted(() => ({
    commandsRepo: {
      findExecutionById: vi.fn(),
      findRepositoryById: vi.fn(),
      findRepositoryByUrl: vi.fn(),
      createDaemonCommand: vi.fn(),
      retrieveDaemonCommand: vi.fn(),
      listPendingMachineCommands: vi.fn(),
      acknowledgeDaemonCommand: vi.fn(),
      recordDaemonCommandResult: vi.fn(),
      cancelExecutionWithCommands: vi.fn(),
    },
    machineRepo: {
      listMachines: vi.fn(),
      findMachineById: vi.fn(),
      machineExists: vi.fn(),
      findMachineCredential: vi.fn(),
      hasActiveMachineEnrollment: vi.fn(),
      listActiveBindings: vi.fn(),
      listExecutionsByIds: vi.fn(),
    },
    deliveryShared: {
      resolveEnabledTenant: vi.fn(),
    },
    locksRepo: { list: vi.fn() },
    routeHealth: { listRouteHealth: vi.fn() },
  }))

vi.mock('../delivery.commands-repository.js', () => commandsRepo)
vi.mock('../delivery.machine-repository.js', () => machineRepo)
vi.mock('../delivery.service.js', () => deliveryShared)
vi.mock('../delivery.locks-repository.js', () => locksRepo)
vi.mock('../delivery.route-health-service.js', () => routeHealth)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'ten_1',
    organizationId: 'org_1',
  })),
}))

import { createDaemonCommandsRouter } from '../delivery.commands-routes.js'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const base = '/v1/organizations/org_1/delivery/daemon/commands'
const SHA_40 = 'a'.repeat(40)
const SHA_64 = 'b'.repeat(64)

function nowSec() {
  return Math.floor(Date.now() / 1000)
}

function makeMachine(overrides: Record<string, unknown> = {}) {
  const now = BigInt(nowSec())
  return {
    id: 'mach_1',
    tenantId: 'ten_1',
    label: 'hz-build',
    role: 'agents',
    osFingerprint: 'fp_1',
    draining: false,
    facts: null,
    snapshot: null,
    inventories: null,
    observedProcesses: [],
    sampledAt: now,
    lastHeartbeatAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use(
    '/v1/organizations/:organizationId',
    createDaemonCommandsRouter()
  )
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

function asPlatform() {
  return { 'x-876-service-token': 'platform' }
}

beforeEach(() => {
  vi.clearAllMocks()
  setProvidersForTest()
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      other: fakePrincipal({ scopes: ['projects.unrelated'] }),
    })
  )
  deliveryShared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1', organizationId: 'org_1' },
    error: null,
  })
  machineRepo.listMachines.mockResolvedValue([makeMachine()])
  machineRepo.findMachineById.mockResolvedValue(makeMachine())
  machineRepo.machineExists.mockResolvedValue(true)
  machineRepo.hasActiveMachineEnrollment.mockResolvedValue(true)
  machineRepo.findMachineCredential.mockImplementation(
    async (_tenantId: string, machineId: string, tokenHash: string) =>
      machineId === 'mach_1' && tokenHash === hash('mach-secret')
        ? { id: 'cred_1', machineId: 'mach_1', revokedAt: null }
        : null
  )
  commandsRepo.findExecutionById.mockResolvedValue({
    id: 'agex_remote_1',
    runId: 'imprun_1',
  })
  commandsRepo.findRepositoryById.mockResolvedValue(null)
  commandsRepo.findRepositoryByUrl.mockResolvedValue(null)
  locksRepo.list.mockResolvedValue([])
  routeHealth.listRouteHealth.mockResolvedValue({ data: [], error: null })
})

afterEach(() => {
  setProvidersForTest()
  setServiceAuthenticatorForTests(null)
})

describe('delivery daemon command channel HTTP contract', () => {
  it('submits remote heavy jobs by label or ID without remoteContinue, resolves repo URL, and persists command payload', async () => {
    commandsRepo.findRepositoryById.mockResolvedValueOnce({
      id: 'repo_1',
      url: 'https://github.com/876/projects.git',
    })
    commandsRepo.createDaemonCommand.mockImplementationOnce(
      async (input: Record<string, unknown>) => ({
        ...input,
        status: 'pending',
        result: null,
        createdAt: input.now,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        updatedAt: input.now,
      })
    )

    const response = await request(app())
      .post(base)
      .set(asPlatform())
      .send({
        machine: 'hz-build',
        repositoryId: 'repo_1',
        commitSha: SHA_64.toUpperCase(),
        script: 'test',
        workspaceFilter: './sdk',
        targets: ['src/machines.test.ts'],
        maxWaitMs: 300_000,
      })

    expect(response.status).toBe(201)
    expect(response.body.error).toBeNull()
    expect(response.body.data).toMatchObject({
      object: 'daemon-command',
      kind: 'heavy_job',
      machineId: 'mach_1',
      machineLabel: 'hz-build',
      status: 'pending',
      payload: {
        repositoryId: 'repo_1',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: SHA_64,
        script: 'test',
        jobClass: 'test',
        workspaceFilter: './sdk',
        targets: ['src/machines.test.ts'],
        key: 'test:./sdk',
        maxWaitMs: 300_000,
      },
      result: null,
    })
    expect(response.body.data.id).toMatch(/^dcmd_/)
  })

  it('rejects unknown, ambiguous, offline, draining, and revoked target machines', async () => {
    const submitBody = {
      machine: 'hz-build',
      repositoryUrl: 'https://github.com/876/projects.git',
      commitSha: SHA_40,
      script: 'typecheck',
    }

    machineRepo.listMachines.mockResolvedValueOnce([])
    const unknown = await request(app())
      .post(base)
      .set(asPlatform())
      .send(submitBody)
    expect(unknown.status).toBe(404)
    expect(unknown.body.error.code).toBe('projects/machine-not-found')

    machineRepo.listMachines.mockResolvedValueOnce([
      makeMachine({ id: 'mach_a', label: 'hz-build', osFingerprint: 'fp_a' }),
      makeMachine({ id: 'mach_b', label: 'hz-build', osFingerprint: 'fp_b' }),
    ])
    const ambiguous = await request(app())
      .post(base)
      .set(asPlatform())
      .send(submitBody)
    expect(ambiguous.status).toBe(409)
    expect(ambiguous.body.error.code).toBe('projects/machine-ambiguous')

    machineRepo.listMachines.mockResolvedValueOnce([
      makeMachine({
        sampledAt: BigInt(nowSec() - 500),
        lastHeartbeatAt: BigInt(nowSec() - 500),
      }),
    ])
    const offline = await request(app())
      .post(base)
      .set(asPlatform())
      .send(submitBody)
    expect(offline.status).toBe(409)
    expect(offline.body.error.code).toBe('projects/machine-offline')

    machineRepo.listMachines.mockResolvedValueOnce([
      makeMachine({ draining: true }),
    ])
    const draining = await request(app())
      .post(base)
      .set(asPlatform())
      .send(submitBody)
    expect(draining.status).toBe(409)
    expect(draining.body.error.code).toBe('projects/machine-draining')

    machineRepo.hasActiveMachineEnrollment.mockResolvedValueOnce(false)
    const revoked = await request(app())
      .post(base)
      .set(asPlatform())
      .send(submitBody)
    expect(revoked.status).toBe(409)
    expect(revoked.body.error.code).toBe('projects/machine-offline')
    expect(commandsRepo.createDaemonCommand).not.toHaveBeenCalled()
  })

  it.each([
    [
      'disallowed script deploy',
      {
        machine: 'hz-build',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: SHA_40,
        script: 'deploy',
      },
    ],
    [
      'disallowed script migrate',
      {
        machine: 'hz-build',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: SHA_40,
        script: 'migrate',
      },
    ],
    [
      'shell injection target',
      {
        machine: 'hz-build',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: SHA_40,
        script: 'test',
        targets: ['foo && rm -rf /'],
      },
    ],
    [
      'flag injection target',
      {
        machine: 'hz-build',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: SHA_40,
        script: 'test',
        targets: ['--setupFiles=/tmp/evil.ts'],
      },
    ],
    [
      'bad commitSha length',
      {
        machine: 'hz-build',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: '1234abcd',
        script: 'build',
      },
    ],
  ])(
    'rejects invalid submission (%s) with 400 before touching repositories or DB',
    async (_label, payload) => {
      const res = await request(app())
        .post(base)
        .set(asPlatform())
        .send(payload)
      expect(res.status).toBe(400)
      expect(machineRepo.listMachines).not.toHaveBeenCalled()
      expect(commandsRepo.createDaemonCommand).not.toHaveBeenCalled()
    }
  )

  it('keeps remoteContinue gating for resume commands while dispatching heavy_job when remoteContinue is disabled', async () => {
    const now = BigInt(nowSec())
    const resumeRow = {
      id: 'dcmd_resume',
      tenantId: 'ten_1',
      machineId: 'mach_1',
      machineLabel: 'hz-build',
      kind: 'resume',
      status: 'pending',
      executionId: 'agex_1',
      runId: 'imprun_1',
      requestedByExecutionId: null,
      payload: {},
      result: null,
      createdAt: now,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: now + 600n,
      updatedAt: now,
    }
    const heavyRow = {
      id: 'dcmd_heavy',
      tenantId: 'ten_1',
      machineId: 'mach_1',
      machineLabel: 'hz-build',
      kind: 'heavy_job',
      status: 'pending',
      executionId: null,
      runId: null,
      requestedByExecutionId: null,
      payload: {
        repositoryId: null,
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: SHA_40,
        script: 'build',
        jobClass: 'build',
        workspaceFilter: null,
        targets: [],
        key: 'remote:build',
        maxWaitMs: 600_000,
      },
      result: null,
      createdAt: now,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: now + 720n,
      updatedAt: now,
    }
    commandsRepo.listPendingMachineCommands.mockResolvedValue([
      resumeRow,
      heavyRow,
    ])

    const disabledPoll = await request(app())
      .get(`${base}?machineId=mach_1`)
      .set(asPlatform())
      .set('x-876-machine-token', 'mach-secret')
    expect(disabledPoll.status).toBe(200)
    expect(disabledPoll.body.data.object).toBe('list')
    expect(disabledPoll.body.data.data).toHaveLength(1)
    expect(disabledPoll.body.data.data[0].id).toBe('dcmd_heavy')

    setProvidersForTest({
      runtimeFeatures: {
        async getCapabilities() {
          return {
            transcriptUpload: true,
            remoteContinue: true,
            cloudRunners: true,
            modelGuidance: false,
            traceRetentionDays: 30,
          }
        },
      },
    })
    const enabledPoll = await request(app())
      .get(`${base}?machineId=mach_1`)
      .set(asPlatform())
      .set('x-876-machine-token', 'mach-secret')
    expect(enabledPoll.status).toBe(200)
    expect(
      enabledPoll.body.data.data.map((cmd: { id: string }) => cmd.id)
    ).toEqual(['dcmd_resume', 'dcmd_heavy'])

    const forgedTokenPoll = await request(app())
      .get(`${base}?machineId=mach_1`)
      .set(asPlatform())
      .set('x-876-machine-token', 'wrong-secret')
    expect(forgedTokenPoll.status).toBe(403)
    expect(forgedTokenPoll.body.error.code).toBe('projects/forbidden')

    // Regression: PROJ-1559, a call without a token passed the check.
    commandsRepo.retrieveDaemonCommand.mockResolvedValue(heavyRow)
    for (const call of [
      request(app()).get(`${base}?machineId=mach_1`),
      request(app()).post(`${base}/dcmd_heavy/ack`),
      request(app()).post(`${base}/dcmd_heavy/result`).send({
        status: 'succeeded',
      }),
    ]) {
      const refused = await call.set(asPlatform())
      expect(refused.status).toBe(403)
    }
    expect(commandsRepo.acknowledgeDaemonCommand).not.toHaveBeenCalled()
    expect(commandsRepo.recordDaemonCommandResult).not.toHaveBeenCalled()
  })

  it('acknowledges, records busy/exit-75 and succeeded results with outputTail and worktreeRemoved, and serves caller status polls', async () => {
    const now = BigInt(nowSec())
    const row = {
      id: 'dcmd_1',
      tenantId: 'ten_1',
      machineId: 'mach_1',
      machineLabel: 'hz-build',
      kind: 'heavy_job',
      status: 'pending',
      executionId: null,
      runId: null,
      requestedByExecutionId: 'agex_caller',
      payload: {
        repositoryId: null,
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: SHA_40,
        script: 'test',
        jobClass: 'test',
        workspaceFilter: null,
        targets: [],
        key: 'remote:test',
        maxWaitMs: 600_000,
      },
      result: null,
      createdAt: now,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: now + 720n,
      updatedAt: now,
    }
    commandsRepo.retrieveDaemonCommand.mockResolvedValue(row)
    commandsRepo.acknowledgeDaemonCommand.mockResolvedValueOnce({
      status: 'ok',
      row: { ...row, status: 'acknowledged', acknowledgedAt: now + 1n },
    })

    const ackRes = await request(app())
      .post(`${base}/dcmd_1/ack`)
      .set(asPlatform())
      .set('x-876-machine-token', 'mach-secret')
      .send({})
    expect(ackRes.status).toBe(200)
    expect(ackRes.body.data).toMatchObject({
      acknowledged: true,
      command: { id: 'dcmd_1', status: 'acknowledged' },
    })

    commandsRepo.recordDaemonCommandResult.mockResolvedValueOnce({
      status: 'ok',
      row: {
        ...row,
        status: 'busy',
        acknowledgedAt: now + 1n,
        finishedAt: now + 2n,
        result: {
          exitCode: 75,
          busy: true,
          outputTail: 'queue wait limit reached',
          worktreeRemoved: true,
          error: 'Target machine heavy queue is busy.',
        },
      },
    })
    const busyRes = await request(app())
      .post(`${base}/dcmd_1/result`)
      .set(asPlatform())
      .set('x-876-machine-token', 'mach-secret')
      .send({
        machineId: 'mach_1',
        status: 'busy',
        outputTail: 'queue wait limit reached',
        worktreeRemoved: true,
      })
    expect(busyRes.status).toBe(200)
    expect(busyRes.body.data.status).toBe('busy')
    expect(busyRes.body.data.result).toEqual({
      exitCode: 75,
      busy: true,
      outputTail: 'queue wait limit reached',
      worktreeRemoved: true,
      error: 'Target machine heavy queue is busy.',
    })

    commandsRepo.recordDaemonCommandResult.mockResolvedValueOnce({
      status: 'terminal',
    })
    const duplicateTerminal = await request(app())
      .post(`${base}/dcmd_1/result`)
      .set(asPlatform())
      .set('x-876-machine-token', 'mach-secret')
      .send({ status: 'succeeded', exitCode: 0 })
    expect(duplicateTerminal.status).toBe(409)
    expect(duplicateTerminal.body.error.code).toBe(
      'projects/daemon-command-terminal'
    )

    commandsRepo.retrieveDaemonCommand.mockResolvedValueOnce(null)
    const missing = await request(app())
      .get(`${base}/dcmd_missing`)
      .set(asPlatform())
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('projects/daemon-command-not-found')
  })

  it('submits, polls, and records delegation result for delegate_start commands (PROJ-247)', async () => {
    const now = BigInt(nowSec())
    commandsRepo.createDaemonCommand.mockImplementationOnce(
      async (input: Record<string, unknown>) => ({
        ...input,
        status: 'pending',
        result: null,
        createdAt: input.now,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        updatedAt: input.now,
      })
    )

    const submitRes = await request(app())
      .post(base)
      .set(asPlatform())
      .send({
        kind: 'delegate_start',
        machine: 'hz-build',
        executionId: 'agex_remote_1',
        cwd: '/root/projects/remote',
        worktree: true,
        worktreeSetup: { base: 'origin/main', planFolder: 'plans/rollout' },
        requestedByExecutionId: 'agex_parent',
      })
    expect(submitRes.status).toBe(201)
    expect(submitRes.body.data).toMatchObject({
      object: 'daemon-command',
      kind: 'delegate_start',
      machineId: 'mach_1',
      machineLabel: 'hz-build',
      executionId: 'agex_remote_1',
      runId: 'imprun_1',
      payload: {
        executionId: 'agex_remote_1',
        cwd: '/root/projects/remote',
        worktree: true,
        worktreeSetup: { base: 'origin/main', planFolder: 'plans/rollout' },
      },
    })

    const cmdRow = {
      id: submitRes.body.data.id,
      tenantId: 'ten_1',
      machineId: 'mach_1',
      machineLabel: 'hz-build',
      kind: 'delegate_start',
      status: 'pending',
      executionId: 'agex_remote_1',
      runId: 'imprun_1',
      requestedByExecutionId: 'agex_parent',
      payload: {
        executionId: 'agex_remote_1',
        cwd: '/root/projects/remote',
        worktree: true,
        worktreeSetup: { base: 'origin/main', planFolder: 'plans/rollout' },
      },
      result: null,
      createdAt: now,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: now + 300n,
      updatedAt: now,
    }
    commandsRepo.listPendingMachineCommands.mockResolvedValueOnce([cmdRow])
    const pollRes = await request(app())
      .get(`${base}?machineId=mach_1`)
      .set(asPlatform())
      .set('x-876-machine-token', 'mach-secret')
    expect(pollRes.status).toBe(200)
    expect(pollRes.body.data.data).toHaveLength(1)
    expect(pollRes.body.data.data[0].kind).toBe('delegate_start')
    expect(pollRes.body.data.data[0].payload.worktreeSetup).toEqual({
      base: 'origin/main',
      planFolder: 'plans/rollout',
    })

    const delegationPayload = {
      ok: true,
      executionId: 'agex_remote_1',
      route: 'codex',
      state: 'running',
      admission: { decision: 'admitted', reasonCode: null, reason: null },
    }
    commandsRepo.retrieveDaemonCommand.mockResolvedValueOnce(cmdRow)
    commandsRepo.recordDaemonCommandResult.mockResolvedValueOnce({
      status: 'ok',
      row: {
        ...cmdRow,
        status: 'succeeded',
        finishedAt: now + 2n,
        result: {
          exitCode: 0,
          busy: false,
          outputTail: null,
          worktreeRemoved: null,
          error: null,
          delegation: delegationPayload,
        },
      },
    })
    const resultRes = await request(app())
      .post(`${base}/${cmdRow.id}/result`)
      .set(asPlatform())
      .set('x-876-machine-token', 'mach-secret')
      .send({
        machineId: 'mach_1',
        status: 'succeeded',
        exitCode: 0,
        delegation: delegationPayload,
      })
    expect(resultRes.status).toBe(200)
    expect(resultRes.body.data.result.delegation).toEqual(delegationPayload)

    commandsRepo.findExecutionById.mockResolvedValueOnce(null)
    const missingExec = await request(app()).post(base).set(asPlatform()).send({
      kind: 'delegate_start',
      machine: 'hz-build',
      executionId: 'agex_missing',
      cwd: '/root/projects/remote',
    })
    expect(missingExec.status).toBe(404)
    expect(missingExec.body.error.code).toBe('projects/not-found')
  })

  it('cancels a pending remote execution and its pending command, and signals running remote workers (PROJ-706)', async () => {
    const now = BigInt(nowSec())
    commandsRepo.cancelExecutionWithCommands.mockResolvedValueOnce({
      status: 'ok',
      executionId: 'agex_pending_1',
      cancelledCommands: 1,
      cancelCommand: null,
      ownerMachineId: 'mach_1',
      action: 'cancelled_pending',
    })

    const pendingRes = await request(app())
      .post('/v1/organizations/org_1/delivery/executions/agex_pending_1/cancel')
      .set(asPlatform())
      .send({ reason: 'stopped by operator' })
    expect(pendingRes.status).toBe(200)
    expect(pendingRes.body.data).toMatchObject({
      executionId: 'agex_pending_1',
      status: 'canceled',
      alreadyEnded: false,
      cancelledCommands: 1,
      cancelCommand: null,
      ownerMachineId: 'mach_1',
      action: 'cancelled_pending',
    })

    commandsRepo.cancelExecutionWithCommands.mockResolvedValueOnce({
      status: 'ok',
      executionId: 'agex_running_1',
      cancelledCommands: 0,
      cancelCommand: {
        id: 'dcmd_cancel_1',
        tenantId: 'ten_1',
        machineId: 'mach_1',
        machineLabel: 'hz-build',
        kind: 'cancel',
        status: 'pending',
        executionId: 'agex_running_1',
        runId: 'imprun_1',
        requestedByExecutionId: null,
        payload: { executionId: 'agex_running_1', reason: 'stop now' },
        result: null,
        createdAt: now,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        expiresAt: now + 300n,
        updatedAt: now,
      },
      ownerMachineId: 'mach_1',
      action: 'cancelled_and_signaled',
    })

    const runningRes = await request(app())
      .post('/v1/organizations/org_1/delivery/executions/agex_running_1/cancel')
      .set(asPlatform())
      .send({ reason: 'stop now' })
    expect(runningRes.status).toBe(200)
    expect(runningRes.body.data).toMatchObject({
      executionId: 'agex_running_1',
      status: 'canceled',
      alreadyEnded: false,
      cancelledCommands: 0,
      ownerMachineId: 'mach_1',
      action: 'cancelled_and_signaled',
      cancelCommand: {
        id: 'dcmd_cancel_1',
        kind: 'cancel',
        machineId: 'mach_1',
        machineLabel: 'hz-build',
        executionId: 'agex_running_1',
        payload: { executionId: 'agex_running_1', reason: 'stop now' },
      },
    })

    commandsRepo.cancelExecutionWithCommands.mockResolvedValueOnce({
      status: 'not-found',
    })
    const missingRes = await request(app())
      .post('/v1/organizations/org_1/delivery/executions/agex_none/cancel')
      .set(asPlatform())
      .send({})
    expect(missingRes.status).toBe(404)
    expect(missingRes.body.error.code).toBe('projects/not-found')
  })
})

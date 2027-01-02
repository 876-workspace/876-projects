import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repo, commands, delegations, machines, shared } = vi.hoisted(() => ({
  repo: {
    findRelaunchSource: vi.fn(),
    findDelegateStart: vi.fn(),
    recordRetryNotStarted: vi.fn(),
    withRelaunchLock: vi.fn(
      (_tenant: string, _id: string, work: () => Promise<unknown>) => work()
    ),
  },
  commands: { submitDaemonCommand: vi.fn(), cancelExecution: vi.fn() },
  delegations: { createDelegation: vi.fn() },
  machines: { resolveAvailableTargetMachine: vi.fn() },
  shared: { resolveEnabledTenant: vi.fn() },
}))

vi.mock('../delivery.commands-repository.js', () => repo)
vi.mock('../delivery.commands-service.js', () => commands)
vi.mock('../delivery.managed-delegation-service.js', () => delegations)
vi.mock('../delivery.machine-service.js', () => machines)
vi.mock('../delivery.service.js', () => shared)

import { relaunchExecution } from '../delivery.relaunch-service.js'

function source(overrides: Record<string, unknown> = {}) {
  return {
    execution: {
      id: 'agex_old',
      runId: 'run_1',
      role: 'implementer',
      briefId: 'brief_1',
      parentExecutionId: 'agex_lead',
      status: 'failed',
      finishedAt: 100n,
      sessionOutcome: 'failed',
      harnessKey: 'claude-code',
      modelKey: 'opus',
      rawModelIdentifier: 'claude-opus',
      rawReasoningEffort: 'high',
      sourceRef: null,
      createdAt: 50n,
    },
    start: {
      machineId: 'mach_1',
      payload: {
        executionId: 'agex_old',
        cwd: '/work/repo',
        worktree: true,
        worktreeSetup: { base: 'origin/main', planFolder: 'plans/rollout' },
        reportPath: '/tmp/old-report.md',
        grants: ['git.push'],
      },
    },
    claim: { accountLabel: 'work', repository: 'org/repo', branch: 'feat/x' },
    newer: null,
    ...overrides,
  }
}

const input = { actorUserId: 'user_1' }

beforeEach(() => {
  vi.clearAllMocks()
  shared.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  machines.resolveAvailableTargetMachine.mockResolvedValue({
    data: { id: 'mach_1', label: 'hz-build' },
    error: null,
  })
  repo.findRelaunchSource.mockResolvedValue(source())
  repo.findDelegateStart.mockResolvedValue(null)
  delegations.createDelegation.mockResolvedValue({
    data: { executionId: 'agex_new', runId: 'run_1' },
    error: null,
  })
  commands.submitDaemonCommand.mockResolvedValue({
    data: { id: 'dcmd_1', machineLabel: 'hz-build' },
    error: null,
  })
})

describe('relaunchExecution', () => {
  it('retries an independent orchestrator as one', async () => {
    const base = source()
    repo.findRelaunchSource.mockResolvedValue({
      ...base,
      execution: {
        ...base.execution,
        role: 'orchestrator',
        parentExecutionId: null,
        launchedByExecutionId: 'agex_lead',
      },
    })

    const result = await relaunchExecution('org_1', 'agex_old', input)

    expect(result.error).toBeNull()
    expect(delegations.createDelegation.mock.calls[0]![1]).toMatchObject({
      independent: true,
      parentExecutionId: 'agex_lead',
      role: 'orchestrator',
    })
  })

  it('starts a new attempt at the same Brief on the same machine and folder', async () => {
    const result = await relaunchExecution('org_1', 'agex_old', input)

    expect(result).toEqual({
      data: {
        executionId: 'agex_new',
        previousExecutionId: 'agex_old',
        commandId: 'dcmd_1',
        machineLabel: 'hz-build',
        harness: 'claude-code',
        model: 'claude-opus',
      },
      error: null,
    })
    expect(delegations.createDelegation).toHaveBeenCalledWith(
      'org_1',
      {
        parentExecutionId: 'agex_lead',
        briefId: 'brief_1',
        runId: 'run_1',
        role: 'implementer',
        target: {
          harness: 'claude-code',
          model: 'claude-opus',
          effort: 'high',
        },
        clientRequestId: 'relaunch:agex_old',
        machineId: 'mach_1',
        accountLabel: 'work',
        repository: 'org/repo',
        branch: 'feat/x',
      },
      null,
      'user_1',
      undefined,
      undefined,
      undefined
    )
    expect(commands.submitDaemonCommand).toHaveBeenCalledWith('org_1', {
      kind: 'delegate_start',
      machine: 'mach_1',
      executionId: 'agex_new',
      runId: 'run_1',
      cwd: '/work/repo',
      worktree: true,
      worktreeSetup: { base: 'origin/main', planFolder: 'plans/rollout' },
      grants: ['git.push'],
      requestedByExecutionId: 'agex_lead',
    })
  })

  it('runs on the picked model and drops the old effort', async () => {
    await relaunchExecution('org_1', 'agex_old', {
      ...input,
      harness: 'codex',
      model: 'gpt-5',
    })

    expect(delegations.createDelegation.mock.calls[0]![1].target).toEqual({
      harness: 'codex',
      model: 'gpt-5',
    })
  })

  it('refuses running, finished, local and already-relaunched workers', async () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [
        {
          execution: {
            ...source().execution,
            status: 'running',
            finishedAt: null,
            sessionOutcome: null,
          },
        },
        /still running/,
      ],
      [
        {
          execution: {
            ...source().execution,
            status: 'completed',
            sessionOutcome: 'completed',
          },
        },
        /finished its work/,
      ],
      [{ start: null }, /its own computer/],
      [{ newer: { id: 'agex_other', sourceRef: null } }, /newer attempt/],
    ]
    for (const [overrides, message] of cases) {
      repo.findRelaunchSource.mockResolvedValueOnce(source(overrides))
      const result = await relaunchExecution('org_1', 'agex_old', input)
      expect(result.data).toBeNull()
      expect(result.error?.message).toMatch(message)
    }
    expect(delegations.createDelegation).not.toHaveBeenCalled()
  })

  it('creates nothing when the machine is offline', async () => {
    machines.resolveAvailableTargetMachine.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/machine-offline', message: 'offline' },
    })

    const result = await relaunchExecution('org_1', 'agex_old', input)

    expect(result.error?.code).toBe('projects/machine-offline')
    expect(delegations.createDelegation).not.toHaveBeenCalled()
  })

  it('runs the picked model on the route the daemon picks, without the old account', async () => {
    await relaunchExecution('org_1', 'agex_old', { ...input, model: 'gpt-5' })

    const body = delegations.createDelegation.mock.calls[0]![1]
    expect(body.target).toEqual({ model: 'gpt-5' })
    expect(body.accountLabel).toBeUndefined()
  })

  it('gives a second press the retry the first one started', async () => {
    repo.findRelaunchSource.mockResolvedValueOnce(
      source({
        newer: {
          id: 'agex_new',
          sourceRef: 'delegation:agex_lead:relaunch:agex_old',
        },
      })
    )
    repo.findDelegateStart.mockResolvedValueOnce({
      id: 'dcmd_1',
      machineLabel: 'hz-build',
    })

    const result = await relaunchExecution('org_1', 'agex_old', input)

    expect(result.data).toMatchObject({
      executionId: 'agex_new',
      commandId: 'dcmd_1',
    })
    expect(delegations.createDelegation).not.toHaveBeenCalled()
    expect(commands.submitDaemonCommand).not.toHaveBeenCalled()
    expect(repo.withRelaunchLock).toHaveBeenCalledWith(
      'ten_1',
      'agex_old',
      expect.any(Function)
    )
  })

  it('ends a retry whose start failed as a launch that could not start', async () => {
    commands.submitDaemonCommand.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/machine-offline', message: 'offline' },
    })

    const result = await relaunchExecution('org_1', 'agex_old', input)

    expect(result.error?.code).toBe('projects/machine-offline')
    expect(commands.cancelExecution).toHaveBeenCalledWith('org_1', 'agex_new', {
      reason: 'Retry could not start: offline',
    })
    expect(repo.recordRetryNotStarted).toHaveBeenCalledWith('ten_1', 'agex_new')
  })

  it('is a person’s action, not a worker’s', async () => {
    const result = await relaunchExecution('org_1', 'agex_old', input, 'agex_x')
    expect(result.error?.code).toBe('projects/forbidden')
  })
})

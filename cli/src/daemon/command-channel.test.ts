import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HeavyJobDaemonCommand } from '@876/projects/agent-daemon'
import { startCommandChannel } from './command-channel.js'
import type { DaemonApi } from './api.js'

const sampleHeavyCommand = (
  overrides: Partial<HeavyJobDaemonCommand> = {}
): HeavyJobDaemonCommand => ({
  object: 'daemon-command',
  id: 'dcmd_heavy_1',
  kind: 'heavy_job',
  machineId: 'machine-uuid',
  machineLabel: 'worker',
  status: 'pending',
  requestedByExecutionId: null,
  createdAt: 100,
  acknowledgedAt: null,
  startedAt: null,
  finishedAt: null,
  expiresAt: 1_000,
  payload: {
    repositoryId: null,
    repositoryUrl: 'https://github.com/876/projects.git',
    commitSha: 'a'.repeat(40),
    script: 'test',
    jobClass: 'test',
    workspaceFilter: './cli',
    targets: ['heavy'],
    key: 'projects:test',
    maxWaitMs: 60_000,
  },
  result: null,
  ...overrides,
})

describe('daemon command-channel', () => {
  it('does not launch when machine enrollment or heartbeat validation fails', async () => {
    const commands = vi.fn(),
      launchResume = vi.fn(),
      log = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () => ({ commands, ackCommand: vi.fn() }) as unknown as DaemonApi,
      prepare: async () => {
        throw new Error('Machine ID belongs to a different OS fingerprint.')
      },
      launchResume,
      log,
    })
    try {
      await channel.tick()
      expect(commands).not.toHaveBeenCalled()
      expect(launchResume).not.toHaveBeenCalled()
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('different OS fingerprint')
      )
    } finally {
      channel.stop()
    }
  })
  it('uses stable machine identity and acknowledges successful launches', async () => {
    const commands = vi
      .fn()
      .mockResolvedValue([{ id: 'cmd', kind: 'resume', executionId: 'exec' }])
    const ackCommand = vi.fn(),
      launchResume = vi.fn().mockResolvedValue(true)
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands,
          ackCommand,
          capabilities: async () => ({ remoteContinue: true }),
        }) as unknown as DaemonApi,
      launchResume,
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(commands).toHaveBeenCalledWith(
        'machine-uuid',
        expect.any(AbortSignal)
      )
      expect(ackCommand).toHaveBeenCalledWith('cmd')
    } finally {
      channel.stop()
    }
  })
  it('leaves commands for the successor when the lock changes during a poll', async () => {
    let owner = true
    const ackCommand = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      ownsLock: async () => owner,
      api: () =>
        ({
          commands: async () => {
            owner = false
            return [sampleHeavyCommand()]
          },
          ackCommand,
          capabilities: async () => ({ remoteContinue: false }),
        }) as unknown as DaemonApi,
      runHeavyJob: vi.fn(),
      launchResume: vi.fn(),
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(owner).toBe(false)
      expect(ackCommand).not.toHaveBeenCalled()
    } finally {
      channel.stop()
    }
  })
  it('does not resume managed work while draining', async () => {
    const commands = vi.fn(),
      launchResume = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () => ({ commands, ackCommand: vi.fn() }) as unknown as DaemonApi,
      isDraining: () => true,
      launchResume,
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(commands).not.toHaveBeenCalled()
      expect(launchResume).not.toHaveBeenCalled()
    } finally {
      channel.stop()
    }
  })
  it('runs heavy_job without remoteContinue while still gating resume on remoteContinue', async () => {
    const heavyCmd = sampleHeavyCommand()
    const resumeCmd = {
      id: 'dcmd_resume_1',
      kind: 'resume' as const,
      executionId: 'exec_1',
    }
    const commands = vi.fn().mockResolvedValue([resumeCmd, heavyCmd])
    const ackCommand = vi.fn().mockResolvedValue(true)
    const reportCommandResult = vi.fn().mockResolvedValue(true)
    const launchResume = vi.fn().mockResolvedValue(true)
    const runHeavyJob = vi.fn(async (_cmd, _signal, onStarted) => {
      await onStarted()
      return {
        status: 'busy' as const,
        exitCode: 75,
        busy: true,
        outputTail: 'host busy tail',
        worktreeRemoved: true,
        error: 'Remote host busy',
      }
    })
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands,
          ackCommand,
          reportCommandResult,
          capabilities: async () => ({ remoteContinue: false }),
        }) as unknown as DaemonApi,
      launchResume,
      runHeavyJob,
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(launchResume).not.toHaveBeenCalled()
      expect(ackCommand).toHaveBeenCalledExactlyOnceWith('dcmd_heavy_1')
      expect(runHeavyJob).toHaveBeenCalledOnce()
      expect(reportCommandResult).toHaveBeenNthCalledWith(1, 'dcmd_heavy_1', {
        machineId: 'machine-uuid',
        status: 'running',
      })
      expect(reportCommandResult).toHaveBeenNthCalledWith(2, 'dcmd_heavy_1', {
        machineId: 'machine-uuid',
        status: 'busy',
        exitCode: 75,
        busy: true,
        outputTail: 'host busy tail',
        worktreeRemoved: true,
        error: 'Remote host busy',
      })
    } finally {
      channel.stop()
    }
  })
  it('skips heavy_job execution if command acknowledgement fails', async () => {
    const heavyCmd = sampleHeavyCommand()
    const ackCommand = vi.fn().mockResolvedValue(false)
    const runHeavyJob = vi.fn()
    const reportCommandResult = vi.fn()
    const log = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands: vi.fn().mockResolvedValue([heavyCmd]),
          ackCommand,
          reportCommandResult,
        }) as unknown as DaemonApi,
      launchResume: vi.fn(),
      runHeavyJob,
      log,
    })
    try {
      await channel.tick()
      expect(runHeavyJob).not.toHaveBeenCalled()
      expect(reportCommandResult).not.toHaveBeenCalled()
      expect(log).toHaveBeenCalledWith(
        'command dcmd_heavy_1 could not be acknowledged'
      )
    } finally {
      channel.stop()
    }
  })

  it('executes delegate_start commands and reports structured delegation result (PROJ-247)', async () => {
    const delegateCmd = {
      object: 'daemon-command' as const,
      id: 'dcmd_del_1',
      kind: 'delegate_start' as const,
      machineId: 'machine-uuid',
      machineLabel: 'foxy-boxy',
      status: 'pending' as const,
      executionId: 'agex_remote_1',
      runId: 'imprun_1',
      requestedByExecutionId: 'agex_parent',
      payload: {
        executionId: 'agex_remote_1',
        cwd: '/root/projects/remote',
        worktree: true,
      },
      result: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 400,
    }
    const ackCommand = vi.fn().mockResolvedValue(true)
    const reportCommandResult = vi.fn().mockResolvedValue(true)
    const startDelegation = vi.fn().mockResolvedValue({
      ok: true,
      executionId: 'agex_remote_1',
      profile: 'codex',
      state: 'queued',
      queuedReason: 'MACHINE_AT_CAPACITY: 2 workers running (limit 2)',
      admission: {
        decision: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        reason: '2 workers running (limit 2)',
      },
    })
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands: vi.fn().mockResolvedValue([delegateCmd]),
          ackCommand,
          reportCommandResult,
        }) as unknown as DaemonApi,
      launchResume: vi.fn(),
      startDelegation,
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(ackCommand).toHaveBeenCalledWith('dcmd_del_1')
      expect(startDelegation).toHaveBeenCalledWith(delegateCmd)
      expect(reportCommandResult).toHaveBeenCalledWith('dcmd_del_1', {
        machineId: 'machine-uuid',
        status: 'succeeded',
        exitCode: 0,
        busy: true,
        delegation: expect.objectContaining({
          ok: true,
          executionId: 'agex_remote_1',
          state: 'queued',
        }),
      })
    } finally {
      channel.stop()
    }
  })

  it('skips and acknowledges delegate_start and resume commands whose execution is already ended or cancelled (PROJ-706)', async () => {
    const delegateCmd = {
      object: 'daemon-command' as const,
      id: 'dcmd_del_ended',
      kind: 'delegate_start' as const,
      machineId: 'machine-uuid',
      machineLabel: 'foxy-boxy',
      status: 'pending' as const,
      executionId: 'agex_ended_1',
      runId: 'imprun_1',
      requestedByExecutionId: 'agex_parent',
      payload: {
        executionId: 'agex_ended_1',
        cwd: '/root/projects/remote',
      },
      result: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 400,
    }
    const resumeCmd = {
      id: 'dcmd_resume_cancelled',
      kind: 'resume' as const,
      executionId: 'agex_cancelled_1',
    }
    const ackCommand = vi.fn().mockResolvedValue(true)
    const reportCommandResult = vi.fn().mockResolvedValue(true)
    const startDelegation = vi.fn()
    const launchResume = vi.fn()
    const sessionLookup = vi.fn(async (executionId: string) => ({
      status: 'found' as const,
      session:
        executionId === 'agex_ended_1'
          ? {
              id: executionId,
              state: 'ended',
              endedAt: '2026-12-07T12:00:00.000Z',
              outcome: 'cancelled',
            }
          : {
              id: executionId,
              state: 'active',
              endedAt: null,
              outcome: null,
              processStatus: 'cancelled',
            },
    }))
    const log = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands: vi.fn().mockResolvedValue([delegateCmd, resumeCmd]),
          ackCommand,
          reportCommandResult,
          sessionLookup,
          capabilities: async () => ({ remoteContinue: true }),
        }) as unknown as DaemonApi,
      launchResume,
      startDelegation,
      log,
    })
    try {
      await channel.tick()
      expect(sessionLookup).toHaveBeenCalledWith('agex_ended_1')
      expect(sessionLookup).toHaveBeenCalledWith('agex_cancelled_1')
      expect(startDelegation).not.toHaveBeenCalled()
      expect(launchResume).not.toHaveBeenCalled()
      expect(ackCommand).toHaveBeenCalledWith('dcmd_del_ended')
      expect(ackCommand).toHaveBeenCalledWith('dcmd_resume_cancelled')
      expect(reportCommandResult).toHaveBeenCalledWith('dcmd_del_ended', {
        machineId: 'machine-uuid',
        status: 'cancelled',
        error: 'Execution is already ended or cancelled.',
      })
    } finally {
      channel.stop()
    }
  })

  it('drops commands for ended executions on daemon start without touching live ones (PROJ-706)', async () => {
    const endedCmd = {
      object: 'daemon-command' as const,
      id: 'dcmd_drop_1',
      kind: 'delegate_start' as const,
      machineId: 'machine-uuid',
      machineLabel: 'foxy-boxy',
      status: 'pending' as const,
      executionId: 'agex_old',
      runId: 'imprun_1',
      requestedByExecutionId: null,
      payload: { executionId: 'agex_old', cwd: '/repo' },
      result: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 400,
    }
    const liveCmd = {
      ...endedCmd,
      id: 'dcmd_keep_1',
      executionId: 'agex_live',
      payload: { executionId: 'agex_live', cwd: '/repo' },
    }
    const ackCommand = vi.fn().mockResolvedValue(true)
    const reportCommandResult = vi.fn().mockResolvedValue(true)
    const startDelegation = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands: vi.fn().mockResolvedValue([endedCmd, liveCmd]),
          ackCommand,
          reportCommandResult,
          session: vi.fn(async (id: string) =>
            id === 'agex_old'
              ? {
                  id,
                  state: 'ended',
                  endedAt: '2026-12-07T12:00:00.000Z',
                  outcome: 'cancelled',
                }
              : { id, state: 'active', endedAt: null, outcome: null }
          ),
        }) as unknown as DaemonApi,
      launchResume: vi.fn(),
      startDelegation,
      log: vi.fn(),
    })
    try {
      const dropped = await channel.dropEndedCommands()
      expect(dropped).toBe(1)
      expect(startDelegation).not.toHaveBeenCalled()
      expect(ackCommand).toHaveBeenCalledExactlyOnceWith('dcmd_drop_1')
      expect(reportCommandResult).toHaveBeenCalledWith('dcmd_drop_1', {
        machineId: 'machine-uuid',
        status: 'cancelled',
        error: 'Execution is already ended or cancelled.',
      })
    } finally {
      channel.stop()
    }
  })

  it('executes cancel commands even when the server already marked the execution cancelled (PROJ-706)', async () => {
    const cancelCmd = {
      object: 'daemon-command' as const,
      id: 'dcmd_cancel_1',
      kind: 'cancel' as const,
      machineId: 'machine-uuid',
      machineLabel: 'foxy-boxy',
      status: 'pending' as const,
      executionId: 'agex_running_1',
      runId: 'imprun_1',
      requestedByExecutionId: 'agex_parent',
      payload: { executionId: 'agex_running_1', reason: 'remote stop' },
      result: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 400,
    }
    const ackCommand = vi.fn().mockResolvedValue(true)
    const reportCommandResult = vi.fn().mockResolvedValue(true)
    const cancelExecution = vi.fn().mockResolvedValue(true)
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands: vi.fn().mockResolvedValue([cancelCmd]),
          ackCommand,
          reportCommandResult,
          session: vi.fn(async () => ({
            id: 'agex_running_1',
            state: 'ended',
            endedAt: '2026-12-07T12:00:00.000Z',
            outcome: 'cancelled',
          })),
        }) as unknown as DaemonApi,
      launchResume: vi.fn(),
      cancelExecution,
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(ackCommand).toHaveBeenCalledWith('dcmd_cancel_1')
      expect(cancelExecution).toHaveBeenCalledWith(cancelCmd)
      expect(reportCommandResult).toHaveBeenCalledWith('dcmd_cancel_1', {
        machineId: 'machine-uuid',
        status: 'succeeded',
        exitCode: 0,
        busy: false,
        delegation: { cancelled: true, executionId: 'agex_running_1' },
      })
    } finally {
      channel.stop()
    }
  })
})

describe('daemon command-channel idle backoff', () => {
  afterEach(() => vi.useRealTimers())

  function idleChannel(
    extra: {
      activitySignature?: () => string
      commands?: () => Promise<unknown[]>
      startDelegation?: () => Promise<{ ok: boolean }>
    } = {}
  ) {
    const commands = vi.fn(extra.commands ?? (async () => []))
    const capabilities = vi.fn(async () => ({ remoteContinue: true }))
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands,
          ackCommand: vi.fn(async () => true),
          capabilities,
        }) as unknown as DaemonApi,
      launchResume: vi.fn(),
      log: vi.fn(),
      activitySignature: extra.activitySignature,
      startDelegation: extra.startDelegation as never,
    })
    return { channel, commands, capabilities }
  }

  it('polls at 15, 30 then 60 s while idle, never under 15 s, and asks for capabilities once', async () => {
    vi.useFakeTimers()
    const { channel, commands, capabilities } = idleChannel()
    await vi.advanceTimersByTimeAsync(14_999)
    expect(commands).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(commands).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(commands).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(commands).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(commands).toHaveBeenCalledTimes(4)
    // Capabilities are kept for five minutes.
    expect(capabilities).toHaveBeenCalledTimes(1)
    channel.stop()
  })

  it('resets to 15 s on local activity', async () => {
    vi.useFakeTimers()
    let signature = 'a'
    const { channel, commands } = idleChannel({
      activitySignature: () => signature,
    })
    await vi.advanceTimersByTimeAsync(15_000 + 30_000 + 60_000)
    expect(commands).toHaveBeenCalledTimes(3)
    signature = 'b'
    channel.markActivity()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(commands).toHaveBeenCalledTimes(4)
    channel.stop()
  })

  it('starts queued work on an idle machine within 60 s, then polls faster again', async () => {
    vi.useFakeTimers()
    const queued: unknown[][] = []
    const startDelegation = vi.fn(async () => ({ ok: true }))
    const { channel, commands } = idleChannel({
      commands: async () => queued.shift() ?? [],
      startDelegation,
    })
    // Idle for ten minutes: the backoff has reached one poll a minute.
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(commands.mock.calls.length).toBeLessThanOrEqual(12)
    // Queued just after a poll, so this is the longest possible wait.
    const idle = commands.mock.calls.length
    while (commands.mock.calls.length === idle)
      await vi.advanceTimersByTimeAsync(1_000)
    queued.push([
      {
        id: 'dcmd_1',
        kind: 'delegate_start',
        payload: { executionId: 'agex_1', cwd: '/work' },
      },
    ])
    await vi.advanceTimersByTimeAsync(58_000)
    expect(startDelegation).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(startDelegation).toHaveBeenCalledTimes(1)
    const found = commands.mock.calls.length
    await vi.advanceTimersByTimeAsync(15_000)
    expect(commands).toHaveBeenCalledTimes(found + 1)
    channel.stop()
  })
})

const remoteCommand = {
  object: 'daemon-command' as const,
  machineId: 'machine-uuid',
  machineLabel: 'foxy-boxy',
  status: 'pending' as const,
  executionId: 'agex_remote_1',
  runId: 'imprun_1',
  requestedByExecutionId: 'agex_parent',
  result: null,
  createdAt: 100,
  acknowledgedAt: null,
  startedAt: null,
  finishedAt: null,
}
const startCommand = {
  ...remoteCommand,
  id: 'dcmd_start',
  kind: 'delegate_start' as const,
  payload: { executionId: 'agex_remote_1', cwd: '/remote' },
}

describe('daemon command-channel during a slow start', () => {
  afterEach(() => vi.useRealTimers())

  // One loop awaited each command, so a cancel waited behind a start that
  // installed packages for ten minutes.
  it('carries out a cancel within two seconds of the next command', async () => {
    vi.useFakeTimers()
    const cancel = {
      ...remoteCommand,
      id: 'dcmd_cancel',
      kind: 'cancel' as const,
      payload: { executionId: 'agex_remote_1' },
      expiresAt: 10_000,
    }
    let pending: unknown[] = [{ ...startCommand, expiresAt: 10_000 }]
    let abort!: () => void
    const startDelegation = vi.fn(
      () =>
        new Promise<never>((_resolve, reject) => {
          abort = () => reject(new Error('The launch was canceled.'))
        })
    )
    const cancelExecution = vi.fn(async () => {
      abort()
      return true
    })
    const reportCommandResult = vi.fn(async () => true)
    const prepare = vi.fn(async () => {})
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands: vi.fn(async () => pending),
          ackCommand: vi.fn(async () => true),
          reportCommandResult,
        }) as unknown as DaemonApi,
      prepare,
      launchResume: vi.fn(),
      startDelegation,
      cancelExecution,
      log: vi.fn(),
    })
    try {
      await vi.advanceTimersByTimeAsync(15_000)
      expect(startDelegation).toHaveBeenCalledTimes(1)
      pending = [cancel]
      await vi.advanceTimersByTimeAsync(2_000)
      expect(cancelExecution).toHaveBeenCalledTimes(1)
      // The quick polls do not send a heartbeat each.
      expect(prepare).toHaveBeenCalledTimes(1)
      expect(reportCommandResult).toHaveBeenCalledWith(
        'dcmd_start',
        expect.objectContaining({ status: 'failed' })
      )
    } finally {
      channel.stop()
    }
  })

  it('repeats a result that could not be reported until the caller can read it', async () => {
    vi.useFakeTimers()
    const reportCommandResult = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(true)
    const refusal = {
      ok: false as const,
      executionId: 'agex_remote_1',
      kind: 'auth-required',
      error: 'codex is signed out.',
    }
    let pending: unknown[] = [
      { ...startCommand, expiresAt: Date.now() / 1000 + 300 },
    ]
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands: vi.fn(async () => pending),
          ackCommand: vi.fn(async () => true),
          reportCommandResult,
        }) as unknown as DaemonApi,
      launchResume: vi.fn(),
      startDelegation: vi.fn(async () => refusal),
      log: vi.fn(),
      intervalMs: 1_000_000,
    })
    try {
      await channel.tick()
      pending = []
      expect(reportCommandResult).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1_000)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(reportCommandResult).toHaveBeenCalledTimes(3)
      expect(reportCommandResult).toHaveBeenLastCalledWith(
        'dcmd_start',
        expect.objectContaining({
          status: 'failed',
          error: 'codex is signed out.',
        })
      )
      await vi.advanceTimersByTimeAsync(600_000)
      expect(reportCommandResult).toHaveBeenCalledTimes(3)
    } finally {
      channel.stop()
    }
  })
})

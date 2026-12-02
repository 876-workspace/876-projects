import { describe, expect, it, vi } from 'vitest'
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
      queuedReason: 'INSUFFICIENT_MEMORY: 400 MB available, 1024 MB required',
      admission: {
        decision: 'queued',
        reasonCode: 'INSUFFICIENT_MEMORY',
        reason: '400 MB available, 1024 MB required',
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
})

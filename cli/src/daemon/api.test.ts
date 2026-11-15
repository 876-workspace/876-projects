import { describe, expect, it, vi } from 'vitest'

import type { DaemonHttpApi } from '@876/projects/agent-daemon'
import { createDaemonApi } from './api.js'
import type { QueuedOp } from './outbox.js'

describe('createDaemonApi deliver', () => {
  it('sends changes to /delivery/executions/<id>/changes and keeps other kinds unchanged', async () => {
    const postMock = vi
      .fn()
      .mockResolvedValue({ data: { id: 'rep_1' }, error: null })
    const fakeHttp: DaemonHttpApi = {
      session: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn(),
      post: postMock,
    }

    const api = createDaemonApi(fakeHttp)

    // changes
    const changesOp: QueuedOp = {
      key: 'changes:agex_1',
      executionId: 'agex_1',
      kind: 'changes',
      body: { paths: [{ path: 'a.ts', status: 'modified' }] },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    const changesRes = await api.deliver(changesOp)
    expect(changesRes).toEqual({ ok: true })
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/changes',
      changesOp.body,
      expect.anything()
    )

    // bind
    const bindOp: QueuedOp = {
      key: 'bind:agex_1',
      executionId: 'agex_1',
      kind: 'bind',
      body: { machineId: 'host_1' },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    await api.deliver(bindOp)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/runtime-binding',
      bindOp.body,
      expect.anything()
    )

    // runtime-update
    const ruOp: QueuedOp = {
      key: 'ru:agex_1',
      executionId: 'agex_1',
      kind: 'runtime-update',
      body: { runtimeStatus: 'completed' },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    await api.deliver(ruOp)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/runtime-update',
      ruOp.body,
      expect.anything()
    )

    // report
    const reportOp: QueuedOp = {
      key: 'report:agex_1',
      executionId: 'agex_1',
      kind: 'report',
      body: { summary: 'ok' },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    const reportRes = await api.deliver(reportOp)
    expect(reportRes).toEqual({ ok: true, reportId: 'rep_1' })
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/reports',
      reportOp.body,
      expect.anything()
    )

    // end-session
    const endOp: QueuedOp = {
      key: 'end:agex_1',
      executionId: 'agex_1',
      kind: 'end-session',
      body: { outcome: 'succeeded' },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    await api.deliver(endOp)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/agent-sessions/agex_1/end',
      endOp.body,
      expect.anything()
    )
  })

  it('unwraps DaemonCommandList envelopes and posts ack and result reports via DAEMON_ENDPOINTS', async () => {
    const command = {
      object: 'daemon-command',
      id: 'dcmd/1',
      kind: 'heavy_job',
      machineId: 'mach/1',
      machineLabel: 'worker',
      status: 'pending',
      requestedByExecutionId: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 1000,
      payload: {
        repositoryId: null,
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        jobClass: 'test',
        workspaceFilter: null,
        targets: [],
        key: 'projects:test',
        maxWaitMs: 60_000,
      },
      result: null,
    }
    const getMock = vi.fn().mockResolvedValue({
      data: { object: 'list', data: [command], has_more: false },
      error: null,
    })
    const postMock = vi.fn().mockResolvedValue({ data: command, error: null })
    const api = createDaemonApi({
      session: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: getMock,
      post: postMock,
    } as unknown as DaemonHttpApi)

    const listed = await api.commands?.('mach/1', new AbortController().signal)
    expect(getMock).toHaveBeenCalledWith(
      '/delivery/daemon/commands?machineId=mach%2F1',
      expect.any(AbortSignal)
    )
    expect(listed).toEqual([command])

    expect(await api.ackCommand?.('dcmd/1')).toBe(true)
    expect(postMock).toHaveBeenCalledWith(
      '/delivery/daemon/commands/dcmd%2F1/ack',
      {},
      expect.any(AbortSignal)
    )

    expect(
      await api.reportCommandResult?.('dcmd/1', {
        machineId: 'mach/1',
        status: 'succeeded',
        exitCode: 0,
        busy: false,
        outputTail: 'ok',
        worktreeRemoved: true,
      })
    ).toBe(true)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/daemon/commands/dcmd%2F1/result',
      {
        machineId: 'mach/1',
        status: 'succeeded',
        exitCode: 0,
        busy: false,
        outputTail: 'ok',
        worktreeRemoved: true,
      },
      expect.any(AbortSignal)
    )
  })
})

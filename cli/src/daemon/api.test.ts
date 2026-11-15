import { describe, expect, it, vi } from 'vitest'

import type { DaemonHttpApi } from '@876/projects/agent-daemon'
import { createDaemonApi, createDaemonVerificationApi } from './api.js'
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
      patch: vi.fn(),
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
})

describe('createDaemonVerificationApi', () => {
  it('resolves runId, creates verifications, patches verifications, and fails open on error', async () => {
    const sessionMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'agex_1', runId: 'run_42' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: 'network/offline', message: 'down' } })
    const postMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'verif_9' }, error: null })
      .mockRejectedValueOnce(new Error('network boom'))
    const patchMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'verif_9' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: 'projects/error', message: 'fail' } })

    const api = createDaemonVerificationApi({
      session: sessionMock,
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn(),
      post: postMock,
      patch: patchMock,
    })

    expect(await api.resolveRunId('agex_1')).toBe('run_42')
    expect(await api.resolveRunId('agex_missing')).toBeNull()

    const created = await api.createVerification('run_42', {
      name: 'cli-unit',
      kind: 'unit-test',
      status: 'running',
    })
    expect(created).toEqual({ id: 'verif_9' })
    expect(postMock).toHaveBeenCalledWith(
      '/delivery/runs/run_42/verifications',
      { name: 'cli-unit', kind: 'unit-test', status: 'running' },
      expect.anything()
    )
    expect(
      await api.createVerification('run_42', {
        name: 'cli-unit',
        kind: 'unit-test',
      })
    ).toBeNull()

    expect(await api.updateVerification('verif_9', { status: 'passed', exitCode: 0 })).toBe(true)
    expect(patchMock).toHaveBeenCalledWith(
      '/delivery/verifications/verif_9',
      { status: 'passed', exitCode: 0 },
      expect.anything()
    )
    expect(await api.updateVerification('verif_9', { status: 'failed' })).toBe(false)
  })
})

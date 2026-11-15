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

  it('returns acceptedT3Executions from machineHeartbeat responses', async () => {
    const postMock = vi.fn().mockResolvedValue({
      data: {
        draining: false,
        repositories: [{ id: 'repo_1', url: null }],
        acceptedT3Executions: [
          {
            executionId: 'agex_t3',
            organizationId: 'org_1',
            threadRef: 'thread_4',
            runRef: null,
            environmentUrl: 'http://127.0.0.1:3773',
          },
        ],
      },
      error: null,
    })
    const api = createDaemonApi({
      session: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn(),
      post: postMock,
    })
    if (!api.machineHeartbeat) {
      throw new Error('Expected createDaemonApi to define machineHeartbeat')
    }
    const res = await api.machineHeartbeat('mach_1', 'cred_1', {
      sampledAt: 1000,
    })
    expect(res).toEqual({
      draining: false,
      repositories: [{ id: 'repo_1', url: null }],
      acceptedT3Executions: [
        {
          executionId: 'agex_t3',
          organizationId: 'org_1',
          threadRef: 'thread_4',
          runRef: null,
          environmentUrl: 'http://127.0.0.1:3773',
        },
      ],
    })
  })
})

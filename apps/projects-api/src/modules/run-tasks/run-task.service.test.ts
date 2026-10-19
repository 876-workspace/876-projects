import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toClientError } from '../../http/result.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  listAttemptsByRun: vi.fn(),
  policy: vi.fn(),
  session: vi.fn(),
  sessionScope: vi.fn(),
  applySnapshot: vi.fn(),
}))

vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
  assertRunMutable: () => null,
  getDevelopmentPolicy: mocks.policy,
}))

vi.mock('../harness-sessions/index.js', () => ({
  retrieveSession: mocks.session,
  resolveTenantSession: mocks.sessionScope,
}))

vi.mock('./run-task.repository.js', () => ({
  listAttemptsByRun: mocks.listAttemptsByRun,
  applyNativeTaskSnapshot: mocks.applySnapshot,
}))

const service = await import('./run-task.service.js')

const tenantId = 'tenant_1'

function attemptRow(overrides = {}) {
  return {
    taskId: 'itask_1',
    executionId: 'agex_1',
    startedAt: 1000n,
    completedAt: null,
    createdAt: 1000n,
    updatedAt: 1100n,
    task: {
      startedAt: 900n,
      completedAt: null,
      canceledAt: null,
      assignedExecutionId: 'agex_1',
    },
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: tenantId },
    error: null,
  })
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'imprun_1', issueId: 'iss_1' },
    error: null,
  })
  mocks.policy.mockResolvedValue({
    data: { nativeTaskSync: true },
    error: null,
  })
  mocks.session.mockResolvedValue({
    data: { id: 'hses_1', harnessKey: 'codex' },
    error: null,
  })
  mocks.sessionScope.mockResolvedValue(null)
})

describe('native Task synchronization errors', () => {
  const source = { sessionId: 'hses_1', harnessKey: 'codex' }
  it('declares disabled sync nonblocking and nonretryable without applying a snapshot', async () => {
    mocks.policy.mockResolvedValue({
      data: { nativeTaskSync: false },
      error: null,
    })
    const result = await service.syncTasks('org_1', 'imprun_1', {
      source,
      tasks: [],
    })
    expect(result.error?.code).toBe('projects/native-task-sync-unsupported')
    expect(toClientError(result.error!)).toMatchObject({
      blocking: false,
      retryable: false,
      nextAction: expect.stringContaining('Continue implementation'),
    })
    expect(mocks.applySnapshot).not.toHaveBeenCalled()
  })
  it('distinguishes a missing source from an invalid snapshot', async () => {
    mocks.session.mockResolvedValue({
      data: null,
      error: { code: 'projects/harness-session-not-found' },
    })
    expect(
      (await service.syncTasks('org_1', 'imprun_1', { source, tasks: [] }))
        .error?.code
    ).toBe('projects/native-task-source-missing')
    mocks.session.mockResolvedValue({
      data: { id: 'hses_1', harnessKey: 'codex' },
      error: null,
    })
    const result = await service.syncTasks('org_1', 'imprun_1', {
      source,
      tasks: [
        { externalTaskId: 'a', title: 'Inspect changes' },
        { externalTaskId: 'a', title: 'Verify changes' },
      ],
    })
    expect(result.error?.code).toBe('projects/native-task-snapshot-invalid')
    expect(mocks.applySnapshot).not.toHaveBeenCalled()
  })
  it('preserves revision conflicts as nonretryable errors', async () => {
    mocks.applySnapshot.mockResolvedValue({ stale: true })
    const result = await service.syncTasks('org_1', 'imprun_1', {
      source,
      tasks: [],
    })
    expect(result.error?.code).toBe('projects/stale-task-revision')
    expect(toClientError(result.error!)).toMatchObject({
      blocking: false,
      retryable: false,
    })
    expect(mocks.applySnapshot).toHaveBeenCalledTimes(1)
  })
})

describe('listAttemptsByRun', () => {
  it('rejects invalid semantic snapshots before resolving or mutating data', async () => {
    const results = await Promise.all([
      service.createTask('org_1', 'PROJ-728', {
        title: 'Implement phase 1: authorization',
      }),
      service.updateTask('org_1', 'itask_1', {
        activeForm: 'Implementing phase 2: mirror',
      }),
      service.syncTasks('org_1', 'imprun_1', {
        source: { sessionId: 'hses_1', harnessKey: 'muse-code' },
        tasks: [
          { externalTaskId: 'a', title: 'Add authorization gates' },
          { externalTaskId: 'b', title: 'Stage 2: native mirror' },
        ],
      }),
    ])
    for (const result of results)
      expect(result).toMatchObject({
        data: null,
        error: { code: 'projects/task-structural-wrapper' },
      })
    expect(mocks.resolveEnabledTenant).not.toHaveBeenCalled()
    expect(mocks.resolveRun).not.toHaveBeenCalled()
  })
  it('maps every attempt window to unix seconds', async () => {
    mocks.listAttemptsByRun.mockResolvedValue([
      attemptRow(),
      attemptRow({
        taskId: 'itask_2',
        executionId: null,
        startedAt: null,
        completedAt: 1200n,
      }),
    ])

    const result = await service.listAttemptsByRun('org_1', 'imprun_1')

    expect(result.error).toBeNull()
    expect(result.data).toEqual([
      {
        taskId: 'itask_1',
        executionId: 'agex_1',
        startedAt: 1000,
        completedAt: null,
        createdAt: 1000,
        updatedAt: 1100,
        taskStartedAt: 900,
        taskCompletedAt: null,
        taskCanceledAt: null,
        taskAssignedExecutionId: 'agex_1',
      },
      {
        taskId: 'itask_2',
        executionId: null,
        startedAt: null,
        completedAt: 1200,
        createdAt: 1000,
        updatedAt: 1100,
        taskStartedAt: 900,
        taskCompletedAt: null,
        taskCanceledAt: null,
        taskAssignedExecutionId: 'agex_1',
      },
    ])
    expect(mocks.listAttemptsByRun).toHaveBeenCalledWith(tenantId, 'imprun_1')
  })

  it('propagates tenant and run errors without querying', async () => {
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: null,
      error: { code: 'projects/tenant-not-found' },
    })
    const tenantFailed = await service.listAttemptsByRun('org_1', 'imprun_1')
    expect(tenantFailed.error).toMatchObject({
      code: 'projects/tenant-not-found',
    })

    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: tenantId },
      error: null,
    })
    mocks.resolveRun.mockResolvedValue({
      data: null,
      error: { code: 'projects/run-not-found' },
    })
    const runFailed = await service.listAttemptsByRun('org_1', 'missing')
    expect(runFailed.error).toMatchObject({ code: 'projects/run-not-found' })
    expect(mocks.listAttemptsByRun).not.toHaveBeenCalled()
  })
})

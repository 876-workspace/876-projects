import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  listAttemptsByRun: vi.fn(),
}))

vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
}))

vi.mock('./run-task.repository.js', () => ({
  listAttemptsByRun: mocks.listAttemptsByRun,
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

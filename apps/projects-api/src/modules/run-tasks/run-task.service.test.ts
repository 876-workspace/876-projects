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

describe('listAttemptsByRun', () => {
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

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findFirst: vi.fn(),
  executionFindFirst: vi.fn(),
  executionUpdateMany: vi.fn(),
  sessionUpdateMany: vi.fn(),
  queryRaw: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({ prisma: {} }))

const { writeTaskAttempt } = await import('./implementation-task.attempt.repository.js')

const transaction = {
  $queryRaw: mocks.queryRaw,
  implementationTaskAttempt: {
    findFirst: mocks.findFirst,
    create: mocks.create,
    update: vi.fn(),
  },
  agentExecution: {
    findFirst: mocks.executionFindFirst,
    updateMany: mocks.executionUpdateMany,
  },
  harnessSession: { updateMany: mocks.sessionUpdateMany },
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.queryRaw.mockResolvedValue([])
  mocks.findFirst.mockResolvedValue(null)
  mocks.create.mockImplementation(async ({ data }) => data)
  mocks.executionFindFirst.mockResolvedValue({
    tenantId: 'ten_1',
    harnessSessionId: 'hses_1',
  })
  mocks.executionUpdateMany.mockResolvedValue({ count: 1 })
  mocks.sessionUpdateMany.mockResolvedValue({ count: 1 })
})

describe('implementation task attempt presence', () => {
  it('refreshes a running execution and its active session in the attempt transaction', async () => {
    await writeTaskAttempt(transaction as never, {
      tenantId: 'ten_1',
      taskId: 'task_1',
      runId: 'run_1',
      executionId: 'exec_1',
      status: 'in-progress',
      startedAt: 100n,
      completedAt: null,
      failureReason: null,
      updatedAt: 120n,
    })

    expect(mocks.executionUpdateMany).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', id: 'exec_1', status: 'running' },
      data: { updatedAt: 120n },
    })
    expect(mocks.sessionUpdateMany).toHaveBeenCalledWith({
      where: { tenantId: 'ten_1', id: 'hses_1', status: 'active' },
      data: { lastSeenAt: 120n, updatedAt: 120n },
    })
  })

  it('does not refresh terminal executions', async () => {
    mocks.executionFindFirst.mockResolvedValueOnce(null)

    await writeTaskAttempt(transaction as never, {
      tenantId: 'ten_1',
      taskId: 'task_1',
      runId: 'run_1',
      executionId: 'exec_1',
      status: 'completed',
      startedAt: 100n,
      completedAt: 120n,
      failureReason: null,
      updatedAt: 120n,
    })

    expect(mocks.executionUpdateMany).not.toHaveBeenCalled()
    expect(mocks.sessionUpdateMany).not.toHaveBeenCalled()
  })
})

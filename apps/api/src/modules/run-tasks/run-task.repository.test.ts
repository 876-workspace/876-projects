import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  lock: vi.fn(),
  attempt: vi.fn(),
}))
vi.mock('../../db/index.js', () => ({
  prisma: { $transaction: mocks.transaction },
}))
vi.mock('./run-task.attempt.repository.js', () => ({
  lockMutableTaskRun: mocks.lock,
  writeTaskAttempt: mocks.attempt,
}))
import { updateTask } from './run-task.repository.js'

const tx = {
  execution: { findFirst: vi.fn() },
  runTask: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
  runTaskAttempt: { updateMany: vi.fn() },
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.transaction.mockImplementation((fn) => fn(tx))
  mocks.lock.mockResolvedValue(true)
  tx.runTask.findMany.mockResolvedValue([{ id: 'old' }])
  tx.runTask.update.mockResolvedValue({ id: 'new' })
})

it('enforces exclusivity when an assigned task is updated without a Run argument', async () => {
  tx.runTask.findFirst.mockResolvedValue({ assignedExecutionId: 'execution' })
  tx.execution.findFirst.mockResolvedValue({ runId: 'run' })
  await updateTask('tenant', 'new', {
    status: 'in-progress',
    revision: 2,
    updatedAt: 123n,
  })
  expect(mocks.lock).toHaveBeenCalledWith(tx, 'tenant', 'run')
  expect(tx.runTask.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ assignedExecutionId: 'execution' }),
      data: expect.objectContaining({ status: 'pending' }),
    })
  )
})

it('returns other active tasks and their active attempts to pending under the Run lock', async () => {
  await updateTask(
    'tenant',
    'new',
    { status: 'in-progress', revision: 2, updatedAt: 123n },
    {
      tenantId: 'tenant',
      taskId: 'new',
      runId: 'run',
      executionId: 'execution',
      status: 'in-progress',
      startedAt: 123n,
      completedAt: null,
      failureReason: null,
      updatedAt: 123n,
    }
  )
  expect(mocks.lock).toHaveBeenCalledWith(tx, 'tenant', 'run')
  expect(tx.runTask.updateMany).toHaveBeenCalledWith({
    where: {
      tenantId: 'tenant',
      assignedExecutionId: 'execution',
      id: { not: 'new' },
      status: { in: ['in-progress', 'in_progress'] },
    },
    data: {
      status: 'pending',
      startedAt: null,
      updatedAt: 123n,
      revision: { increment: 1 },
    },
  })
  expect(tx.runTaskAttempt.updateMany).toHaveBeenCalledWith({
    where: {
      tenantId: 'tenant',
      executionId: 'execution',
      taskId: { in: ['old'] },
      status: { in: ['in-progress', 'in_progress'] },
    },
    data: { status: 'pending', startedAt: null, updatedAt: 123n },
  })
})

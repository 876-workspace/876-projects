import { beforeEach, expect, it, vi } from 'vitest'
import type { Prisma } from '../../db/generated/prisma/client.js'
const { mockPrismaRef } = vi.hoisted(() => ({ mockPrismaRef: { current: {} } }))
vi.mock('../../db/index.js', () => ({
  get prisma() {
    return mockPrismaRef.current
  },
}))
import { serializeTaskWorkers } from '../run-tasks/index.js'
import { resolveWorkerTask } from '../run-tasks/run-task.worker.repository.js'
import {
  diagnoseInvalidTaskWorkers,
  replaceTaskWorkers,
} from './agent-session.repository.js'

beforeEach(() => vi.clearAllMocks())

it('requires a task owned by the direct parent orchestrator in the same tenant and Run', async () => {
  const findFirst = vi.fn().mockResolvedValue({ id: 'task', issueId: 'issue' })
  const tx = { runTask: { findFirst } } as unknown as Prisma.TransactionClient
  expect(await resolveWorkerTask('tenant', 'run', null, 'task', tx)).toBeNull()
  expect(findFirst).not.toHaveBeenCalled()
  expect(
    await resolveWorkerTask('tenant', 'run', 'parent', 'task', tx)
  ).toEqual({ id: 'task', issueId: 'issue' })
  expect(findFirst).toHaveBeenCalledWith({
    where: {
      id: 'task',
      tenantId: 'tenant',
      assignedExecutionId: 'parent',
      assignee: {
        tenantId: 'tenant',
        runId: 'run',
        role: 'orchestrator',
        finishedAt: null,
      },
    },
    select: { id: true, issueId: true, title: true },
  })
})

it('refuses foreign, sibling or already-linked workers before changing links', async () => {
  const findMany = vi.fn().mockResolvedValue([])
  const updateMany = vi.fn()
  const tx = {
    execution: { findMany, updateMany },
  } as unknown as Prisma.TransactionClient
  expect(
    await replaceTaskWorkers(
      tx,
      'tenant',
      'run',
      'parent',
      'task',
      ['foreign'],
      1n
    )
  ).toBe(false)
  expect(findMany).toHaveBeenCalledWith({
    where: {
      tenantId: 'tenant',
      parentExecutionId: 'parent',
      id: { in: ['foreign'] },
      OR: [{ taskId: null }, { taskId: 'task' }],
    },
    select: { id: true },
  })
  expect(updateMany).not.toHaveBeenCalled()
  findMany.mockResolvedValue([{ id: 'worker' }])
  expect(
    await replaceTaskWorkers(
      tx,
      'tenant',
      'run',
      'parent',
      'task',
      ['worker'],
      2n
    )
  ).toBe(true)
  expect(updateMany).toHaveBeenCalledTimes(2)
  expect(updateMany).toHaveBeenLastCalledWith({
    where: {
      tenantId: 'tenant',
      parentExecutionId: 'parent',
      id: { in: ['worker'] },
      // A worker already linked to this task is not written again.
      OR: [{ taskId: null }, { taskId: { not: 'task' } }],
    },
    data: { taskId: 'task', updatedAt: 2n },
  })
})

it.each([
  [[], null],
  [['completed', 'completed'], 'completed'],
  [['completed', 'running'], 'running'],
  [['completed', 'queued'], 'queued'],
  [['completed', 'failed'], 'failed'],
  [['completed', 'interrupted'], 'interrupted'],
  [['completed', 'cancelled'], 'cancelled'],
  [['completed', 'canceled'], 'canceled'],
  [['queued', 'failed'], 'queued'],
] as const)('rolls up %j as %s', (statuses, expected) => {
  const workers = statuses.map((status, index) => ({
    id: `worker-${index}`,
    status,
    assignedIssueId: 'issue',
    stepId: 'step',
    briefId: 'brief',
  }))
  expect(serializeTaskWorkers(workers, 'parent-issue').workerStatus).toBe(
    expected
  )
})

it('links direct child executions across Runs and diagnoses invalid workers', async () => {
  const findMany = vi
    .fn()
    .mockResolvedValueOnce([{ id: 'cross-run-child' }])
    .mockResolvedValueOnce([
      { id: 'sibling', parentExecutionId: 'other-parent', taskId: null },
      { id: 'taken', parentExecutionId: 'parent', taskId: 'other-task' },
    ])
  const updateMany = vi.fn().mockResolvedValue({ count: 1 })
  const tx = {
    execution: { findMany, updateMany },
  } as unknown as Parameters<typeof replaceTaskWorkers>[0]

  expect(
    await replaceTaskWorkers(
      tx,
      'tenant',
      'parent-run',
      'parent',
      'task',
      ['cross-run-child'],
      5n
    )
  ).toBe(true)
  expect(
    await diagnoseInvalidTaskWorkers(tx, 'tenant', 'parent', 'task', [
      'missing',
      'sibling',
      'taken',
    ])
  ).toBe(
    'missing was not found in this organization; sibling is not a direct child of this session; taken is already linked to another task.'
  )
})

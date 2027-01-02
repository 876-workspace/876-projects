import { beforeEach, expect, it, vi } from 'vitest'
const tx = vi.hoisted(() => ({
  run: { findFirst: vi.fn() },
  $queryRaw: vi.fn(),
  brief: { findFirst: vi.fn() },
  execution: { findFirst: vi.fn(), create: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({ prisma: {} }))

import { createExecution } from '../delivery.repository.js'

const input = {
  tenantId: 'tenant_1',
  runId: 'run_1',
  briefId: 'brief_1',
  stepId: null,
  parentExecutionId: 'exec_parent',
  delegationDepth: 1,
  personUserId: null,
  sourceRef: null,
  harnessKey: 'opencode',
  harnessSessionId: null,
  harnessVersion: null,
  role: 'implementer',
  routeKey: null,
  modelKey: null,
  rawModelIdentifier: null,
  reasoningEffort: null,
  rawReasoningEffort: null,
  status: 'running',
  startedAt: 1n,
  createdAt: 1n,
  updatedAt: 1n,
}

beforeEach(() => {
  vi.resetAllMocks()
  tx.run.findFirst.mockResolvedValue({
    issueId: 'issue_1',
    status: 'implementing',
  })
  tx.$queryRaw.mockResolvedValue([{ id: 'locked' }])
  tx.brief.findFirst.mockResolvedValue(null)
})

it('deduplicates only the exact open native attempt after locking the Run', async () => {
  const winner = { id: 'exec_winner' }
  tx.execution.findFirst.mockResolvedValue(winner)
  const afterCreate = vi.fn()
  const result = await createExecution(
    {
      ...input,
      id: 'exec_loser',
      nativeRef: 'opencode:thread',
      reuseNativeBriefAttempt: true,
      afterCreate,
    },
    tx as never
  )
  expect(result).toBe(winner)
  expect(tx.execution.findFirst).toHaveBeenCalledWith({
    where: {
      tenantId: 'tenant_1',
      runId: 'run_1',
      briefId: 'brief_1',
      parentExecutionId: 'exec_parent',
      nativeRef: 'opencode:thread',
      finishedAt: null,
      sessionOutcome: null,
      status: { in: ['queued', 'running'] },
    },
  })
  expect(tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
    tx.execution.findFirst.mock.invocationCallOrder[0]!
  )
  expect(tx.execution.create).not.toHaveBeenCalled()
  expect(afterCreate).not.toHaveBeenCalled()
})

it('still creates another attempt for a different native conversation', async () => {
  tx.execution.findFirst.mockResolvedValue(null)
  tx.execution.create.mockResolvedValue({ id: 'different' })
  const result = await createExecution(
    {
      ...input,
      id: 'different',
      nativeRef: 'opencode:different',
      reuseNativeBriefAttempt: true,
    },
    tx as never
  )
  expect(result).toEqual({ id: 'different' })
  expect(tx.execution.create).toHaveBeenCalledOnce()
})

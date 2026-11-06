import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  execution: { findFirst: vi.fn() },
  phaseNote: { findFirst: vi.fn(), create: vi.fn() },
  runTask: { findMany: vi.fn() },
}))
vi.mock('../../db/index.js', () => ({ prisma: db }))
vi.mock('../../platform/logger.js', () => ({
  getLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }),
}))

import {
  buildEndCheckpoint,
  END_CHECKPOINT_NOTICE,
  recordEndCheckpoint,
  recordEndCheckpointSafely,
} from './plan-phases.checkpoint.js'

function execution(overrides: Record<string, unknown> = {}) {
  return {
    id: 'exec_1',
    status: 'failed',
    finishedAt: 100n,
    sessionOutcome: null,
    terminationReason: 'usage-limit: weekly cap reached',
    reportSummary: 'Half of the migration is written.',
    runtimeConfiguration: { changedPaths: ['a.ts', 'b.ts'] },
    brief: { phaseId: 'pphase_1' },
    run: { issueId: 'iss_1', workingBranch: 'feat/x', headRevision: 'abc123' },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.phaseNote.findFirst.mockResolvedValue(null)
  db.phaseNote.create.mockResolvedValue({})
  db.runTask.findMany.mockResolvedValue([
    { title: 'Write schema', status: 'completed' },
    { title: 'Write repo', status: 'in-progress' },
    { title: 'Write tests', status: 'todo' },
  ])
})

describe('end checkpoint content', () => {
  it('lists reason, tasks, paths, summary, branch and the notice', () => {
    const body = buildEndCheckpoint({
      terminationReason: 'usage-limit: weekly cap reached',
      status: 'failed',
      reportSummary: 'Partial work.',
      tasks: [
        { title: 'Write schema', status: 'completed' },
        { title: 'Write repo', status: 'in-progress' },
        { title: 'Write tests', status: 'todo' },
      ],
      changedPaths: ['a.ts'],
      workingBranch: 'feat/x',
      headRevision: 'abc123',
    })
    expect(body).toContain('usage-limit')
    expect(body).toContain('weekly cap reached')
    expect(body).toContain('Done (1): Write schema')
    expect(body).toContain('In progress (1): Write repo')
    expect(body).toContain('Not started (1): Write tests')
    expect(body).toContain('- a.ts')
    expect(body).toContain('Partial work.')
    expect(body).toContain('feat/x')
    expect(body).toContain('abc123')
    expect(body.endsWith(END_CHECKPOINT_NOTICE)).toBe(true)
  })

  it('caps titles at 15 and paths at 20 with a count', () => {
    const tasks = Array.from({ length: 30 }, (_, i) => ({
      title: `T${i}`,
      status: 'todo',
    }))
    const body = buildEndCheckpoint({
      terminationReason: null,
      status: 'killed',
      reportSummary: null,
      tasks,
      changedPaths: Array.from({ length: 25 }, (_, i) => `p${i}.ts`),
      workingBranch: null,
      headRevision: null,
    })
    expect(body).toContain('T14')
    expect(body).not.toContain('T15;')
    expect(body).toContain('and 15 more')
    expect(body).toContain('Changed paths (25)')
    expect(body).toContain('- p19.ts')
    expect(body).not.toContain('- p20.ts')
    expect(body).toContain('and 5 more')
    expect(body).not.toContain('Working branch')
  })
})

describe('recordEndCheckpoint', () => {
  it('appends an execution-authored checkpoint without a user', async () => {
    db.execution.findFirst.mockResolvedValue(execution())
    expect(await recordEndCheckpoint('ten', 'exec_1')).toEqual({
      recorded: true,
    })
    const data = db.phaseNote.create.mock.calls[0][0].data
    expect(data).toMatchObject({
      tenantId: 'ten',
      phaseId: 'pphase_1',
      kind: 'checkpoint',
      authorExecutionId: 'exec_1',
      authorUserId: null,
    })
    expect(data.bodyMarkdown).toContain('usage-limit')
  })

  it('is idempotent, including after a worker-written checkpoint', async () => {
    db.execution.findFirst.mockResolvedValue(execution())
    db.phaseNote.findFirst.mockResolvedValue({ id: 'pnote_worker' })
    expect(await recordEndCheckpoint('ten', 'exec_1')).toEqual({
      recorded: false,
    })
    expect(db.phaseNote.findFirst.mock.calls[0][0].where).toMatchObject({
      kind: 'checkpoint',
      authorExecutionId: 'exec_1',
    })
    expect(db.phaseNote.create).not.toHaveBeenCalled()
  })

  it('treats a unique-violation race as already recorded', async () => {
    db.execution.findFirst.mockResolvedValue(execution())
    db.phaseNote.create.mockRejectedValue({ code: 'P2002' })
    expect(await recordEndCheckpoint('ten', 'exec_1')).toEqual({
      recorded: false,
    })
  })

  it('skips completed executions and briefs without a phase', async () => {
    db.execution.findFirst.mockResolvedValue(
      execution({ status: 'completed', sessionOutcome: 'completed' })
    )
    expect((await recordEndCheckpoint('ten', 'exec_1')).recorded).toBe(false)
    db.execution.findFirst.mockResolvedValue(
      execution({ brief: { phaseId: null } })
    )
    expect((await recordEndCheckpoint('ten', 'exec_1')).recorded).toBe(false)
    db.execution.findFirst.mockResolvedValue(execution({ brief: null }))
    expect((await recordEndCheckpoint('ten', 'exec_1')).recorded).toBe(false)
    expect(db.phaseNote.create).not.toHaveBeenCalled()
  })

  it('skips executions that are still live', async () => {
    db.execution.findFirst.mockResolvedValue(
      execution({ status: 'running', finishedAt: null })
    )
    expect((await recordEndCheckpoint('ten', 'exec_1')).recorded).toBe(false)
  })

  it('never throws from the safe wrapper and continues with later ids', async () => {
    db.execution.findFirst
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce(execution({ id: 'exec_2' }))
    await expect(
      recordEndCheckpointSafely('ten', ['exec_1', 'exec_2'])
    ).resolves.toBeUndefined()
    expect(db.phaseNote.create).toHaveBeenCalledTimes(1)
  })
})

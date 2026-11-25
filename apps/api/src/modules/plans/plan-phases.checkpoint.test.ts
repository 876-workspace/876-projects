import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  execution: { findFirst: vi.fn() },
  phaseNote: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  runTask: { findMany: vi.fn() },
  verification: { findMany: vi.fn() },
  repositoryChange: { findMany: vi.fn() },
  executionReport: { findFirst: vi.fn() },
}))
vi.mock('../../db/index.js', () => ({ prisma: db }))
vi.mock('../../platform/logger.js', () => ({
  getLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn() }),
}))

import {
  buildContinuationNote,
  END_CHECKPOINT_NOTICE,
  recordEndCheckpoint,
  recordEndCheckpointSafely,
  recordRecoveryContinuationNoteSafely,
} from './plan-phases.checkpoint.js'

function execution(overrides: Record<string, unknown> = {}) {
  return {
    id: 'exec_1',
    briefId: 'impbrf_1',
    briefRevisionId: 'impbrfr_2',
    status: 'failed',
    finishedAt: 100n,
    sessionOutcome: null,
    terminationReason: 'usage-limit: weekly cap reached',
    reportSummary: 'Half of the migration is written.',
    sessionStage: 'implementing',
    sessionActivityText: 'Running schema validation',
    runtimeConfiguration: { changedPaths: ['a.ts', 'b.ts'] },
    brief: { id: 'impbrf_1', phaseId: 'pphase_1', currentRevision: 2 },
    briefRevision: { id: 'impbrfr_2', revision: 2 },
    run: { issueId: 'iss_1', workingBranch: 'feat/x', headRevision: 'abc123' },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  db.phaseNote.findFirst.mockResolvedValue(null)
  db.phaseNote.create.mockResolvedValue({})
  db.phaseNote.update.mockResolvedValue({})
  db.runTask.findMany.mockResolvedValue([
    { title: 'Write schema', status: 'completed' },
    { title: 'Write repo', status: 'in-progress' },
    { title: 'Write tests', status: 'todo' },
  ])
  db.verification.findMany.mockResolvedValue([
    { name: 'pnpm test', status: 'passed', summary: '12 passed' },
  ])
  db.repositoryChange.findMany.mockResolvedValue([])
  db.executionReport.findFirst.mockResolvedValue(null)
})

describe('end continuation note content', () => {
  it('lists done, left, changed files, checks, where it stopped, and notice', () => {
    const body = buildContinuationNote({
      terminationReason: 'usage-limit: weekly cap reached',
      status: 'failed',
      reportSummary: 'Partial work.',
      tasks: [
        { title: 'Write schema', status: 'completed' },
        { title: 'Write repo', status: 'in-progress' },
        { title: 'Write tests', status: 'todo' },
      ],
      changedPaths: ['a.ts'],
      checks: [{ name: 'vitest', status: 'passed', summary: '4 passed' }],
      workingBranch: 'feat/x',
      headRevision: 'abc123',
      sessionStage: 'verifying',
      sessionActivityText: 'Running unit tests',
    })
    expect(body).toContain('### Done')
    expect(body).toContain('Completed (1): Write schema')
    expect(body).toContain('### Left')
    expect(body).toContain('In progress (1): Write repo')
    expect(body).toContain('Not started (1): Write tests')
    expect(body).toContain('### Changed files')
    expect(body).toContain('- a.ts')
    expect(body).toContain('### Checks')
    expect(body).toContain('[passed] vitest: 4 passed')
    expect(body).toContain('### Where it stopped')
    expect(body).toContain('usage-limit')
    expect(body).toContain('weekly cap reached')
    expect(body).toContain('feat/x')
    expect(body).toContain('abc123')
    expect(body.endsWith(END_CHECKPOINT_NOTICE)).toBe(true)
  })

  it('caps titles at 15 and paths at 20 with a count', () => {
    const tasks = Array.from({ length: 30 }, (_, i) => ({
      title: `T${i}`,
      status: 'todo',
    }))
    const body = buildContinuationNote({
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
    expect(body).toContain('### Changed files')
    expect(body).toContain('- p19.ts')
    expect(body).not.toContain('- p20.ts')
    expect(body).toContain('and 5 more')
    expect(body).not.toContain('Working branch')
  })
})

describe('recordEndCheckpoint', () => {
  it('appends an execution-authored continuation note with briefId, revision, and checks', async () => {
    db.execution.findFirst.mockResolvedValue(execution())
    expect(await recordEndCheckpoint('ten', 'exec_1')).toEqual({
      recorded: true,
    })
    const data = db.phaseNote.create.mock.calls[0][0].data
    expect(data).toMatchObject({
      tenantId: 'ten',
      phaseId: 'pphase_1',
      briefId: 'impbrf_1',
      briefRevisionId: 'impbrfr_2',
      briefRevision: 2,
      kind: 'continuation',
      authorExecutionId: 'exec_1',
      authorUserId: null,
    })
    expect(data.bodyMarkdown).toContain('### Done')
    expect(data.bodyMarkdown).toContain('### Left')
    expect(data.bodyMarkdown).toContain('### Changed files')
    expect(data.bodyMarkdown).toContain('### Checks')
    expect(data.bodyMarkdown).toContain('[passed] pnpm test: 12 passed')
    expect(data.bodyMarkdown).toContain('### Where it stopped')
  })

  it('records continuation note for a brief without a phaseId', async () => {
    db.execution.findFirst.mockResolvedValue(
      execution({ brief: { id: 'impbrf_1', phaseId: null, currentRevision: 1 } })
    )
    expect(await recordEndCheckpoint('ten', 'exec_1')).toEqual({
      recorded: true,
    })
    expect(db.phaseNote.create.mock.calls[0][0].data).toMatchObject({
      briefId: 'impbrf_1',
      phaseId: null,
      kind: 'continuation',
    })
  })

  it('fills continuation note from a recovery report when the worker could not', async () => {
    db.execution.findFirst.mockResolvedValue(
      execution({
        terminationReason: null,
        runtimeConfiguration: null,
      })
    )
    db.verification.findMany.mockResolvedValue([])
    await recordRecoveryContinuationNoteSafely('ten', 'exec_1', {
      summary: 'Worker exited with code 137 (OOM).',
      bodyMarkdown: [
        '## Exit',
        'Process killed by SIGKILL (OOM).',
        '',
        '## Changes',
        '- `apps/api/src/changed.ts`',
        '',
        '## Checks',
        'No checks observed by recovery.',
      ].join('\n'),
    })
    expect(db.phaseNote.create).toHaveBeenCalledTimes(1)
    const body = db.phaseNote.create.mock.calls[0][0].data.bodyMarkdown
    expect(body).toContain('apps/api/src/changed.ts')
    expect(body).toContain('No checks observed by recovery.')
    expect(body).toContain('SIGKILL')
  })

  it('keeps every line of a multi-line recovery section', async () => {
    db.execution.findFirst.mockResolvedValue(
      execution({
        terminationReason: null,
        runtimeConfiguration: null,
        sessionActivityText: null,
      })
    )
    db.verification.findMany.mockResolvedValue([])
    await recordRecoveryContinuationNoteSafely('ten', 'exec_1', {
      summary: null,
      bodyMarkdown: [
        '## Exit',
        'Process killed by SIGKILL.',
        'The host ran out of memory while linking.',
        '',
        '## Changes',
        '- `a/first.ts`',
        '- `b/second.ts`',
        '- `c/third.ts`',
        '',
        '## Checks',
        'Typecheck was not run.',
        'Unit tests were not run.',
        '',
        '## Last activity',
        'Editing b/second.ts',
        'Then running the linker',
      ].join('\n'),
    })
    const body = db.phaseNote.create.mock.calls[0][0].data.bodyMarkdown
    expect(body).toContain('The host ran out of memory while linking.')
    expect(body).toContain('- a/first.ts')
    expect(body).toContain('- b/second.ts')
    expect(body).toContain('- c/third.ts')
    expect(body).toContain('Unit tests were not run.')
    expect(body).toContain('Then running the linker')
  })

  it('never writes a recovery continuation note for a live or completed Execution', async () => {
    const recovery = { summary: 'Recovered.', bodyMarkdown: '## Exit\nKilled.' }
    db.execution.findFirst.mockResolvedValue(
      execution({ status: 'running', finishedAt: null })
    )
    expect(
      (await recordEndCheckpoint('ten', 'exec_1', { recoveryReport: recovery }))
        .recorded
    ).toBe(false)
    db.execution.findFirst.mockResolvedValue(
      execution({ status: 'completed', sessionOutcome: 'completed' })
    )
    expect(
      (await recordEndCheckpoint('ten', 'exec_1', { recoveryReport: recovery }))
        .recorded
    ).toBe(false)
    expect(db.phaseNote.create).not.toHaveBeenCalled()
    expect(db.phaseNote.update).not.toHaveBeenCalled()
  })

  it('is idempotent and never overwrites a worker-written continuation or checkpoint note', async () => {
    db.execution.findFirst.mockResolvedValue(execution())
    db.phaseNote.findFirst.mockResolvedValue({ id: 'pnote_worker' })
    expect(await recordEndCheckpoint('ten', 'exec_1')).toEqual({
      recorded: false,
    })
    expect(db.phaseNote.findFirst.mock.calls[0][0].where).toMatchObject({
      kind: { in: ['continuation', 'checkpoint'] },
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

  it('skips completed executions and executions without brief or phase', async () => {
    db.execution.findFirst.mockResolvedValue(
      execution({ status: 'completed', sessionOutcome: 'completed' })
    )
    expect((await recordEndCheckpoint('ten', 'exec_1')).recorded).toBe(false)
    db.execution.findFirst.mockResolvedValue(
      execution({ briefId: null, brief: null })
    )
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

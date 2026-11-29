import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  groupBy: vi.fn(),
  transaction: vi.fn(),
  txPlanFindFirst: vi.fn(),
  txRunFindFirst: vi.fn(),
  txPlanPhaseCreate: vi.fn(),
  txPlanPhaseUpdate: vi.fn(),
  txPlanPhaseIssueDeleteMany: vi.fn(),
  txPlanPhaseIssueCreateMany: vi.fn(),
  txPhaseNoteCreate: vi.fn(),
  txPhaseNoteFindFirst: vi.fn(),
  txPhaseNoteUpdateMany: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    brief: { groupBy: mocks.groupBy },
    $transaction: mocks.transaction,
  },
}))

import {
  countBriefsByPhase,
  createNote,
  createPhase,
  replacePhaseIssues,
  resolveBlockerNote,
  updatePhase,
} from './plan-phases.repository.js'

function mockTx() {
  return {
    plan: { findFirst: mocks.txPlanFindFirst },
    run: { findFirst: mocks.txRunFindFirst },
    planPhase: {
      create: mocks.txPlanPhaseCreate,
      update: mocks.txPlanPhaseUpdate,
    },
    planPhaseIssue: {
      deleteMany: mocks.txPlanPhaseIssueDeleteMany,
      createMany: mocks.txPlanPhaseIssueCreateMany,
    },
    phaseNote: {
      create: mocks.txPhaseNoteCreate,
      findFirst: mocks.txPhaseNoteFindFirst,
      updateMany: mocks.txPhaseNoteUpdateMany,
    },
  }
}

describe('countBriefsByPhase', () => {
  it('groups Brief counts by Phase within the tenant', async () => {
    mocks.groupBy.mockResolvedValue([
      { phaseId: 'p1', status: 'completed', _count: { _all: 2 } },
      { phaseId: 'p1', status: 'running', _count: { _all: 1 } },
      { phaseId: 'p2', status: 'failed', _count: { _all: 3 } },
      { phaseId: null, status: 'ready', _count: { _all: 9 } },
    ])
    const counts = await countBriefsByPhase('ten_1', ['p1', 'p2'])
    expect(mocks.groupBy).toHaveBeenCalledWith({
      by: ['phaseId', 'status'],
      where: { tenantId: 'ten_1', phaseId: { in: ['p1', 'p2'] } },
      _count: { _all: true },
    })
    expect(counts.get('p1')).toEqual([
      { status: 'completed', count: 2 },
      { status: 'running', count: 1 },
    ])
    expect(counts.get('p2')).toEqual([{ status: 'failed', count: 3 }])
  })

  it('does not query without Phases', async () => {
    mocks.groupBy.mockClear()
    expect((await countBriefsByPhase('ten_1', [])).size).toBe(0)
    expect(mocks.groupBy).not.toHaveBeenCalled()
  })
})

describe('N04: transactional plan mutability checks on phase and note writes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.transaction.mockImplementation(
      async (fn: (tx: ReturnType<typeof mockTx>) => unknown) => fn(mockTx())
    )
    mocks.txPlanFindFirst.mockResolvedValue({ status: 'active' })
    mocks.txRunFindFirst.mockResolvedValue(null)
    mocks.txPlanPhaseCreate.mockResolvedValue({ id: 'pphase_1', issues: [] })
    mocks.txPlanPhaseUpdate.mockResolvedValue({ id: 'pphase_1', issues: [] })
    mocks.txPhaseNoteCreate.mockResolvedValue({ id: 'pnote_1' })
  })

  it('refuses createPhase, updatePhase, replacePhaseIssues, createNote, and resolveBlockerNote inside $transaction when a completed Run pins the Plan with no open Run (N04 & S8)', async () => {
    mocks.txRunFindFirst.mockImplementation(
      async (args: { where?: { status?: unknown } }) =>
        args.where?.status === 'completed' ? { id: 'imprun_done' } : null
    )
    mocks.txPhaseNoteFindFirst.mockResolvedValue({
      id: 'pnote_blocker',
      kind: 'blocker',
      resolvedAt: null,
    })

    const created = await createPhase({
      id: 'pphase_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      planId: 'plan_1',
      number: 1,
      title: 'Blocked',
      objectiveMarkdown: '',
      status: 'planned',
      position: 1,
      createdByUserId: null,
      createdByExecutionId: null,
      issueIds: ['iss_1'],
      createdAt: 10n,
    })
    expect(created).toEqual({ status: 'completed-run' })
    expect(mocks.txPlanPhaseCreate).not.toHaveBeenCalled()

    const updated = await updatePhase('ten_1', 'plan_1', 'pphase_1', {
      title: 'Blocked',
      updatedAt: 20n,
    })
    expect(updated).toEqual({ status: 'completed-run' })
    expect(mocks.txPlanPhaseUpdate).not.toHaveBeenCalled()

    const replaced = await replacePhaseIssues(
      'ten_1',
      'plan_1',
      'pphase_1',
      ['iss_1'],
      30n
    )
    expect(replaced).toEqual({ status: 'completed-run' })
    expect(mocks.txPlanPhaseIssueDeleteMany).not.toHaveBeenCalled()
    expect(mocks.txPlanPhaseIssueCreateMany).not.toHaveBeenCalled()
    expect(mocks.txPlanPhaseUpdate).not.toHaveBeenCalled()

    const noted = await createNote({
      id: 'pnote_1',
      tenantId: 'ten_1',
      planId: 'plan_1',
      phaseId: 'pphase_1',
      kind: 'checkpoint',
      bodyMarkdown: 'Blocked',
      issueId: null,
      authorExecutionId: null,
      authorUserId: null,
      createdAt: 40n,
    })
    expect(noted).toEqual({ status: 'completed-run' })
    expect(mocks.txPhaseNoteCreate).not.toHaveBeenCalled()

    const resolved = await resolveBlockerNote({
      tenantId: 'ten_1',
      planId: 'plan_1',
      phaseId: 'pphase_1',
      noteId: 'pnote_blocker',
      at: 50n,
    })
    expect(resolved).toBe('completed-run')
    expect(mocks.txPhaseNoteUpdateMany).not.toHaveBeenCalled()
    expect(mocks.transaction).toHaveBeenCalledTimes(5)
  })

  it('allows phase writes and blocker resolution when Run 1 is completed and Run 2 is still open (Orchestrator finding 1)', async () => {
    mocks.txPlanFindFirst.mockResolvedValue({ status: 'active' })
    mocks.txRunFindFirst.mockImplementation(
      async (args: { where?: { status?: unknown } }) =>
        args.where?.status === 'completed'
          ? { id: 'imprun_done_1' }
          : { id: 'imprun_open_2' }
    )
    mocks.txPhaseNoteFindFirst.mockResolvedValue({
      id: 'pnote_blocker',
      kind: 'blocker',
      resolvedAt: null,
    })
    mocks.txPhaseNoteUpdateMany.mockResolvedValue({ count: 1 })

    const updated = await updatePhase('ten_1', 'plan_1', 'pphase_1', {
      title: 'Still open via Run 2',
      updatedAt: 25n,
    })
    expect(updated).toEqual({
      status: 'ok',
      row: { id: 'pphase_1', issues: [] },
    })

    const resolved = await resolveBlockerNote({
      tenantId: 'ten_1',
      planId: 'plan_1',
      phaseId: 'pphase_1',
      noteId: 'pnote_blocker',
      at: 50n,
    })
    expect(resolved).toBe('resolved')
    expect(mocks.txPhaseNoteUpdateMany).toHaveBeenCalledTimes(1)
  })

  it('refuses writes inside $transaction when the Plan status itself is completed and allows writes when mutable', async () => {
    mocks.txPlanFindFirst.mockResolvedValue({ status: 'completed' })
    expect(
      await updatePhase('ten_1', 'plan_1', 'pphase_1', {
        title: 'Blocked',
        updatedAt: 20n,
      })
    ).toEqual({ status: 'completed-run' })
    expect(mocks.txPlanPhaseUpdate).not.toHaveBeenCalled()

    mocks.txPlanFindFirst.mockResolvedValue({ status: 'active' })
    mocks.txRunFindFirst.mockResolvedValue(null)
    const okRes = await updatePhase('ten_1', 'plan_1', 'pphase_1', {
      title: 'Allowed',
      updatedAt: 25n,
    })
    expect(okRes).toEqual({
      status: 'ok',
      row: { id: 'pphase_1', issues: [] },
    })
    expect(mocks.txPlanPhaseUpdate).toHaveBeenCalledTimes(1)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  complete: vi.fn(),
  tasks: [] as { id: string; status: string; taskClass?: string | null }[],
  briefs: [] as { id: string; status: string }[],
}))

vi.mock('../delivery.repository.js', () => ({
  withRunCompletionWrite: async (
    _tenantId: string,
    _runId: string,
    work: (store: unknown) => Promise<unknown>
  ) =>
    work({
      run: { id: 'run_1', status: 'verifying', issueId: 'iss_1' },
      issue: { status: 'in_progress' },
      hasLiveRuntime: async () => false,
      hasCompetingRun: async () => false,
      issueTransaction: {},
      interruptionEligible: async () => true,
      state: async () => ({
        run: { id: 'run_1', status: 'verifying' },
        steps: [],
        checks: [],
        criteria: [],
        executions: [],
        reports: [],
        taskAttempts: mocks.tasks,
        briefs: mocks.briefs,
        reconciliation: { performed: true },
      }),
      complete: mocks.complete,
    }),
  retrieveRun: vi.fn(),
  retrieveExecution: async () => ({
    id: 'agex_root',
    runId: 'run_1',
    parentExecutionId: null,
    role: 'orchestrator',
  }),
  retrieveRunFinalization: vi.fn(),
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'ten_1' }, error: null }),
  resolveRun: async () => ({
    data: { id: 'run_1', status: 'verifying', issueId: 'iss_1' },
    error: null,
  }),
  assertRunMutable: () => null,
}))
vi.mock('../../issues/index.js', () => ({
  transitionForDelivery: async () => ({
    data: { status: 'done' },
    error: null,
  }),
}))
vi.mock('../delivery.serializers.js', () => ({
  serializeRun: (row: unknown) => row,
}))
vi.mock('../delivery.status-cascade.js', () => ({
  cascadeRunCompletedSafely: vi.fn(),
}))

const { completeRun } = await import('../delivery.finalization-service.js')

const open = (id: string, status = 'pending') => ({ id, status })

describe('finishing a Run whose workers left tasks open', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.complete.mockResolvedValue({ id: 'run_1', result: 'completed' })
    mocks.tasks = [
      open('t1'),
      open('t2', 'in-progress'),
      open('t3', 'completed'),
    ]
    mocks.briefs = []
  })

  it('lists open Briefs and completes by hand only with a reason (PROJ-266)', async () => {
    mocks.tasks = []
    mocks.briefs = [{ id: 'brief_1', status: 'ready' }]
    const body = {
      result: 'completed' as const,
      completionSummary: 'Done.',
    }

    const refused = await completeRun('org_1', 'run_1', body, 'user_1')
    expect(refused.error?.blockers).toEqual([
      expect.objectContaining({ kind: 'briefs', ids: ['brief_1'] }),
    ])
    expect(mocks.complete).not.toHaveBeenCalled()

    const merged = await completeRun(
      'org_1',
      'run_1',
      body,
      null,
      false,
      undefined,
      true,
      null,
      { preserveRoot: false }
    )
    expect(merged.error).toBeNull()
    expect(mocks.complete.mock.calls[0]![1].completionSummary).toContain(
      'unfinished Briefs (brief_1): Delivery confirmed by the merged pull request.'
    )
    mocks.complete.mockClear()

    const accepted = await completeRun(
      'org_1',
      'run_1',
      { ...body, openBriefsReason: 'Moved to another plan.' },
      'user_1'
    )
    expect(accepted.error).toBeNull()
    expect(mocks.complete.mock.calls[0]![1].completionSummary).toBe(
      'Done.\n\nCompleted with unfinished Briefs (brief_1): Moved to another plan.'
    )
  })

  it('closes them as canceled and records them as unfinished for a server-side finalization', async () => {
    const result = await completeRun(
      'org_1',
      'run_1',
      { result: 'completed', completionSummary: 'Merged.' },
      null,
      false,
      undefined,
      true
    )
    expect(result.error).toBeNull()
    const patch = mocks.complete.mock.calls[0]![1] as {
      taskResolutions: { taskId: string; status: string; reason?: string }[]
      unresolvedWorkSnapshot: { tasks: { id: string }[] }
    }
    expect(
      patch.taskResolutions.map((item) => [item.taskId, item.status])
    ).toEqual([
      ['t1', 'canceled'],
      ['t2', 'canceled'],
    ])
    expect(patch.taskResolutions[0]!.reason).toMatch(/left open/i)
    expect(patch.unresolvedWorkSnapshot.tasks.map((task) => task.id)).toEqual([
      't1',
      't2',
    ])
  })

  it('leaves a skipped to-do as it is and keeps it in the record of unfinished work', async () => {
    mocks.tasks = [open('t1', 'skipped'), open('t2', 'completed')]
    const result = await completeRun(
      'org_1',
      'run_1',
      { result: 'completed', completionSummary: 'Done.' },
      'user_1'
    )
    expect(result.error).toBeNull()
    expect(mocks.complete.mock.calls[0]![1]).toMatchObject({
      taskResolutions: [],
      unresolvedWorkSnapshot: { tasks: [{ id: 't1', status: 'skipped' }] },
    })
  })

  it('closes a skipped correction as canceled, like a pending one', async () => {
    mocks.tasks = [{ ...open('t1', 'skipped'), taskClass: 'correction' }]
    const result = await completeRun(
      'org_1',
      'run_1',
      { result: 'completed', completionSummary: 'Done.' },
      'user_1'
    )
    expect(result.error).toBeNull()
    expect(mocks.complete.mock.calls[0]![1]).toMatchObject({
      taskResolutions: [{ taskId: 't1', status: 'canceled' }],
      unresolvedWorkSnapshot: { tasks: [{ id: 't1', status: 'skipped' }] },
    })
  })

  it('still blocks an agent finalization that did not ask for it', async () => {
    const result = await completeRun('org_1', 'run_1', {
      result: 'completed',
      completionSummary: 'Done.',
      finalizingExecutionId: 'agex_root',
    })
    expect(result.error?.code).toBe('projects/completion-blocked')
    expect(mocks.complete).not.toHaveBeenCalled()
  })
})

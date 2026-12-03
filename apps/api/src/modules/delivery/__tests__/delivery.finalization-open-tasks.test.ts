import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  complete: vi.fn(),
  tasks: [] as { id: string; status: string; taskClass?: string | null }[],
  openPlanWork: { briefs: [] as { id: string }[], phases: [] as { id: string }[] },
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
        openPlanWork: mocks.openPlanWork,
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
vi.mock('../delivery.serializers.js', () => ({ serializeRun: (row: unknown) => row }))
vi.mock('../delivery.status-cascade.js', () => ({
  cascadeRunCompletedSafely: vi.fn(),
}))

const { completeRun } = await import('../delivery.finalization-service.js')

const open = (id: string, status = 'pending') => ({ id, status })

describe('finishing a Run whose workers left tasks open', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.complete.mockResolvedValue({ id: 'run_1', result: 'completed' })
    mocks.tasks = [open('t1'), open('t2', 'in-progress'), open('t3', 'completed')]
    mocks.openPlanWork = { briefs: [], phases: [] }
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
    expect(patch.taskResolutions.map((item) => [item.taskId, item.status])).toEqual([
      ['t1', 'canceled'],
      ['t2', 'canceled'],
    ])
    expect(patch.taskResolutions[0]!.reason).toMatch(/left open/i)
    expect(patch.unresolvedWorkSnapshot.tasks.map((task) => task.id)).toEqual([
      't1',
      't2',
    ])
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

  it('blocks successful finalization until the Briefs and phases are terminal', async () => {
    mocks.tasks = []
    mocks.openPlanWork = {
      briefs: [{ id: 'ready_brief' }, { id: 'running_brief' }],
      phases: [{ id: 'planned_phase' }],
    }

    const result = await completeRun(
      'org_1',
      'run_1',
      { result: 'completed', completionSummary: 'Merged.' },
      'usr_1'
    )

    expect(result.error).toMatchObject({
      code: 'projects/completion-blocked',
      blockers: [
        { kind: 'briefs', ids: ['ready_brief', 'running_brief'] },
        { kind: 'phases', ids: ['planned_phase'] },
      ],
    })
    expect(mocks.complete).not.toHaveBeenCalled()
  })

  it('records an interrupted Run with open Briefs as canceled', async () => {
    mocks.tasks = []
    mocks.openPlanWork.briefs = [{ id: 'ready_brief' }]
    mocks.complete.mockResolvedValue({
      id: 'run_1',
      status: 'canceled',
      result: 'interrupted',
    })

    const result = await completeRun(
      'org_1',
      'run_1',
      { result: 'interrupted', completionSummary: 'Runtime stopped.' },
      'usr_1'
    )

    expect(result.data).toMatchObject({ status: 'canceled', result: 'interrupted' })
    expect(mocks.complete).toHaveBeenCalledWith(
      expect.any(BigInt),
      expect.objectContaining({ terminalStatus: 'canceled' })
    )
  })
})

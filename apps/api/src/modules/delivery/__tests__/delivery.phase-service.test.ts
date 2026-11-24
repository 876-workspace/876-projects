import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  retrievePlanPhase: vi.fn(),
  retrievePlanScope: vi.fn(),
  createDecision: vi.fn(),
  listBriefsByPhase: vi.fn(),
  retrieveExecution: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
}))

vi.mock('../delivery.repository.js', () => ({
  retrievePlanPhase: mocks.retrievePlanPhase,
  retrievePlanScope: mocks.retrievePlanScope,
  createDecision: mocks.createDecision,
  listBriefsByPhase: mocks.listBriefsByPhase,
  retrieveExecution: mocks.retrieveExecution,
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
}))

import {
  assertDecisionScope,
  resolveDecisionScope,
} from '../delivery.decision-scope.js'
import {
  createScopedDecision,
  listPhaseBriefs,
  selectCurrentBrief,
} from '../delivery.phase-service.js'

const decisionBody = {
  title: 'Use phases',
  kind: 'decision' as const,
  bodyMarkdown: 'Phases are plan-owned.',
}

function brief(
  id: string,
  runId: string,
  createdAt: number,
  options: { status?: string; parentBriefId?: string | null } = {}
) {
  return {
    id,
    tenantId: 'ten_1',
    runId,
    phaseId: 'pphase_1',
    stepId: null,
    key: id,
    title: id,
    bodyMarkdown: '',
    objective: null,
    parentBriefId: options.parentBriefId ?? null,
    parentSections: [],
    currentRevision: 1,
    issuedAt: null,
    closedAt: null,
    authorExecutionId: null,
    authorUserId: null,
    status: options.status ?? 'dispatched',
    scopePaths: [],
    forbiddenPaths: [],
    recommendedCapability: null,
    position: 0,
    createdAt: BigInt(createdAt),
    updatedAt: BigInt(createdAt),
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.retrievePlanPhase.mockResolvedValue({
    id: 'pphase_1',
    planId: 'plan_1',
    projectId: 'prj_1',
  })
  mocks.retrievePlanScope.mockResolvedValue({
    id: 'plan_1',
    projectId: 'prj_1',
  })
  mocks.createDecision.mockImplementation(async (params: object) => ({
    ...params,
    createdByUserId: null,
  }))
})

describe('decision scope', () => {
  it('requires a run, plan or phase', () => {
    expect(assertDecisionScope({})?.code).toBe('projects/invalid-request')
    expect(
      assertDecisionScope({ runId: null, planId: null, phaseId: null })
    ).not.toBeNull()
    expect(assertDecisionScope({ runId: 'run_1' })).toBeNull()
    expect(assertDecisionScope({ planId: 'plan_1' })).toBeNull()
    expect(assertDecisionScope({ phaseId: 'pphase_1' })).toBeNull()
  })

  it('derives the plan from the phase and rejects a mismatching plan', async () => {
    const derived = await resolveDecisionScope('ten_1', { phaseId: 'pphase_1' })
    expect(derived.data).toEqual({
      runId: null,
      planId: 'plan_1',
      phaseId: 'pphase_1',
    })
    const mismatch = await resolveDecisionScope('ten_1', {
      phaseId: 'pphase_1',
      planId: 'plan_other',
    })
    expect(mismatch.error?.code).toBe('projects/invalid-request')
  })

  it('keeps run-scoped decisions unchanged and checks the run project', async () => {
    const plain = await resolveDecisionScope('ten_1', {
      runId: 'run_1',
      runProjectId: 'prj_1',
    })
    expect(plain.data).toEqual({ runId: 'run_1', planId: null, phaseId: null })
    const foreign = await resolveDecisionScope('ten_1', {
      runId: 'run_1',
      runProjectId: 'prj_2',
      planId: 'plan_1',
    })
    expect(foreign.error?.code).toBe('projects/invalid-request')
  })

  it('creates a plan-scoped decision without a run', async () => {
    const result = await createScopedDecision(
      'org',
      { planId: 'plan_1' },
      decisionBody
    )
    expect(result.error).toBeNull()
    expect(mocks.createDecision).toHaveBeenCalledWith(
      expect.objectContaining({ runId: null, planId: 'plan_1', phaseId: null })
    )
    expect(result.data).toMatchObject({ runId: null, planId: 'plan_1' })
  })

  it('refuses an execution from another project', async () => {
    mocks.retrieveExecution.mockResolvedValue({ id: 'exe_1', runId: 'run_9' })
    mocks.resolveRun.mockResolvedValue({
      data: { id: 'run_9', projectId: 'prj_2' },
      error: null,
    })
    const result = await createScopedDecision(
      'org',
      { phaseId: 'pphase_1' },
      { ...decisionBody, executionId: 'exe_1' }
    )
    expect(result.error?.code).toBe('projects/execution-not-found')
    expect(mocks.createDecision).not.toHaveBeenCalled()
  })

  it('reports an unknown phase', async () => {
    mocks.retrievePlanPhase.mockResolvedValue(null)
    const result = await createScopedDecision(
      'org',
      { phaseId: 'missing' },
      decisionBody
    )
    expect(result.error?.code).toBe('projects/plan-phase-not-found')
  })
})

describe('current phase brief', () => {
  it('is the newest top-level brief across runs, ignoring child briefs', () => {
    const current = selectCurrentBrief([
      brief('b_run1_child', 'run_1', 100, { parentBriefId: 'b_run1' }),
      brief('b_run1', 'run_1', 200),
      brief('b_run2', 'run_2', 300),
      brief('b_run2_child', 'run_2', 400, { parentBriefId: 'b_run2' }),
    ])
    expect(current?.id).toBe('b_run2')
  })

  it('is null when every brief is a child brief', () => {
    expect(
      selectCurrentBrief([
        brief('b', 'run_1', 1, { parentBriefId: 'b_parent' }),
      ])
    ).toBeNull()
  })

  it('lists all briefs, or only the current one', async () => {
    mocks.listBriefsByPhase.mockResolvedValue([
      brief('b_run2', 'run_2', 300),
      brief('b_run1', 'run_1', 200),
    ])
    const all = await listPhaseBriefs('org', 'pphase_1')
    expect(all.data?.map((b) => b.id)).toEqual(['b_run2', 'b_run1'])
    const current = await listPhaseBriefs('org', 'pphase_1', { current: true })
    expect(current.data?.map((b) => b.id)).toEqual(['b_run2'])
    expect(current.data?.[0]?.phaseId).toBe('pphase_1')
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Takeover regression (D06): worker A stops on a usage limit, and a retry
 * attempt in a NEW Run continues the SAME phase Brief (with optional child
 * splits), reading everything it needs back from stored records (Decision,
 * checkpoint note, A's attempt, current phase root Brief).
 */

type Row = Record<string, unknown> & { id: string }
const store = vi.hoisted(() => ({
  briefs: [] as Row[],
  activeBriefs: [] as Row[],
  decisions: [] as Row[],
  notes: [] as Row[],
  executions: [] as Row[],
  coordinators: [] as Row[],
}))

const phase = {
  id: 'pphase_1',
  tenantId: 'ten_1',
  planId: 'plan_1',
  projectId: 'prj_1',
  number: 1,
  title: 'Persistence layer',
  objectiveMarkdown: 'Ship the storage layer.',
  status: 'active',
  issues: [{ issueId: 'iss_1' }],
}

vi.mock('../delivery.takeover-repository.js', () => ({
  retrievePlan: async () => ({
    id: 'plan_1',
    projectId: 'prj_1',
    title: 'Storage plan',
    summary: 'Move storage to the new layer.',
  }),
  retrievePhase: async () => phase,
  listPlanPhases: async () => [phase],
  listIssueSummaries: async () => [
    { id: 'iss_1', identifier: 'P-1', title: 'Storage issue' },
  ],
  listPhaseNotes: async (_t: string, phaseId: string, limit: number) =>
    store.notes
      .filter((n) => n.phaseId === phaseId)
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
      .slice(0, limit),
  latestPhaseCheckpoint: async (_t: string, phaseId: string) =>
    store.notes
      .filter((n) => n.phaseId === phaseId && n.kind === 'checkpoint')
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))[0] ?? null,
  listApplicableDecisions: async (
    _t: string,
    scope: { runId: string | null; planId: string; phaseId: string }
  ) =>
    store.decisions.filter(
      (d) =>
        d.status !== 'superseded' &&
        (d.runId === scope.runId ||
          d.phaseId === scope.phaseId ||
          (d.planId === scope.planId && !d.phaseId && !d.runId))
    ),
  listPhaseDecisions: async () =>
    store.decisions
      .filter((d) => d.status !== 'superseded' && d.phaseId === phase.id)
      .map((d) => ({ ...d, number: null, references: [] })),
  listPlanDecisions: async (_t: string, scope: { planId: string }) =>
    store.decisions.filter(
      (d) =>
        d.runId === null &&
        d.planId === scope.planId &&
        d.status !== 'superseded'
    ),
  listPhaseExecutions: async (_t: string, phaseIds: string[], limit: number) =>
    store.executions
      .filter((e) => phaseIds.includes(e.briefPhaseId as string))
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
      .slice(0, limit)
      .map((e) => ({
        ...e,
        brief: { id: e.briefId, title: e.briefTitle, phaseId: e.briefPhaseId },
      })),
  listUnacceptedExecutions: async () => [],
  listPhaseBriefHeads: async () => store.briefs,
  listCoordinators: async () =>
    [...store.coordinators].sort(
      (a, b) => Number(b.startedAt) - Number(a.startedAt)
    ),
  claimCoordinator: async (params: Row & { now: bigint }) => {
    for (const row of store.coordinators)
      if (row.endedAt === null) row.endedAt = params.now
    const { now, ...rest } = params
    store.coordinators.push({ ...rest, startedAt: now, endedAt: null })
  },
  retrieveExecutionScope: async (_t: string, id: string) =>
    store.executions.find((e) => e.id === id)
      ? { id, run: { projectId: 'prj_1' } }
      : null,
}))
vi.mock('../../software/index.js', () => ({
  softwareModuleEnabled: async () => false,
  listRunChanges: async () => [],
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'ten_1' }),
}))
vi.mock('../delivery.service.js', () => ({
  requireDeliveryEnabled: async () => null,
  resolveEnabledTenant: async () => ({ data: { id: 'ten_1' }, error: null }),
  resolveRun: async (_t: string, runId: string) => ({
    data: {
      id: runId,
      issueId: 'issue',
      title: runId,
      number: 2,
      status: 'planning',
      strategy: 'delegated',
      targets: [],
    },
    error: null,
  }),
}))
vi.mock('../../issues/index.js', () => ({
  retrieve: async () => ({
    data: { id: 'issue', identifier: 'P-1', title: 'Issue', description: 'D' },
    error: null,
  }),
}))
vi.mock('../../comments/index.js', () => ({
  list: async () => ({ data: { items: [] }, error: null }),
}))
vi.mock('../delivery.report-repository.js', () => ({
  latestFinalReportForBrief: async () => null,
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveBrief: async (_t: string, id: string) =>
    store.briefs.find((b) => b.id === id) ?? null,
  listStepsByRun: async () => [],
  listBriefsByRun: async () => [],
  listDecisionsByRun: async () => [],
  listDependenciesByRun: async () => [],
  listCriteriaByIssue: async () => [],
  listActiveProjectBriefs: async () => store.activeBriefs ?? [],
  listProjectBriefParentEdges: async () =>
    (store.activeBriefs ?? []).map((b) => ({
      id: b.id,
      parentBriefId: (b.parentBriefId as string | null) ?? null,
    })),
  listChecksByRun: async () => [],
  listBriefAttemptSummaries: async () => [],
  listBriefRevisions: async () => [],
  retrieveBriefRevision: async () => null,
  listBriefNotes: async () => [],
  listResumeNotes: async () => [],
  listBriefExecutions: async () => [],
  retrieveLatestReport: async () => null,
  listReferencesToTarget: async () => [],
  listDecisionsByScope: async () => [],
  retrieveDecision: async (_t: string, id: string) =>
    store.decisions.find((d) => d.id === id) ?? null,
}))
vi.mock('../../preferences/index.js', () => ({
  agentPreferences: async () => ({ data: [], error: null }),
}))
vi.mock('../../releases/release-intelligence.repository.js', () => ({
  findAdoptionUpgradeNotes: async () => [],
}))
vi.mock('../delivery.serializers.js', () => ({
  serializeBrief: (row: unknown) => row,
  serializeRun: (row: unknown) => row,
  serializeRunStep: (row: unknown) => row,
  serializeDecision: (row: unknown) => row,
  serializeRunDependency: (row: unknown) => row,
  serializeAcceptanceCriterion: (row: unknown) => row,
  serializeVerification: (row: unknown) => row,
}))

const { getBriefContext } = await import('../delivery.context-service.js')
const { getWorkContext, claimPlanCoordinator } =
  await import('../delivery.work-context-service.js')

function brief(
  id: string,
  runId: string,
  createdAt: number,
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    runId,
    phaseId: 'pphase_1',
    kind: 'implementation',
    key: id,
    title: `Brief ${id}`,
    bodyMarkdown: 'Build it',
    status: 'ready',
    stepId: null,
    scopePaths: [],
    forbiddenPaths: [],
    recommendedCapability: null,
    position: 0,
    currentRevision: 1,
    createdAt: BigInt(createdAt),
    ...extra,
  }
}

function decision(
  id: string,
  status: string,
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    title: `Decision ${id}`,
    kind: 'decision',
    status,
    runId: null,
    planId: 'plan_1',
    phaseId: 'pphase_1',
    bodyMarkdown: `Rule ${id}`,
    createdAt: 1n,
    ...extra,
  }
}

beforeEach(() => {
  store.briefs = [
    brief('brief_child', 'run_a', 100, {
      status: 'failed',
      parentBriefId: 'brief_b',
    }),
    brief('brief_b', 'run_b', 200, { parentBriefId: null }),
  ]
  store.decisions = [
    decision('dec_proposed', 'proposed', { id: 'dec_proposed', createdAt: 5n }),
    decision('dec_binding', 'accepted', { id: 'dec_binding', createdAt: 1n }),
    decision('dec_old', 'superseded', { id: 'dec_old' }),
    decision('dec_other_run', 'accepted', {
      id: 'dec_other_run',
      runId: 'run_other',
      phaseId: null,
      planId: null,
    }),
  ]
  store.notes = [
    {
      id: 'note_cp',
      phaseId: 'pphase_1',
      kind: 'checkpoint',
      bodyMarkdown: 'Schema done; next: repository layer.',
      authorExecutionId: 'exec_a',
      authorUserId: null,
      createdAt: 10n,
    },
    ...Array.from({ length: 12 }, (_, i) => ({
      id: `note_${i}`,
      phaseId: 'pphase_1',
      kind: 'progress',
      bodyMarkdown: `step ${i}`,
      authorExecutionId: 'exec_a',
      authorUserId: null,
      createdAt: BigInt(20 + i),
    })),
  ]
  store.executions = [
    {
      id: 'exec_a',
      runId: 'run_a',
      briefId: 'brief_a',
      briefTitle: 'Brief brief_a',
      briefPhaseId: 'pphase_1',
      role: 'implementer',
      harnessKey: 'codex',
      status: 'quota-exhausted',
      sessionTitle: 'Worker A',
      sessionOutcome: 'blocked',
      terminationReason: 'usage-limit',
      reportSummary: 'Hit the usage limit after the schema.',
      accepted: false,
      startedAt: 50n,
      finishedAt: 90n,
      createdAt: 50n,
    },
  ]
  store.coordinators = []
})

describe('takeover after a usage limit', () => {
  it('says which Decisions of a phase are open questions', async () => {
    store.decisions = [
      decision('dec_question', 'proposed', {
        id: 'dec_question',
        kind: 'open-question',
      }),
      decision('dec_prefixed', 'proposed', {
        id: 'dec_prefixed',
        title: 'OPEN: which store',
      }),
      decision('dec_proposed', 'proposed', { id: 'dec_proposed' }),
      decision('dec_answered', 'accepted', {
        id: 'dec_answered',
        kind: 'open-question',
      }),
    ]
    const result = await getWorkContext('org', { planId: 'plan_1' })
    expect(
      result.data!.phases[0]!.decisions.map((d) => [d.id, d.open])
    ).toEqual([
      ['dec_question', true],
      ['dec_prefixed', true],
      ['dec_proposed', false],
      ['dec_answered', false],
    ])
  })

  it('gives the successor Brief the decision, checkpoint and earlier attempt', async () => {
    const result = await getBriefContext('org', 'brief_b')
    expect(result.error).toBeNull()
    const section = result.data!.phase!
    expect(section.number).toBe(1)
    expect(section.issues).toEqual([
      { id: 'iss_1', identifier: 'P-1', title: 'Storage issue' },
    ])
    expect(section.decisions.map((d) => d.id)).toEqual([
      'dec_binding',
      'dec_proposed',
    ])
    expect(section.decisions[0]).toMatchObject({ binding: true })
    expect(section.notes).toHaveLength(11)
    expect(section.notes[0]!.id).toBe('note_11')
    expect(section.notes.some((n) => n.kind === 'checkpoint')).toBe(true)
    expect(section.attempts).toEqual([
      expect.objectContaining({
        executionId: 'exec_a',
        harness: 'codex',
        status: 'quota-exhausted',
        endReason: 'usage-limit',
        reportSummary: 'Hit the usage limit after the schema.',
      }),
    ])
    expect(result.data!.markdown).toContain('Verify the repository state')
    expect(result.data!.markdown).toContain('Schema done')
    expect(section.progress).toEqual({
      briefs: 2,
      completed: 0,
      failed: 1,
      open: 1,
    })
  })

  it('computes phase progress counts for completed, failed, running and canceled Briefs', async () => {
    store.briefs = [
      brief('brief_completed', 'run_1', 100, { status: 'completed' }),
      brief('brief_failed', 'run_1', 200, { status: 'failed' }),
      brief('brief_running', 'run_1', 300, { status: 'running' }),
      brief('brief_canceled', 'run_1', 400, { status: 'canceled' }),
    ]
    const result = await getBriefContext('org', 'brief_running')
    expect(result.error).toBeNull()
    expect(result.data!.phase!.progress).toEqual({
      briefs: 4,
      completed: 1,
      failed: 1,
      open: 1,
    })
  })

  it("shows the successor's Brief as the phase's current one and the coordinator", async () => {
    const before = await getWorkContext('org', { planId: 'plan_1' })
    expect(before.data!.phases[0]).toMatchObject({
      currentBrief: { id: 'brief_b', runId: 'run_b' },
      sessions: [
        { executionId: 'exec_a', status: 'quota-exhausted', live: false },
      ],
    })
    expect(before.data!.phases[0]!.overlaps).toEqual([])
    expect(before.data!.decisions.map((d) => d.id)).toEqual([
      'dec_binding',
      'dec_proposed',
    ])
    expect(before.data!.coordinator.current).toBeNull()

    const first = await claimPlanCoordinator('org', 'plan_1', {
      executionId: 'exec_a',
      reason: 'Starting',
    })
    expect(first.data!.current?.executionId).toBe('exec_a')
    store.executions.push({
      ...store.executions[0]!,
      id: 'exec_b',
      briefId: 'brief_b',
    })
    const second = await claimPlanCoordinator('org', 'plan_1', {
      executionId: 'exec_b',
      reason: 'Taking over after usage limit',
    })
    expect(second.data!.current?.executionId).toBe('exec_b')
    expect(second.data!.recentChanges).toHaveLength(2)
    expect(
      second.data!.recentChanges.filter((c) => c.endedAt === null)
    ).toHaveLength(1)
  })

  it('excludes sibling and grandchild Briefs from work-context overlap warnings while warning on unrelated Briefs (Item 18)', async () => {
    store.activeBriefs = [
      {
        id: 'brief_b',
        key: '05-root',
        title: 'Root',
        status: 'running',
        closedAt: null,
        phaseId: 'pphase_1',
        parentBriefId: null,
        scopePaths: ['apps/api/src/modules/delivery'],
        forbiddenPaths: [],
        phase: { number: 1 },
      },
      {
        id: 'brief_child_1',
        key: '05a-child',
        title: 'Child 1',
        status: 'running',
        closedAt: null,
        phaseId: 'pphase_1',
        parentBriefId: 'brief_b',
        scopePaths: ['apps/api/src/modules/delivery'],
        forbiddenPaths: [],
        phase: { number: 1 },
      },
      {
        id: 'brief_grandchild',
        key: '05a1-grandchild',
        title: 'Grandchild',
        status: 'running',
        closedAt: null,
        phaseId: 'pphase_1',
        parentBriefId: 'brief_child_1',
        scopePaths: ['apps/api/src/modules/delivery'],
        forbiddenPaths: [],
        phase: { number: 1 },
      },
      {
        id: 'brief_unrelated',
        key: '06-unrelated',
        title: 'Unrelated',
        status: 'running',
        closedAt: null,
        phaseId: 'phase_2',
        parentBriefId: null,
        scopePaths: ['apps/api/src/modules/delivery/delivery.plan-service.ts'],
        forbiddenPaths: [],
        phase: { number: 2 },
      },
    ]
    try {
      const ctx = await getWorkContext('org', { planId: 'plan_1' })
      expect(ctx.error).toBeNull()
      expect(ctx.data!.phases[0]!.overlaps.map((w) => w.briefId)).toEqual([
        'brief_unrelated',
      ])
    } finally {
      store.activeBriefs = []
    }
  })
})

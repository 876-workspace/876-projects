import { beforeEach, describe, expect, it, vi } from 'vitest'

type MockRun = {
  id: string
  tenantId: string
  projectId: string
  issueId: string
  planId: string | null
  status: string
  result: string | null
  startedAt: bigint | null
  updatedAt: bigint
}

type MockRunStep = {
  id: string
  tenantId: string
  runId: string
  status: string
  finishedAt: bigint | null
  updatedAt: bigint
}

type MockPlan = {
  id: string
  tenantId: string
  projectId: string
  status: string | null
  updatedAt: bigint
}

type MockPlanAssociation = {
  tenantId: string
  planId: string
  targetType: string
  targetId: string
}

type MockPlanPhase = {
  id: string
  tenantId: string
  planId: string
  status: string
  updatedAt: bigint
}

type MockBrief = {
  id: string
  tenantId: string
  runId: string
  stepId: string | null
  phaseId: string | null
  status: string
  closedAt: bigint | null
  updatedAt: bigint
}

type MockExecution = {
  id: string
  tenantId: string
  runId: string
  briefId: string | null
  reportResult: string | null
  reports: Array<{ status: string; result: string | null }>
}

type MockDecision = {
  id: string
  tenantId: string
  runId: string | null
  planId: string | null
  phaseId: string | null
  stepId: string | null
  status: string
}

type MockGoal = {
  id: string
  tenantId: string
  projectId: string
  status: string
  completedAt: bigint | null
  deletedAt: bigint | null
  updatedAt: bigint
}

type MockIssue = {
  id: string
  tenantId: string
  projectId: string | null
  goalId: string | null
  status: string
  category: string
  deletedAt: bigint | null
}

type MockStore = {
  tenants: Map<string, { id: string; organizationId: string }>
  runs: Map<string, MockRun>
  steps: Map<string, MockRunStep>
  plans: Map<string, MockPlan>
  planAssociations: MockPlanAssociation[]
  phases: Map<string, MockPlanPhase>
  briefs: Map<string, MockBrief>
  executions: Map<string, MockExecution>
  decisions: Map<string, MockDecision>
  goals: Map<string, MockGoal>
  issues: Map<string, MockIssue>
  deliveryEvents: Array<Record<string, unknown>>
  activityEvents: Array<Record<string, unknown>>
  goalEvents: Array<Record<string, unknown>>
}

const mocks = vi.hoisted(() => {
  const store: MockStore = {
    tenants: new Map(),
    runs: new Map(),
    steps: new Map(),
    plans: new Map(),
    planAssociations: [],
    phases: new Map(),
    briefs: new Map(),
    executions: new Map(),
    decisions: new Map(),
    goals: new Map(),
    issues: new Map(),
    deliveryEvents: [],
    activityEvents: [],
    goalEvents: [],
  }

  const matchesIn = (value: string | null, cond: unknown): boolean => {
    if (cond === undefined) return true
    if (typeof cond === 'string') return value === cond
    if (
      cond &&
      typeof cond === 'object' &&
      'in' in cond &&
      Array.isArray((cond as { in: unknown[] }).in)
    ) {
      return value !== null && (cond as { in: string[] }).in.includes(value)
    }
    if (
      cond &&
      typeof cond === 'object' &&
      'not' in cond &&
      (cond as { not: unknown }).not === null
    ) {
      return value !== null
    }
    return false
  }

  const client = {
    tenant: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return store.tenants.get(where.id) ?? null
      }),
    },
    run: {
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id: string } }) => {
          const row = store.runs.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          return { ...row }
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; planId?: string }
        }) => {
          return [...store.runs.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.planId === undefined || row.planId === where.planId)
            )
            .map((row) => ({ ...row }))
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<MockRun>
        }) => {
          const existing = store.runs.get(where.id)
          if (!existing) throw new Error(`run ${where.id} not found`)
          const updated = { ...existing, ...data }
          store.runs.set(where.id, updated)
          return { ...updated }
        }
      ),
    },
    runStep: {
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id: string } }) => {
          const row = store.steps.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          const run = store.runs.get(row.runId)
          if (!run) return null
          return { ...row, run: { ...run } }
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<MockRunStep>
        }) => {
          const existing = store.steps.get(where.id)
          if (!existing) throw new Error(`step ${where.id} not found`)
          const updated = { ...existing, ...data }
          store.steps.set(where.id, updated)
          return { ...updated }
        }
      ),
    },
    plan: {
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id: string } }) => {
          const row = store.plans.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          return { ...row }
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; id?: { in: string[] }; status?: string }
        }) => {
          return [...store.plans.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                matchesIn(row.id, where.id) &&
                (where.status === undefined || row.status === where.status)
            )
            .map((row) => ({ ...row }))
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<MockPlan>
        }) => {
          const existing = store.plans.get(where.id)
          if (!existing) throw new Error(`plan ${where.id} not found`)
          const updated = { ...existing, ...data }
          store.plans.set(where.id, updated)
          return { ...updated }
        }
      ),
    },
    planAssociation: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string
            OR?: Array<{ targetType: string; targetId: string }>
          }
        }) => {
          return store.planAssociations.filter(
            (row) =>
              row.tenantId === where.tenantId &&
              (!where.OR ||
                where.OR.some(
                  (clause) =>
                    row.targetType === clause.targetType &&
                    row.targetId === clause.targetId
                ))
          )
        }
      ),
    },
    planPhase: {
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id: string } }) => {
          const row = store.phases.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          return { ...row }
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; planId?: { in: string[] } }
        }) => {
          return [...store.phases.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                matchesIn(row.planId, where.planId)
            )
            .map((row) => ({ ...row }))
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<MockPlanPhase>
        }) => {
          const existing = store.phases.get(where.id)
          if (!existing) throw new Error(`phase ${where.id} not found`)
          const updated = { ...existing, ...data }
          store.phases.set(where.id, updated)
          return { ...updated }
        }
      ),
    },
    brief: {
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id: string } }) => {
          const row = store.briefs.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          return { ...row }
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; stepId?: string; phaseId?: string }
        }) => {
          return [...store.briefs.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.stepId === undefined || row.stepId === where.stepId) &&
                (where.phaseId === undefined || row.phaseId === where.phaseId)
            )
            .map((row) => ({ ...row }))
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<MockBrief>
        }) => {
          const existing = store.briefs.get(where.id)
          if (!existing) throw new Error(`brief ${where.id} not found`)
          const updated = { ...existing, ...data }
          store.briefs.set(where.id, updated)
          return { ...updated }
        }
      ),
    },
    execution: {
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id: string } }) => {
          const row = store.executions.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          return { ...row }
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; briefId?: string }
        }) => {
          return [...store.executions.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.briefId === undefined || row.briefId === where.briefId)
            )
            .map((row) => ({
              ...row,
              reports: row.reports.filter((report) => report.status === 'final'),
            }))
        }
      ),
      count: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string
            runId?: string
            briefId?: { not: null } | string
          }
        }) => {
          return [...store.executions.values()].filter(
            (row) =>
              row.tenantId === where.tenantId &&
              (where.runId === undefined || row.runId === where.runId) &&
              matchesIn(row.briefId, where.briefId)
          ).length
        }
      ),
    },
    decision: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string
            status?: string
            OR?: Array<{
              runId?: string
              planId?: { in: string[] }
              phaseId?: { in: string[] }
            }>
          }
        }) => {
          return [...store.decisions.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.status === undefined || row.status === where.status) &&
                (!where.OR ||
                  where.OR.some(
                    (clause) =>
                      (clause.runId !== undefined &&
                        row.runId === clause.runId) ||
                      (clause.planId !== undefined &&
                        matchesIn(row.planId, clause.planId)) ||
                      (clause.phaseId !== undefined &&
                        matchesIn(row.phaseId, clause.phaseId))
                  ))
            )
            .map((row) => ({ ...row }))
        }
      ),
    },
    goal: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; id: string; deletedAt?: null }
        }) => {
          const row = store.goals.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          if (where.deletedAt === null && row.deletedAt !== null) return null
          return { ...row }
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<MockGoal>
        }) => {
          const existing = store.goals.get(where.id)
          if (!existing) throw new Error(`goal ${where.id} not found`)
          const updated = { ...existing, ...data }
          store.goals.set(where.id, updated)
          return { ...updated }
        }
      ),
    },
    issue: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; id: string; deletedAt?: null }
        }) => {
          const row = store.issues.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          if (where.deletedAt === null && row.deletedAt !== null) return null
          return {
            ...row,
            workflowState: { category: row.category },
          }
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; goalId?: string; deletedAt?: null }
        }) => {
          return [...store.issues.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.goalId === undefined || row.goalId === where.goalId) &&
                (where.deletedAt !== null || row.deletedAt === null)
            )
            .map((row) => ({
              ...row,
              workflowState: { category: row.category },
            }))
        }
      ),
    },
    deliveryEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        store.deliveryEvents.push(data)
        return data
      }),
    },
    activityEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        store.activityEvents.push(data)
        return data
      }),
    },
    goalEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        store.goalEvents.push(data)
        return data
      }),
    },
    $transaction: vi.fn(async <T>(cb: (tx: unknown) => Promise<T>) =>
      cb(client)
    ),
  }

  return {
    store,
    prisma: client,
    updateDecision: vi.fn(),
    transitionForDelivery: vi.fn(),
    createIssueTransaction: vi.fn((tx: unknown) => ({ transactionClient: tx })),
    appendOutboxEvent: vi.fn(),
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../delivery.plan-service.js', () => ({
  updateDecision: mocks.updateDecision,
}))
vi.mock('../../issues/index.js', () => ({
  transitionForDelivery: mocks.transitionForDelivery,
  createIssueTransaction: mocks.createIssueTransaction,
}))
vi.mock('../../automation/index.js', () => ({
  appendOutboxEvent: mocks.appendOutboxEvent,
}))

const cascade = await import('../delivery.status-cascade.js')

const TENANT_ID = 'prjten_1'
const ORG_ID = 'org_1'
const PROJECT_ID = 'prj_1'
const T0 = 1700000000n

function resetStore() {
  mocks.store.tenants.clear()
  mocks.store.runs.clear()
  mocks.store.steps.clear()
  mocks.store.plans.clear()
  mocks.store.planAssociations.length = 0
  mocks.store.phases.clear()
  mocks.store.briefs.clear()
  mocks.store.executions.clear()
  mocks.store.decisions.clear()
  mocks.store.goals.clear()
  mocks.store.issues.clear()
  mocks.store.deliveryEvents.length = 0
  mocks.store.activityEvents.length = 0
  mocks.store.goalEvents.length = 0
  mocks.store.tenants.set(TENANT_ID, { id: TENANT_ID, organizationId: ORG_ID })
}

function seedRun(overrides: Partial<MockRun> = {}): MockRun {
  const row: MockRun = {
    id: 'imprun_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    issueId: 'iss_1',
    planId: null,
    status: 'proposed',
    result: null,
    startedAt: null,
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.runs.set(row.id, row)
  return row
}

function seedStep(overrides: Partial<MockRunStep> = {}): MockRunStep {
  const row: MockRunStep = {
    id: 'impstp_1',
    tenantId: TENANT_ID,
    runId: 'imprun_1',
    status: 'planned',
    finishedAt: null,
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.steps.set(row.id, row)
  return row
}

function seedPlan(overrides: Partial<MockPlan> = {}): MockPlan {
  const row: MockPlan = {
    id: 'wpg_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    status: 'draft',
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.plans.set(row.id, row)
  return row
}

function seedPhase(overrides: Partial<MockPlanPhase> = {}): MockPlanPhase {
  const row: MockPlanPhase = {
    id: 'pphase_1',
    tenantId: TENANT_ID,
    planId: 'wpg_1',
    status: 'planned',
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.phases.set(row.id, row)
  return row
}

function seedBrief(overrides: Partial<MockBrief> = {}): MockBrief {
  const row: MockBrief = {
    id: 'impbrf_1',
    tenantId: TENANT_ID,
    runId: 'imprun_1',
    stepId: null,
    phaseId: null,
    status: 'ready',
    closedAt: null,
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.briefs.set(row.id, row)
  return row
}

function seedExecution(overrides: Partial<MockExecution> = {}): MockExecution {
  const row: MockExecution = {
    id: 'agex_1',
    tenantId: TENANT_ID,
    runId: 'imprun_1',
    briefId: 'impbrf_1',
    reportResult: null,
    reports: [],
    ...overrides,
  }
  mocks.store.executions.set(row.id, row)
  return row
}

function seedDecision(overrides: Partial<MockDecision> = {}): MockDecision {
  const row: MockDecision = {
    id: 'impdec_1',
    tenantId: TENANT_ID,
    runId: 'imprun_1',
    planId: null,
    phaseId: null,
    stepId: null,
    status: 'proposed',
    ...overrides,
  }
  mocks.store.decisions.set(row.id, row)
  return row
}

function seedGoal(overrides: Partial<MockGoal> = {}): MockGoal {
  const row: MockGoal = {
    id: 'ms_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    status: 'open',
    completedAt: null,
    deletedAt: null,
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.goals.set(row.id, row)
  return row
}

function seedIssue(overrides: Partial<MockIssue> = {}): MockIssue {
  const row: MockIssue = {
    id: 'iss_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    goalId: null,
    status: 'in-progress',
    category: 'started',
    deletedAt: null,
    ...overrides,
  }
  mocks.store.issues.set(row.id, row)
  return row
}

beforeEach(() => {
  vi.clearAllMocks()
  resetStore()

  mocks.updateDecision.mockImplementation(
    async (
      _orgId: string,
      decisionId: string,
      body: { status?: string }
    ) => {
      const existing = mocks.store.decisions.get(decisionId)
      if (!existing) return { data: null, error: { code: 'not-found' } }
      const nextStatus = body.status ?? existing.status
      existing.status = nextStatus
      if (existing.runId !== null && nextStatus === 'accepted') {
        mocks.store.deliveryEvents.push({
          eventType: 'decision.accepted',
          subjectType: 'decision',
          subjectId: existing.id,
          runId: existing.runId,
          actorType: 'system',
        })
      }
      return { data: { id: existing.id, status: existing.status }, error: null }
    }
  )

  mocks.transitionForDelivery.mockImplementation(
    async (_orgId: string, issueId: string, category: 'started' | 'completed') => {
      const issue = mocks.store.issues.get(issueId)
      if (!issue) return { data: null, error: { code: 'not-found' } }
      if (
        category === 'completed' &&
        (issue.category === 'completed' || issue.category === 'canceled')
      ) {
        return { data: { id: issue.id, status: issue.status }, error: null }
      }
      issue.status = category === 'completed' ? 'done' : 'in-progress'
      issue.category = category
      return { data: { id: issue.id, status: issue.status }, error: null }
    }
  )

  mocks.appendOutboxEvent.mockResolvedValue(undefined)
})

describe('pure status cascade helpers', () => {
  it('computes Brief completion quorum ignoring superseded Briefs', () => {
    expect(cascade.shouldCompleteFromBriefs([])).toBe(false)
    expect(cascade.shouldCompleteFromBriefs([{ status: 'superseded' }])).toBe(
      false
    )
    expect(
      cascade.shouldCompleteFromBriefs([
        { status: 'completed' },
        { status: 'ready' },
      ])
    ).toBe(false)
    expect(
      cascade.shouldCompleteFromBriefs([
        { status: 'failed' },
        { status: 'failed' },
      ])
    ).toBe(false)
    expect(
      cascade.shouldCompleteFromBriefs([
        { status: 'completed' },
        { status: 'failed' },
      ])
    ).toBe(true)
    expect(
      cascade.shouldCompleteFromBriefs([
        { status: 'completed' },
        { status: 'superseded' },
      ])
    ).toBe(true)
  })

  it('plans valid Run implementation hops via canTransitionRun', () => {
    expect(cascade.planRunImplementationHops('proposed')).toEqual([
      'planning',
      'ready',
      'implementing',
    ])
    expect(cascade.planRunImplementationHops('planning')).toEqual([
      'ready',
      'implementing',
    ])
    expect(cascade.planRunImplementationHops('ready')).toEqual(['implementing'])
    expect(cascade.planRunImplementationHops('implementing')).toEqual([])
    expect(cascade.planRunImplementationHops('verifying')).toEqual([])
    expect(cascade.planRunImplementationHops('blocked')).toEqual([])
    expect(cascade.planRunImplementationHops('completed')).toEqual([])
  })

  it('derives Goal transitions per D03', () => {
    expect(cascade.deriveNextGoalStatus('open', [])).toBeNull()
    expect(cascade.deriveNextGoalStatus('open', ['canceled'])).toBeNull()
    expect(cascade.deriveNextGoalStatus('open', ['completed', 'canceled'])).toBe(
      'completed'
    )
    expect(cascade.deriveNextGoalStatus('open', ['completed', 'started'])).toBeNull()
    expect(
      cascade.deriveNextGoalStatus('completed', ['completed', 'unstarted'])
    ).toBe('open')
    expect(
      cascade.deriveNextGoalStatus('completed', ['completed', 'canceled'])
    ).toBeNull()
    expect(cascade.deriveNextGoalStatus('canceled', ['completed'])).toBeNull()
    expect(cascade.deriveNextGoalStatus('canceled', ['started'])).toBeNull()
  })
})

describe('Rule 1: Execution report final -> Brief', () => {
  it('marks Brief completed with closedAt on final completed report and cascades Step & PlanPhase', async () => {
    seedRun({ status: 'implementing' })
    seedPlan({ status: 'active' })
    seedStep({ id: 'impstp_1', status: 'planned' })
    seedPhase({ id: 'pphase_1', status: 'planned' })
    seedBrief({
      id: 'impbrf_1',
      stepId: 'impstp_1',
      phaseId: 'pphase_1',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_1',
      briefId: 'impbrf_1',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    const res = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_1',
      'completed'
    )

    expect(res).toEqual({
      briefUpdated: true,
      briefStatus: 'completed',
      stepUpdated: true,
      phaseUpdated: true,
    })
    const brief = mocks.store.briefs.get('impbrf_1')!
    expect(brief.status).toBe('completed')
    expect(brief.closedAt).not.toBeNull()
    expect(mocks.store.steps.get('impstp_1')!.status).toBe('completed')
    expect(mocks.store.steps.get('impstp_1')!.finishedAt).not.toBeNull()
    expect(mocks.store.phases.get('pphase_1')!.status).toBe('done')
    expect(mocks.store.deliveryEvents).toContainEqual(
      expect.objectContaining({
        eventType: 'step.status-changed',
        subjectType: 'step',
        subjectId: 'impstp_1',
        actorType: 'system',
        metadata: { fromStatus: 'planned', toStatus: 'completed' },
      })
    )

    // Idempotent replay produces no duplicate updates or events.
    const replay = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_1',
      'completed'
    )
    expect(replay.briefUpdated).toBe(false)
    expect(replay.stepUpdated).toBe(false)
    expect(replay.phaseUpdated).toBe(false)
    expect(mocks.store.deliveryEvents).toHaveLength(1)
  })

  it('supports retry after a failed attempt: failed keeps closedAt null, retry completed finishes Brief, Step, and Phase', async () => {
    seedRun({ status: 'implementing' })
    seedPlan({ status: 'active' })
    seedStep({ id: 'impstp_1', status: 'planned' })
    seedPhase({ id: 'pphase_1', status: 'planned' })
    seedBrief({
      id: 'impbrf_1',
      stepId: 'impstp_1',
      phaseId: 'pphase_1',
      status: 'running',
    })
    seedExecution({
      id: 'agex_attempt1',
      briefId: 'impbrf_1',
      reportResult: 'failed',
      reports: [{ status: 'final', result: 'failed' }],
    })

    const failRes = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_attempt1',
      'failed'
    )
    expect(failRes).toEqual({
      briefUpdated: true,
      briefStatus: 'failed',
      stepUpdated: false,
      phaseUpdated: false,
    })
    expect(mocks.store.briefs.get('impbrf_1')!.status).toBe('failed')
    expect(mocks.store.briefs.get('impbrf_1')!.closedAt).toBeNull()
    expect(mocks.store.steps.get('impstp_1')!.status).toBe('planned')
    expect(mocks.store.phases.get('pphase_1')!.status).toBe('planned')

    // Second attempt succeeds on the same Brief.
    seedExecution({
      id: 'agex_attempt2',
      briefId: 'impbrf_1',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    const retryRes = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_attempt2',
      'completed'
    )
    expect(retryRes).toEqual({
      briefUpdated: true,
      briefStatus: 'completed',
      stepUpdated: true,
      phaseUpdated: true,
    })
    expect(mocks.store.briefs.get('impbrf_1')!.status).toBe('completed')
    expect(mocks.store.briefs.get('impbrf_1')!.closedAt).not.toBeNull()
    expect(mocks.store.steps.get('impstp_1')!.status).toBe('completed')
    expect(mocks.store.phases.get('pphase_1')!.status).toBe('done')
  })

  it('does not mark Brief failed if another attempt completed or Brief is already completed', async () => {
    seedRun({ status: 'implementing' })
    seedBrief({ id: 'impbrf_1', status: 'ready' })
    seedExecution({
      id: 'agex_ok',
      briefId: 'impbrf_1',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })
    seedExecution({
      id: 'agex_bad',
      briefId: 'impbrf_1',
      reportResult: 'blocked',
      reports: [{ status: 'final', result: 'blocked' }],
    })

    const res = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_bad',
      'blocked'
    )
    expect(res.briefUpdated).toBe(false)
    expect(mocks.store.briefs.get('impbrf_1')!.status).toBe('ready')

    // Also never regress an already completed Brief.
    mocks.store.briefs.get('impbrf_1')!.status = 'completed'
    mocks.store.executions.delete('agex_ok')
    const noRegress = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_bad',
      'failed'
    )
    expect(noRegress.briefUpdated).toBe(false)
    expect(mocks.store.briefs.get('impbrf_1')!.status).toBe('completed')
  })

  it('leaves Brief unchanged and never regresses on partial report result', async () => {
    seedRun({ status: 'implementing' })
    seedBrief({ id: 'impbrf_ready', status: 'ready' })
    seedExecution({ id: 'agex_1', briefId: 'impbrf_ready' })

    const r1 = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_1',
      'partial'
    )
    expect(r1.briefUpdated).toBe(false)
    expect(mocks.store.briefs.get('impbrf_ready')!.status).toBe('ready')

    seedBrief({ id: 'impbrf_done', status: 'completed', closedAt: T0 })
    seedExecution({ id: 'agex_2', briefId: 'impbrf_done' })
    const r2 = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_2',
      'partial'
    )
    expect(r2.briefUpdated).toBe(false)
    expect(mocks.store.briefs.get('impbrf_done')!.status).toBe('completed')
  })

  it('never modifies a superseded Brief', async () => {
    seedRun({ status: 'implementing' })
    seedBrief({ id: 'impbrf_sup', status: 'superseded', closedAt: T0 })
    seedExecution({ id: 'agex_sup', briefId: 'impbrf_sup' })

    const rCompleted = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_sup',
      'completed'
    )
    expect(rCompleted.briefUpdated).toBe(false)
    expect(mocks.store.briefs.get('impbrf_sup')!.status).toBe('superseded')

    const rFailed = await cascade.cascadeExecutionReportFinal(
      TENANT_ID,
      'agex_sup',
      'failed'
    )
    expect(rFailed.briefUpdated).toBe(false)
    expect(mocks.store.briefs.get('impbrf_sup')!.status).toBe('superseded')
  })
})

describe('Rule 2: Brief terminal -> RunStep and PlanPhase', () => {
  it('waits until every non-superseded Brief on a shared Step and PlanPhase is terminal', async () => {
    seedRun({ status: 'implementing' })
    seedPlan({ status: 'active' })
    seedStep({ id: 'impstp_shared', status: 'planned' })
    seedPhase({ id: 'pphase_shared', status: 'planned' })
    seedBrief({
      id: 'impbrf_a',
      stepId: 'impstp_shared',
      phaseId: 'pphase_shared',
      status: 'completed',
    })
    seedBrief({
      id: 'impbrf_b',
      stepId: 'impstp_shared',
      phaseId: 'pphase_shared',
      status: 'ready',
    })

    // First Brief finishes while sibling is still ready -> neither Step nor Phase completes.
    const partial = await cascade.cascadeBriefTerminal(TENANT_ID, 'impbrf_a')
    expect(partial).toEqual({ stepUpdated: false, phaseUpdated: false })
    expect(mocks.store.steps.get('impstp_shared')!.status).toBe('planned')
    expect(mocks.store.phases.get('pphase_shared')!.status).toBe('planned')

    // Second Brief completes -> both Step and Phase complete.
    mocks.store.briefs.get('impbrf_b')!.status = 'completed'
    const done = await cascade.cascadeBriefTerminal(TENANT_ID, 'impbrf_b')
    expect(done).toEqual({ stepUpdated: true, phaseUpdated: true })
    expect(mocks.store.steps.get('impstp_shared')!.status).toBe('completed')
    expect(mocks.store.phases.get('pphase_shared')!.status).toBe('done')
  })

  it('completes Step and PlanPhase when non-superseded Briefs are [completed, failed] and ignores superseded Briefs', async () => {
    seedRun({ status: 'implementing' })
    seedPlan({ status: 'active' })
    seedStep({ id: 'impstp_mix', status: 'running' })
    seedPhase({ id: 'pphase_mix', status: 'active' })
    seedBrief({
      id: 'impbrf_ok',
      stepId: 'impstp_mix',
      phaseId: 'pphase_mix',
      status: 'completed',
    })
    seedBrief({
      id: 'impbrf_fail',
      stepId: 'impstp_mix',
      phaseId: 'pphase_mix',
      status: 'failed',
    })
    seedBrief({
      id: 'impbrf_old',
      stepId: 'impstp_mix',
      phaseId: 'pphase_mix',
      status: 'superseded',
    })

    const res = await cascade.cascadeBriefTerminal(TENANT_ID, 'impbrf_fail')
    expect(res).toEqual({ stepUpdated: true, phaseUpdated: true })
    expect(mocks.store.steps.get('impstp_mix')!.status).toBe('completed')
    expect(mocks.store.phases.get('pphase_mix')!.status).toBe('done')
  })

  it('does not override manually canceled Step or PlanPhase', async () => {
    seedRun({ status: 'implementing' })
    seedPlan({ status: 'active' })
    seedStep({ id: 'impstp_can', status: 'canceled' })
    seedPhase({ id: 'pphase_can', status: 'canceled' })
    seedBrief({
      id: 'impbrf_1',
      stepId: 'impstp_can',
      phaseId: 'pphase_can',
      status: 'completed',
    })

    const res = await cascade.cascadeBriefTerminal(TENANT_ID, 'impbrf_1')
    expect(res).toEqual({ stepUpdated: false, phaseUpdated: false })
    expect(mocks.store.steps.get('impstp_can')!.status).toBe('canceled')
    expect(mocks.store.phases.get('pphase_can')!.status).toBe('canceled')
  })
})

describe('Rule 3 (D02): Implementation start -> Run + Plan + Decisions', () => {
  it('advances proposed Run through planning -> ready -> implementing, activates draft Plans, and accepts proposed Decisions via updateDecision', async () => {
    seedPlan({ id: 'wpg_pinned', status: 'draft' })
    seedPlan({ id: 'wpg_issue', status: 'draft' })
    seedPlan({ id: 'wpg_already_active', status: 'active' })
    seedPhase({ id: 'pphase_1', planId: 'wpg_pinned', status: 'planned' })
    seedRun({
      id: 'imprun_1',
      issueId: 'iss_1',
      planId: 'wpg_pinned',
      status: 'proposed',
    })
    mocks.store.planAssociations.push(
      {
        tenantId: TENANT_ID,
        planId: 'wpg_issue',
        targetType: 'issue',
        targetId: 'iss_1',
      },
      {
        tenantId: TENANT_ID,
        planId: 'wpg_already_active',
        targetType: 'issue',
        targetId: 'iss_1',
      }
    )
    seedExecution({ id: 'agex_first', runId: 'imprun_1', briefId: 'impbrf_1' })

    // Decisions across Run, Plan, Phase, plus non-proposed ones that must stay untouched.
    seedDecision({ id: 'impdec_run', runId: 'imprun_1', status: 'proposed' })
    seedDecision({
      id: 'impdec_plan',
      runId: null,
      planId: 'wpg_issue',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_phase',
      runId: null,
      planId: 'wpg_pinned',
      phaseId: 'pphase_1',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_rejected',
      runId: 'imprun_1',
      status: 'rejected',
    })
    seedDecision({
      id: 'impdec_superseded',
      runId: 'imprun_1',
      status: 'superseded',
    })

    const res = await cascade.cascadeBriefExecutionBound(
      TENANT_ID,
      'imprun_1',
      'agex_first',
      { organizationId: ORG_ID }
    )

    expect(res).toEqual({
      runStatusHops: ['planning', 'ready', 'implementing'],
      activatedPlanIds: ['wpg_pinned', 'wpg_issue'],
      acceptedDecisionIds: ['impdec_run', 'impdec_plan', 'impdec_phase'],
    })

    // Run moved to implementing with startedAt and system history for every valid hop.
    const run = mocks.store.runs.get('imprun_1')!
    expect(run.status).toBe('implementing')
    expect(run.startedAt).not.toBeNull()
    const runEvents = mocks.store.deliveryEvents.filter(
      (event) => event.eventType === 'run.status-changed'
    )
    expect(runEvents.map((event) => event.metadata)).toEqual([
      { fromStatus: 'proposed', toStatus: 'planning' },
      { fromStatus: 'planning', toStatus: 'ready' },
      { fromStatus: 'ready', toStatus: 'implementing' },
    ])
    expect(
      mocks.store.activityEvents.filter(
        (event) =>
          event.entityType === 'run' && event.eventType === 'run.status_changed'
      )
    ).toHaveLength(3)

    // Draft Plans became active with system activity events; already active Plan was untouched.
    expect(mocks.store.plans.get('wpg_pinned')!.status).toBe('active')
    expect(mocks.store.plans.get('wpg_issue')!.status).toBe('active')
    expect(mocks.store.plans.get('wpg_already_active')!.status).toBe('active')
    expect(
      mocks.store.activityEvents.filter(
        (event) =>
          event.entityType === 'plan' &&
          event.eventType === 'plan.status_changed' &&
          event.actorType === 'system'
      )
    ).toHaveLength(2)

    // Proposed Decisions went through updateDecision; rejected/superseded were untouched.
    expect(mocks.updateDecision).toHaveBeenCalledTimes(3)
    expect(mocks.updateDecision).toHaveBeenCalledWith(ORG_ID, 'impdec_run', {
      status: 'accepted',
    })
    expect(mocks.updateDecision).toHaveBeenCalledWith(ORG_ID, 'impdec_plan', {
      status: 'accepted',
    })
    expect(mocks.updateDecision).toHaveBeenCalledWith(ORG_ID, 'impdec_phase', {
      status: 'accepted',
    })
    expect(mocks.store.decisions.get('impdec_rejected')!.status).toBe(
      'rejected'
    )
    expect(mocks.store.decisions.get('impdec_superseded')!.status).toBe(
      'superseded'
    )

    // Plan/phase-scoped decisions (runId === null) also record system decision.accepted on the Run.
    const decisionEvents = mocks.store.deliveryEvents.filter(
      (event) => event.eventType === 'decision.accepted'
    )
    expect(decisionEvents.map((event) => event.subjectId).sort()).toEqual([
      'impdec_phase',
      'impdec_plan',
      'impdec_run',
    ])

    // Second Brief-bound Execution on already-implementing Run does NOT auto-accept later proposed Decisions.
    seedDecision({ id: 'impdec_later', runId: 'imprun_1', status: 'proposed' })
    seedExecution({
      id: 'agex_second',
      runId: 'imprun_1',
      briefId: 'impbrf_2',
    })
    const second = await cascade.cascadeBriefExecutionBound(
      TENANT_ID,
      'imprun_1',
      'agex_second',
      { organizationId: ORG_ID }
    )
    expect(second).toBeNull()
    expect(mocks.store.decisions.get('impdec_later')!.status).toBe('proposed')
  })

  it('never regresses verifying Runs or unblocks blocked Runs', async () => {
    seedRun({ id: 'imprun_ver', status: 'verifying' })
    seedRun({ id: 'imprun_blk', status: 'blocked' })
    seedExecution({ id: 'agex_v', runId: 'imprun_ver', briefId: 'impbrf_v' })
    seedExecution({ id: 'agex_b', runId: 'imprun_blk', briefId: 'impbrf_b' })

    expect(
      await cascade.cascadeBriefExecutionBound(TENANT_ID, 'imprun_ver', 'agex_v')
    ).toBeNull()
    expect(
      await cascade.cascadeBriefExecutionBound(TENANT_ID, 'imprun_blk', 'agex_b')
    ).toBeNull()
    expect(mocks.store.runs.get('imprun_ver')!.status).toBe('verifying')
    expect(mocks.store.runs.get('imprun_blk')!.status).toBe('blocked')
  })
})

describe('Rule 4: Run completed -> Issue + Plan (+ Goal)', () => {
  it('moves Issue to completed, completes Plan when all pinned Runs are terminal, and cascades Goal', async () => {
    seedGoal({ id: 'ms_1', status: 'open' })
    seedIssue({
      id: 'iss_1',
      goalId: 'ms_1',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({ id: 'wpg_1', status: 'active' })
    seedRun({
      id: 'imprun_1',
      issueId: 'iss_1',
      planId: 'wpg_1',
      status: 'completed',
      result: 'completed',
    })

    const res = await cascade.cascadeRunCompleted(TENANT_ID, 'imprun_1', {
      organizationId: ORG_ID,
    })

    expect(res).toEqual({
      issueTransitioned: true,
      planCompleted: true,
      goalResult: {
        updated: true,
        previousStatus: 'open',
        nextStatus: 'completed',
      },
    })
    expect(mocks.transitionForDelivery).toHaveBeenCalledWith(
      ORG_ID,
      'iss_1',
      'completed',
      expect.anything(),
      null
    )
    expect(mocks.store.issues.get('iss_1')!.category).toBe('completed')
    expect(mocks.store.plans.get('wpg_1')!.status).toBe('completed')
    expect(mocks.store.activityEvents).toContainEqual(
      expect.objectContaining({
        entityType: 'plan',
        entityId: 'wpg_1',
        eventType: 'plan.status_changed',
        actorType: 'system',
        metadata: expect.objectContaining({
          from: 'active',
          to: 'completed',
          runId: 'imprun_1',
        }),
      })
    )
    expect(mocks.store.goals.get('ms_1')!.status).toBe('completed')
  })

  it('keeps Plan active while another Run pinned to the Plan is still non-terminal', async () => {
    seedIssue({ id: 'iss_1', status: 'in-progress', category: 'started' })
    seedPlan({ id: 'wpg_1', status: 'active' })
    seedRun({
      id: 'imprun_1',
      issueId: 'iss_1',
      planId: 'wpg_1',
      status: 'completed',
      result: 'completed',
    })
    seedRun({
      id: 'imprun_2',
      issueId: 'iss_2',
      planId: 'wpg_1',
      status: 'implementing',
      result: null,
    })

    const res = await cascade.cascadeRunCompleted(TENANT_ID, 'imprun_1', {
      organizationId: ORG_ID,
    })
    expect(res.issueTransitioned).toBe(true)
    expect(res.planCompleted).toBe(false)
    expect(mocks.store.plans.get('wpg_1')!.status).toBe('active')

    // Once the second pinned Run also becomes terminal, completing it completes the Plan.
    mocks.store.runs.get('imprun_2')!.status = 'completed'
    mocks.store.runs.get('imprun_2')!.result = 'completed'
    seedIssue({ id: 'iss_2', status: 'in-progress', category: 'started' })

    const res2 = await cascade.cascadeRunCompleted(TENANT_ID, 'imprun_2', {
      organizationId: ORG_ID,
    })
    expect(res2.planCompleted).toBe(true)
    expect(mocks.store.plans.get('wpg_1')!.status).toBe('completed')
  })

  it('does not move an already canceled Issue and ignores failed Runs', async () => {
    seedIssue({ id: 'iss_can', status: 'canceled', category: 'canceled' })
    seedPlan({ id: 'wpg_1', status: 'active' })
    seedRun({
      id: 'imprun_can',
      issueId: 'iss_can',
      planId: 'wpg_1',
      status: 'completed',
      result: 'completed',
    })

    const res = await cascade.cascadeRunCompleted(TENANT_ID, 'imprun_can', {
      organizationId: ORG_ID,
    })
    expect(res.issueTransitioned).toBe(false)
    expect(mocks.transitionForDelivery).not.toHaveBeenCalled()
    expect(mocks.store.issues.get('iss_can')!.status).toBe('canceled')
    expect(res.planCompleted).toBe(true)

    seedPlan({ id: 'wpg_fail', status: 'active' })
    seedIssue({ id: 'iss_open', status: 'in-progress', category: 'started' })
    seedRun({
      id: 'imprun_fail',
      issueId: 'iss_open',
      planId: 'wpg_fail',
      status: 'completed',
      result: 'failed',
    })

    const failRes = await cascade.cascadeRunCompleted(
      TENANT_ID,
      'imprun_fail',
      { organizationId: ORG_ID }
    )
    expect(failRes).toEqual({
      issueTransitioned: false,
      planCompleted: false,
      goalResult: null,
    })
    expect(mocks.store.plans.get('wpg_fail')!.status).toBe('active')
  })
})

describe('Rule 5 (D03): Issue state change & Goal attachment -> Goal', () => {
  it('completes Goal when every member Issue is completed or canceled with at least one completed', async () => {
    seedGoal({ id: 'ms_mix', status: 'open' })
    seedIssue({
      id: 'iss_done',
      goalId: 'ms_mix',
      status: 'done',
      category: 'completed',
    })
    seedIssue({
      id: 'iss_canceled',
      goalId: 'ms_mix',
      status: 'canceled',
      category: 'canceled',
    })

    const res = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_mix', {
      organizationId: ORG_ID,
    })

    expect(res).toEqual({
      updated: true,
      previousStatus: 'open',
      nextStatus: 'completed',
    })
    const goal = mocks.store.goals.get('ms_mix')!
    expect(goal.status).toBe('completed')
    expect(goal.completedAt).not.toBeNull()
    expect(mocks.store.goalEvents).toContainEqual(
      expect.objectContaining({
        goalId: 'ms_mix',
        actorUserId: null,
        type: 'status-changed',
        fromValue: 'open',
        toValue: 'completed',
      })
    )
    expect(mocks.appendOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        tenantId: TENANT_ID,
        type: 'goal.completed',
        subjectType: 'goal',
        subjectId: 'ms_mix',
        payload: {
          organizationId: ORG_ID,
          projectId: PROJECT_ID,
          goalId: 'ms_mix',
        },
      })
    )

    // Idempotent replay produces no duplicate event or outbox row.
    const replay = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_mix', {
      organizationId: ORG_ID,
    })
    expect(replay.updated).toBe(false)
    expect(mocks.store.goalEvents).toHaveLength(1)
    expect(mocks.appendOutboxEvent).toHaveBeenCalledTimes(1)
  })

  it('keeps Goal with only canceled Issues open and keeps Goal with zero Issues open', async () => {
    seedGoal({ id: 'ms_empty', status: 'open' })
    const emptyRes = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_empty', {
      organizationId: ORG_ID,
    })
    expect(emptyRes.updated).toBe(false)
    expect(mocks.store.goals.get('ms_empty')!.status).toBe('open')
    expect(mocks.appendOutboxEvent).not.toHaveBeenCalled()

    seedGoal({ id: 'ms_all_canceled', status: 'open' })
    seedIssue({
      id: 'iss_c1',
      goalId: 'ms_all_canceled',
      status: 'canceled',
      category: 'canceled',
    })
    const canceledRes = await cascade.cascadeGoalStatus(
      TENANT_ID,
      'ms_all_canceled',
      { organizationId: ORG_ID }
    )
    expect(canceledRes.updated).toBe(false)
    expect(mocks.store.goals.get('ms_all_canceled')!.status).toBe('open')
    expect(mocks.appendOutboxEvent).not.toHaveBeenCalled()
  })

  it('reopens a completed Goal when a member Issue moves to a non-terminal state or a non-terminal Issue is attached', async () => {
    seedGoal({ id: 'ms_reopen', status: 'completed', completedAt: T0 })
    seedIssue({
      id: 'iss_1',
      goalId: 'ms_reopen',
      status: 'done',
      category: 'completed',
    })
    // Simulate moving iss_1 back to in-progress (non-terminal).
    mocks.store.issues.get('iss_1')!.status = 'in-progress'
    mocks.store.issues.get('iss_1')!.category = 'started'

    const res = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_reopen', {
      organizationId: ORG_ID,
    })
    expect(res).toEqual({
      updated: true,
      previousStatus: 'completed',
      nextStatus: 'open',
    })
    expect(mocks.store.goals.get('ms_reopen')!.status).toBe('open')
    expect(mocks.store.goals.get('ms_reopen')!.completedAt).toBeNull()
    expect(mocks.store.goalEvents).toContainEqual(
      expect.objectContaining({
        goalId: 'ms_reopen',
        actorUserId: null,
        type: 'status-changed',
        fromValue: 'completed',
        toValue: 'open',
      })
    )
    expect(mocks.appendOutboxEvent).not.toHaveBeenCalled()

    // Re-complete, then attach a fresh non-terminal Issue -> reopens again.
    mocks.store.goals.get('ms_reopen')!.status = 'completed'
    mocks.store.goals.get('ms_reopen')!.completedAt = T0
    mocks.store.issues.get('iss_1')!.category = 'completed'
    seedIssue({
      id: 'iss_new_open',
      goalId: 'ms_reopen',
      status: 'todo',
      category: 'unstarted',
    })

    const reopenOnAttach = await cascade.cascadeGoalStatusForIssue(
      TENANT_ID,
      'iss_new_open',
      { organizationId: ORG_ID }
    )
    expect(reopenOnAttach).toEqual({
      updated: true,
      previousStatus: 'completed',
      nextStatus: 'open',
    })
    expect(mocks.store.goals.get('ms_reopen')!.status).toBe('open')
  })

  it('never modifies a canceled Goal', async () => {
    seedGoal({ id: 'ms_canceled', status: 'canceled' })
    seedIssue({
      id: 'iss_done',
      goalId: 'ms_canceled',
      status: 'done',
      category: 'completed',
    })

    const res = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_canceled', {
      organizationId: ORG_ID,
    })
    expect(res.updated).toBe(false)
    expect(mocks.store.goals.get('ms_canceled')!.status).toBe('canceled')
  })
})

describe('best-effort wrappers never fail the triggering write', () => {
  it('swallows persistence errors and returns null across all *Safely wrappers', async () => {
    mocks.prisma.$transaction.mockRejectedValueOnce(new Error('db down'))
    expect(
      await cascade.cascadeExecutionReportFinalSafely(
        TENANT_ID,
        'agex_1',
        'completed'
      )
    ).toBeNull()

    mocks.prisma.$transaction.mockRejectedValueOnce(new Error('db down'))
    expect(
      await cascade.cascadeBriefTerminalSafely(TENANT_ID, 'impbrf_1')
    ).toBeNull()

    mocks.prisma.$transaction.mockRejectedValueOnce(new Error('db down'))
    expect(
      await cascade.cascadeImplementationStartSafely(TENANT_ID, 'imprun_1')
    ).toBeNull()

    mocks.prisma.run.findFirst.mockRejectedValueOnce(new Error('db down'))
    expect(
      await cascade.cascadeBriefExecutionBoundSafely(
        TENANT_ID,
        'imprun_1',
        'agex_1'
      )
    ).toBeNull()

    mocks.prisma.run.findFirst.mockRejectedValueOnce(new Error('db down'))
    expect(
      await cascade.cascadeRunCompletedSafely(TENANT_ID, 'imprun_1')
    ).toBeNull()

    mocks.prisma.$transaction.mockRejectedValueOnce(new Error('db down'))
    expect(await cascade.cascadeGoalStatusSafely(TENANT_ID, 'ms_1')).toBeNull()

    mocks.prisma.issue.findFirst.mockRejectedValueOnce(new Error('db down'))
    expect(
      await cascade.cascadeGoalStatusForIssueSafely(TENANT_ID, 'iss_1')
    ).toBeNull()
  })
})

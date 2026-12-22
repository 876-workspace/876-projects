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
  key: string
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
  parentExecutionId: string | null
  role: string
  status: string
  reportResult: string | null
  reports: Array<{ status: string; result: string | null }>
}

type MockDecision = {
  id: string
  tenantId: string
  projectId: string | null
  runId: string | null
  planId: string | null
  phaseId: string | null
  stepId: string | null
  number: number | null
  title: string
  kind: string
  bodyMarkdown: string
  status: string
  supersededById: string | null
  decidedAt: bigint | null
  decidedByUserId: string | null
  decidedByExecutionId: string | null
  createdAt: bigint
  updatedAt: bigint
}

type MockDecisionReference = {
  tenantId: string
  decisionId: string
  targetType: string
  targetId: string
}

type MockExecutionNotice = {
  id: string
  tenantId: string
  recipientExecutionId: string
  subjectExecutionId: string | null
  kind: string
  summary: string
  payload: Record<string, unknown>
  dedupeKey: string
  createdAt: bigint
  seenAt: bigint | null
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
  archivedAt: bigint | null
  deletedAt: bigint | null
}

type MockStore = {
  tenants: Map<string, { id: string; organizationId: string }>
  decisionApprovalPolicies: Map<string, string>
  runs: Map<string, MockRun>
  steps: Map<string, MockRunStep>
  plans: Map<string, MockPlan>
  planAssociations: MockPlanAssociation[]
  phases: Map<string, MockPlanPhase>
  briefs: Map<string, MockBrief>
  executions: Map<string, MockExecution>
  decisions: Map<string, MockDecision>
  decisionReferences: MockDecisionReference[]
  executionNotices: MockExecutionNotice[]
  goals: Map<string, MockGoal>
  issues: Map<string, MockIssue>
  deliveryEvents: Array<Record<string, unknown>>
  activityEvents: Array<Record<string, unknown>>
  goalEvents: Array<Record<string, unknown>>
}

const mocks = vi.hoisted(() => {
  const store: MockStore = {
    tenants: new Map(),
    decisionApprovalPolicies: new Map(),
    runs: new Map(),
    steps: new Map(),
    plans: new Map(),
    planAssociations: [],
    phases: new Map(),
    briefs: new Map(),
    executions: new Map(),
    decisions: new Map(),
    decisionReferences: [],
    executionNotices: [],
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
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { id?: string; organizationId?: string }
        }) => {
          if (where.id !== undefined) {
            return store.tenants.get(where.id) ?? null
          }
          if (where.organizationId !== undefined) {
            for (const tenant of store.tenants.values()) {
              if (tenant.organizationId === where.organizationId) return tenant
            }
          }
          return null
        }
      ),
    },
    organizationModule: {
      findFirst: vi.fn(async () => null),
    },
    projectDevelopmentPolicy: {
      findFirst: vi.fn(
        async ({ where }: { where: { projectId: string } }) => {
          const decisionApproval = store.decisionApprovalPolicies.get(
            where.projectId
          )
          return decisionApproval !== undefined ? { decisionApproval } : null
        }
      ),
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
          where: {
            tenantId: string
            runId?: string
            stepId?: string
            phaseId?: string
          }
        }) => {
          return [...store.briefs.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.runId === undefined || row.runId === where.runId) &&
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
          where: { tenantId: string; runId?: string; briefId?: string }
        }) => {
          return [...store.executions.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.runId === undefined || row.runId === where.runId) &&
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
      findFirst: vi.fn(
        async ({ where }: { where: { tenantId: string; id: string } }) => {
          const row = store.decisions.get(where.id)
          if (!row || row.tenantId !== where.tenantId) return null
          return { ...row, plan: null }
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string
            status?: string
            OR?: Array<{
              id?: { in: string[] }
              runId?: string
              planId?: { in: string[] }
              phaseId?: string | { in: string[] }
              stepId?: string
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
                      (clause.id !== undefined &&
                        matchesIn(row.id, clause.id)) ||
                      (clause.runId !== undefined &&
                        row.runId === clause.runId) ||
                      (clause.planId !== undefined &&
                        matchesIn(row.planId, clause.planId)) ||
                      (clause.phaseId !== undefined &&
                        matchesIn(row.phaseId, clause.phaseId)) ||
                      (clause.stepId !== undefined &&
                        row.stepId === clause.stepId)
                  ))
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
          data: Partial<MockDecision>
        }) => {
          const existing = store.decisions.get(where.id)
          if (!existing) throw new Error(`decision ${where.id} not found`)
          const updated = { ...existing, ...data }
          store.decisions.set(where.id, updated)
          return { ...updated, plan: null }
        }
      ),
    },
    decisionReference: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string
            decisionId?: { in: string[] }
            OR?: Array<{ targetType: string; targetId: string }>
          }
        }) => {
          return store.decisionReferences
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.decisionId === undefined ||
                  matchesIn(row.decisionId, where.decisionId)) &&
                (!where.OR ||
                  where.OR.some(
                    (clause) =>
                      row.targetType === clause.targetType &&
                      row.targetId === clause.targetId
                  ))
            )
            .map((row) => ({ ...row }))
        }
      ),
    },
    executionNotice: {
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<MockExecutionNotice, 'seenAt'>>
          skipDuplicates?: boolean
        }) => {
          let count = 0
          for (const item of data) {
            const exists = store.executionNotices.some(
              (existing) =>
                existing.tenantId === item.tenantId &&
                existing.dedupeKey === item.dedupeKey
            )
            if (exists) continue
            store.executionNotices.push({ ...item, seenAt: null })
            count += 1
          }
          return { count }
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            tenantId: string
            kind?: string
            seenAt?: null
            dedupeKey?: { startsWith: string }
          }
          data: { seenAt: bigint }
        }) => {
          let count = 0
          for (const notice of store.executionNotices) {
            if (notice.tenantId !== where.tenantId) continue
            if (where.kind && notice.kind !== where.kind) continue
            if (where.seenAt === null && notice.seenAt !== null) continue
            if (
              where.dedupeKey?.startsWith &&
              !notice.dedupeKey.startsWith(where.dedupeKey.startsWith)
            ) {
              continue
            }
            notice.seenAt = data.seenAt
            count += 1
          }
          return { count }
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
          where: {
            tenantId: string
            goalId?: string
            deletedAt?: null
            archivedAt?: null
          }
        }) => {
          return [...store.issues.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.goalId === undefined || row.goalId === where.goalId) &&
                (where.deletedAt !== null || row.deletedAt === null) &&
                (where.archivedAt !== null || row.archivedAt === null)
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
    knowledgeSource: {
      findFirst: vi.fn(async () => null),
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
const lifecycle = await import('../delivery.lifecycle.js')
const actualPlanService = await vi.importActual<
  typeof import('../delivery.plan-service.js')
>('../delivery.plan-service.js')

const TENANT_ID = 'prjten_1'
const ORG_ID = 'org_1'
const PROJECT_ID = 'prj_1'
const T0 = 1700000000n

function resetStore() {
  mocks.store.tenants.clear()
  mocks.store.decisionApprovalPolicies.clear()
  mocks.store.runs.clear()
  mocks.store.steps.clear()
  mocks.store.plans.clear()
  mocks.store.planAssociations.length = 0
  mocks.store.phases.clear()
  mocks.store.briefs.clear()
  mocks.store.executions.clear()
  mocks.store.decisions.clear()
  mocks.store.decisionReferences.length = 0
  mocks.store.executionNotices.length = 0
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
    key: overrides.id ?? 'brief-1',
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
    parentExecutionId: null,
    role: 'implementer',
    status: 'running',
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
    projectId: PROJECT_ID,
    runId: 'imprun_1',
    planId: null,
    phaseId: null,
    stepId: null,
    number: null,
    title: 'Agreed decision',
    kind: 'decision',
    bodyMarkdown: 'Use default design.',
    status: 'proposed',
    supersededById: null,
    decidedAt: null,
    decidedByUserId: null,
    decidedByExecutionId: null,
    createdAt: T0,
    updatedAt: T0,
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
    archivedAt: null,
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
  it('computes Brief completion quorum', () => {
    expect(cascade.shouldCompleteFromBriefs([])).toBe(false)
    expect(cascade.shouldCompleteFromBriefs([{ status: 'completed' }])).toBe(true)
    expect(cascade.shouldCompleteFromBriefs([{ status: 'running' }])).toBe(false)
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

  it('completes Step and PlanPhase when Briefs are [completed, failed]', async () => {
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

    const res = await cascade.cascadeBriefTerminal(TENANT_ID, 'impbrf_fail')
    expect(res).toEqual({ stepUpdated: true, phaseUpdated: true })
    expect(mocks.store.steps.get('impstp_mix')!.status).toBe('completed')
    expect(mocks.store.phases.get('pphase_mix')!.status).toBe('done')
  })

  it('leaves a held Step on hold when its Briefs finish', async () => {
    seedRun({ status: 'implementing' })
    seedPlan({ status: 'active' })
    seedStep({ id: 'impstp_held', status: 'held' })
    seedBrief({
      id: 'impbrf_held',
      stepId: 'impstp_held',
      status: 'completed',
    })

    const res = await cascade.cascadeBriefTerminal(TENANT_ID, 'impbrf_held')

    expect(res.stepUpdated).toBe(false)
    expect(mocks.store.steps.get('impstp_held')!.status).toBe('held')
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
  it('never accepts the Decisions of a superseded Plan', async () => {
    seedPlan({ id: 'wpg_new', status: 'active' })
    seedPlan({ id: 'wpg_old', status: 'superseded' })
    seedRun({
      id: 'imprun_1',
      issueId: 'iss_1',
      planId: 'wpg_new',
      status: 'proposed',
    })
    mocks.store.planAssociations.push({
      tenantId: TENANT_ID,
      planId: 'wpg_old',
      targetType: 'issue',
      targetId: 'iss_1',
    })
    seedDecision({
      id: 'impdec_old',
      runId: null,
      planId: 'wpg_old',
      status: 'proposed',
    })

    const result = await cascade.cascadeImplementationStart(
      TENANT_ID,
      'imprun_1'
    )

    expect(result.acceptedDecisionIds).toEqual([])
    expect(result.openDecisionIds).toEqual([])
    expect(mocks.store.decisions.get('impdec_old')!.status).toBe('proposed')
  })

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
      openDecisionIds: [],
      blockedBriefs: [],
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

    // Proposed Decisions went through updateDecision with caller attribution; rejected/superseded were untouched.
    expect(mocks.updateDecision).toHaveBeenCalledTimes(3)
    expect(mocks.updateDecision).toHaveBeenCalledWith(
      ORG_ID,
      'impdec_run',
      { status: 'accepted' },
      { verifiedPersonId: null, actorUserId: null }
    )
    expect(mocks.updateDecision).toHaveBeenCalledWith(
      ORG_ID,
      'impdec_plan',
      { status: 'accepted' },
      { verifiedPersonId: null, actorUserId: null }
    )
    expect(mocks.updateDecision).toHaveBeenCalledWith(
      ORG_ID,
      'impdec_phase',
      { status: 'accepted' },
      { verifiedPersonId: null, actorUserId: null }
    )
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

  it('activates Plans whose stored status is null on implementation start', async () => {
    seedPlan({ id: 'wpg_null_pinned', status: null })
    seedPlan({ id: 'wpg_null_assoc', status: null })
    seedPlan({ id: 'wpg_active', status: 'active' })
    seedRun({
      id: 'imprun_null_start',
      issueId: 'iss_1',
      planId: 'wpg_null_pinned',
      status: 'proposed',
    })
    mocks.store.planAssociations.push({
      tenantId: TENANT_ID,
      planId: 'wpg_null_assoc',
      targetType: 'issue',
      targetId: 'iss_1',
    })
    seedExecution({
      id: 'agex_null_start',
      runId: 'imprun_null_start',
      briefId: 'impbrf_1',
    })

    const res = await cascade.cascadeBriefExecutionBound(
      TENANT_ID,
      'imprun_null_start',
      'agex_null_start',
      { organizationId: ORG_ID }
    )

    expect(res).not.toBeNull()
    expect(res!.activatedPlanIds.sort()).toEqual([
      'wpg_null_assoc',
      'wpg_null_pinned',
    ])
    expect(mocks.store.plans.get('wpg_null_pinned')!.status).toBe('active')
    expect(mocks.store.plans.get('wpg_null_assoc')!.status).toBe('active')
    expect(mocks.store.plans.get('wpg_active')!.status).toBe('active')

    const planEvents = mocks.store.activityEvents.filter(
      (event) =>
        event.entityType === 'plan' &&
        event.eventType === 'plan.status_changed' &&
        event.actorType === 'system'
    )
    expect(planEvents).toHaveLength(2)
    expect(planEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityId: 'wpg_null_pinned',
          metadata: expect.objectContaining({
            from: 'draft',
            to: 'active',
            runId: 'imprun_null_start',
          }),
        }),
        expect.objectContaining({
          entityId: 'wpg_null_assoc',
          metadata: expect.objectContaining({
            from: 'draft',
            to: 'active',
            runId: 'imprun_null_start',
          }),
        }),
      ])
    )

    // Replay is idempotent: already-active Plans emit no duplicate updates or events.
    const replay = await cascade.cascadeImplementationStart(
      TENANT_ID,
      'imprun_null_start',
      { organizationId: ORG_ID }
    )
    expect(replay.activatedPlanIds).toEqual([])
    expect(
      mocks.store.activityEvents.filter(
        (event) =>
          event.entityType === 'plan' &&
          event.eventType === 'plan.status_changed'
      )
    ).toHaveLength(2)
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

  it('keeps open Decisions proposed, blocks only affected Briefs with notices, lets other Briefs proceed, and clears blockers on accept (revised D02)', async () => {
    seedPlan({ id: 'wpg_1', status: 'draft' })
    seedPhase({ id: 'pphase_blocked', planId: 'wpg_1', status: 'planned' })
    seedPhase({ id: 'pphase_free', planId: 'wpg_1', status: 'planned' })
    seedRun({
      id: 'imprun_1',
      issueId: 'iss_1',
      planId: 'wpg_1',
      status: 'proposed',
    })
    seedStep({ id: 'impstp_blocked', runId: 'imprun_1', status: 'planned' })
    seedStep({ id: 'impstp_free', runId: 'imprun_1', status: 'planned' })

    // Brief 1: in phase with open-question Decision.
    seedBrief({
      id: 'impbrf_phase',
      key: '01-auth',
      runId: 'imprun_1',
      phaseId: 'pphase_blocked',
      status: 'ready',
    })
    // Brief 2: on step with OPEN:-prefixed Decision.
    seedBrief({
      id: 'impbrf_step',
      key: '02-retention',
      runId: 'imprun_1',
      stepId: 'impstp_blocked',
      status: 'ready',
    })
    // Brief 3: directly referenced by an open Decision.
    seedBrief({
      id: 'impbrf_ref',
      key: '03-pricing',
      runId: 'imprun_1',
      phaseId: 'pphase_free',
      status: 'ready',
    })
    // Brief 4: completely independent -> must NOT be blocked.
    seedBrief({
      id: 'impbrf_free',
      key: '04-logging',
      runId: 'imprun_1',
      phaseId: 'pphase_free',
      stepId: 'impstp_free',
      status: 'ready',
    })

    // Orchestrator execution on the Run + worker execution on the free Brief.
    seedExecution({
      id: 'agex_orch',
      runId: 'imprun_1',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedExecution({
      id: 'agex_worker_free',
      runId: 'imprun_1',
      briefId: 'impbrf_free',
      parentExecutionId: 'agex_orch',
      role: 'implementer',
      status: 'running',
    })

    // Agreed Decision -> auto-accepted.
    seedDecision({
      id: 'impdec_agreed',
      planId: 'wpg_1',
      runId: null,
      number: 1,
      title: 'Use Postgres',
      kind: 'decision',
      bodyMarkdown: 'Use Postgres.',
      status: 'proposed',
    })
    // Open Decision 1: kind = 'open-question' on pphase_blocked.
    seedDecision({
      id: 'impdec_open_phase',
      planId: 'wpg_1',
      phaseId: 'pphase_blocked',
      runId: null,
      number: 2,
      title: 'Session TTL',
      kind: 'open-question',
      bodyMarkdown: 'Default: 7 days idle timeout.',
      status: 'proposed',
    })
    // Open Decision 2: title starts with OPEN: on impstp_blocked.
    seedDecision({
      id: 'impdec_open_step',
      runId: 'imprun_1',
      stepId: 'impstp_blocked',
      number: 3,
      title: 'OPEN: Log retention window',
      kind: 'decision',
      bodyMarkdown: 'Default: retain 30 days.',
      status: 'proposed',
    })
    // Open Decision 3: bodyMarkdown starts with OPEN: and references impbrf_ref.
    seedDecision({
      id: 'impdec_open_ref',
      planId: 'wpg_1',
      runId: null,
      number: 4,
      title: 'Billing currency rounding',
      kind: 'decision',
      bodyMarkdown: 'OPEN: Default to half-even rounding.',
      status: 'proposed',
    })
    mocks.store.decisionReferences.push({
      tenantId: TENANT_ID,
      decisionId: 'impdec_open_ref',
      targetType: 'brief',
      targetId: 'impbrf_ref',
    })

    const res = await cascade.cascadeBriefExecutionBound(
      TENANT_ID,
      'imprun_1',
      'agex_worker_free',
      { organizationId: ORG_ID }
    )

    expect(res).not.toBeNull()
    expect(res!.acceptedDecisionIds).toEqual(['impdec_agreed'])
    expect(res!.openDecisionIds.sort()).toEqual([
      'impdec_open_phase',
      'impdec_open_ref',
      'impdec_open_step',
    ])

    // Agreed Decision accepted; open Decisions remain proposed.
    expect(mocks.store.decisions.get('impdec_agreed')!.status).toBe('accepted')
    expect(mocks.store.decisions.get('impdec_open_phase')!.status).toBe(
      'proposed'
    )
    expect(mocks.store.decisions.get('impdec_open_step')!.status).toBe(
      'proposed'
    )
    expect(mocks.store.decisions.get('impdec_open_ref')!.status).toBe(
      'proposed'
    )

    // Only the three affected Briefs are blocked; impbrf_free proceeds unblocked.
    expect(res!.blockedBriefs.map((b) => b.briefId).sort()).toEqual([
      'impbrf_phase',
      'impbrf_ref',
      'impbrf_step',
    ])
    expect(
      res!.blockedBriefs.find((b) => b.briefId === 'impbrf_free')
    ).toBeUndefined()

    // Blocker notices created for orchestrator naming each open Decision and its default.
    expect(mocks.store.executionNotices).toHaveLength(3)
    expect(mocks.store.executionNotices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          recipientExecutionId: 'agex_orch',
          kind: 'decision.blocked',
          seenAt: null,
          summary: expect.stringContaining('#0002'),
          payload: expect.objectContaining({
            briefId: 'impbrf_phase',
            decisionId: 'impdec_open_phase',
            defaultChoice: 'Default: 7 days idle timeout.',
          }),
        }),
        expect.objectContaining({
          recipientExecutionId: 'agex_orch',
          kind: 'decision.blocked',
          seenAt: null,
          summary: expect.stringContaining('#0003'),
          payload: expect.objectContaining({
            briefId: 'impbrf_step',
            decisionId: 'impdec_open_step',
            defaultChoice: 'Default: retain 30 days.',
          }),
        }),
        expect.objectContaining({
          recipientExecutionId: 'agex_orch',
          kind: 'decision.blocked',
          seenAt: null,
          summary: expect.stringContaining('#0004'),
          payload: expect.objectContaining({
            briefId: 'impbrf_ref',
            decisionId: 'impdec_open_ref',
            defaultChoice: 'Default to half-even rounding.',
          }),
        }),
      ])
    )

    // findOpenDecisionBlockersForBrief reports blockers only on affected Briefs.
    const phaseBlockers = await cascade.findOpenDecisionBlockersForBrief(
      TENANT_ID,
      {
        id: 'impbrf_phase',
        runId: 'imprun_1',
        phaseId: 'pphase_blocked',
        stepId: null,
      }
    )
    expect(phaseBlockers).toEqual([
      expect.objectContaining({
        decisionId: 'impdec_open_phase',
        displayId: '#0002',
        defaultChoice: 'Default: 7 days idle timeout.',
        reason: 'phase',
      }),
    ])
    const freeBlockers = await cascade.findOpenDecisionBlockersForBrief(
      TENANT_ID,
      {
        id: 'impbrf_free',
        runId: 'imprun_1',
        phaseId: 'pphase_free',
        stepId: 'impstp_free',
      }
    )
    expect(freeBlockers).toEqual([])

    // Accepting impdec_open_phase clears its blocker notice and removes it from Brief blockers.
    mocks.store.decisions.get('impdec_open_phase')!.status = 'accepted'
    const cleared = await cascade.clearOpenDecisionBlockerNotices(
      TENANT_ID,
      'impdec_open_phase'
    )
    expect(cleared).toBe(1)
    expect(
      mocks.store.executionNotices.find(
        (n) => n.payload.decisionId === 'impdec_open_phase'
      )!.seenAt
    ).not.toBeNull()
    expect(
      mocks.store.executionNotices.find(
        (n) => n.payload.decisionId === 'impdec_open_step'
      )!.seenAt
    ).toBeNull()
    expect(
      await cascade.findOpenDecisionBlockersForBrief(TENANT_ID, {
        id: 'impbrf_phase',
        runId: 'imprun_1',
        phaseId: 'pphase_blocked',
        stepId: null,
      })
    ).toEqual([])
  })

  it('evaluates isOpenDecision and extractDecisionDefault cleanly', () => {
    expect(
      cascade.isOpenDecision({
        status: 'proposed',
        kind: 'open-question',
        title: 'Choose cache',
        bodyMarkdown: 'Default: Redis',
      })
    ).toBe(true)
    expect(
      cascade.isOpenDecision({
        status: 'proposed',
        kind: 'decision',
        title: 'OPEN: Choose cache',
        bodyMarkdown: 'Redis',
      })
    ).toBe(true)
    expect(
      cascade.isOpenDecision({
        status: 'proposed',
        kind: 'decision',
        title: 'Choose cache',
        bodyMarkdown: 'OPEN: Redis',
      })
    ).toBe(true)
    expect(
      cascade.isOpenDecision({
        status: 'accepted',
        kind: 'open-question',
        title: 'OPEN: Choose cache',
        bodyMarkdown: 'OPEN: Redis',
      })
    ).toBe(false)
    expect(
      cascade.isOpenDecision({
        status: 'proposed',
        kind: 'decision',
        title: 'Use Postgres',
        bodyMarkdown: 'Postgres',
      })
    ).toBe(false)
    expect(
      cascade.extractDecisionDefault({
        title: 'OPEN: Choose cache',
        bodyMarkdown: 'OPEN: Default to Redis.',
      })
    ).toBe('Default to Redis.')
  })

  it('calls decisionReference and executionNotice Prisma delegates directly without silent test-only guards', async () => {
    await expect(
      cascade.findOpenDecisionBlockersForBrief(
        TENANT_ID,
        { id: 'impbrf_1', runId: 'imprun_1', phaseId: null, stepId: null },
        {} as unknown as Parameters<
          typeof cascade.findOpenDecisionBlockersForBrief
        >[2]
      )
    ).rejects.toThrow(TypeError)

    await expect(
      cascade.clearOpenDecisionBlockerNotices(
        TENANT_ID,
        'impdec_1',
        {} as unknown as Parameters<
          typeof cascade.clearOpenDecisionBlockerNotices
        >[2]
      )
    ).rejects.toThrow(TypeError)

    seedPlan({ id: 'wpg_guard', status: 'draft' })
    seedPhase({ id: 'pphase_guard', planId: 'wpg_guard', status: 'planned' })
    seedRun({
      id: 'imprun_guard',
      issueId: 'iss_1',
      planId: 'wpg_guard',
      status: 'proposed',
    })
    seedBrief({
      id: 'impbrf_guard',
      key: 'guard-brief',
      runId: 'imprun_guard',
      phaseId: 'pphase_guard',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_guard_orch',
      runId: 'imprun_guard',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedDecision({
      id: 'impdec_guard_open',
      planId: 'wpg_guard',
      phaseId: 'pphase_guard',
      runId: null,
      number: 5,
      title: 'OPEN: Guard check',
      kind: 'open-question',
      bodyMarkdown: 'Default: fail loudly.',
      status: 'proposed',
    })

    mocks.prisma.$transaction.mockImplementationOnce(
      async <T>(cb: (tx: unknown) => Promise<T>) =>
        cb({ ...mocks.prisma, decisionReference: undefined })
    )
    await expect(
      cascade.cascadeImplementationStart(TENANT_ID, 'imprun_guard', {
        organizationId: ORG_ID,
      })
    ).rejects.toThrow(TypeError)

    mocks.store.runs.get('imprun_guard')!.status = 'proposed'
    mocks.store.plans.get('wpg_guard')!.status = 'draft'

    mocks.prisma.$transaction.mockImplementationOnce(
      async <T>(cb: (tx: unknown) => Promise<T>) =>
        cb({ ...mocks.prisma, executionNotice: undefined })
    )
    await expect(
      cascade.cascadeImplementationStart(TENANT_ID, 'imprun_guard', {
        organizationId: ORG_ID,
      })
    ).rejects.toThrow(TypeError)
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

  it('completes a Plan whose stored status is null through draft -> active -> completed and writes both events', async () => {
    seedIssue({
      id: 'iss_null_plan',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({ id: 'wpg_null_complete', status: null })
    seedRun({
      id: 'imprun_null_complete',
      issueId: 'iss_null_plan',
      planId: 'wpg_null_complete',
      status: 'completed',
      result: 'completed',
    })

    expect(
      cascade.shouldCompletePlanFromRuns(null, [
        { status: 'completed', result: 'completed' },
      ])
    ).toBe(true)

    const res = await cascade.cascadeRunCompleted(
      TENANT_ID,
      'imprun_null_complete',
      { organizationId: ORG_ID }
    )

    expect(res.planCompleted).toBe(true)
    expect(mocks.store.plans.get('wpg_null_complete')!.status).toBe('completed')

    const planEvents = mocks.store.activityEvents.filter(
      (event) =>
        event.entityType === 'plan' &&
        event.entityId === 'wpg_null_complete' &&
        event.eventType === 'plan.status_changed' &&
        event.actorType === 'system'
    )
    expect(planEvents.map((event) => event.metadata)).toEqual([
      expect.objectContaining({
        from: 'draft',
        to: 'active',
        runId: 'imprun_null_complete',
      }),
      expect.objectContaining({
        from: 'active',
        to: 'completed',
        runId: 'imprun_null_complete',
      }),
    ])

    // Idempotent replay produces no duplicate events.
    const replay = await cascade.cascadeRunCompleted(
      TENANT_ID,
      'imprun_null_complete',
      { organizationId: ORG_ID }
    )
    expect(replay.planCompleted).toBe(false)
    expect(
      mocks.store.activityEvents.filter(
        (event) =>
          event.entityType === 'plan' &&
          event.entityId === 'wpg_null_complete'
      )
    ).toHaveLength(2)
  })
})

describe('Rule 5 (D03): Issue state change & Goal attachment -> Goal', () => {
  it('completes a Goal only when its last open Issue closes', async () => {
    seedGoal({ id: 'ms_last', status: 'open' })
    seedIssue({
      id: 'iss_first',
      goalId: 'ms_last',
      status: 'done',
      category: 'completed',
    })
    const last = seedIssue({
      id: 'iss_last',
      goalId: 'ms_last',
      status: 'in-review',
      category: 'started',
    })
    const options = { organizationId: ORG_ID, allowReopen: false }

    const open = await cascade.cascadeGoalStatusForIssue(
      TENANT_ID,
      'iss_first',
      options
    )
    expect(open).toMatchObject({ updated: false, nextStatus: 'open' })

    last.status = 'done'
    last.category = 'completed'
    const done = await cascade.cascadeGoalStatusForIssue(
      TENANT_ID,
      'iss_last',
      options
    )

    expect(done).toMatchObject({ updated: true, nextStatus: 'completed' })
    expect(mocks.store.goals.get('ms_last')!.status).toBe('completed')
  })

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

  it('excludes archived Issues so a Goal with a completed Issue and an archived To-do Issue completes', async () => {
    seedGoal({ id: 'ms_archived', status: 'open' })
    seedIssue({
      id: 'iss_done',
      goalId: 'ms_archived',
      status: 'done',
      category: 'completed',
    })
    seedIssue({
      id: 'iss_archived_todo',
      goalId: 'ms_archived',
      status: 'todo',
      category: 'unstarted',
      archivedAt: T0,
    })

    const res = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_archived', {
      organizationId: ORG_ID,
    })

    expect(res).toEqual({
      updated: true,
      previousStatus: 'open',
      nextStatus: 'completed',
    })
    expect(mocks.store.goals.get('ms_archived')!.status).toBe('completed')
    expect(mocks.store.goals.get('ms_archived')!.completedAt).not.toBeNull()
    expect(mocks.prisma.issue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: TENANT_ID,
          goalId: 'ms_archived',
          deletedAt: null,
          archivedAt: null,
        }),
      })
    )
  })

  it('never reopens a completed Goal when allowReopen is false while keeping reopen on live cascade', async () => {
    expect(
      cascade.deriveNextGoalStatus('completed', ['completed', 'unstarted'], {
        allowReopen: false,
      })
    ).toBeNull()
    expect(
      cascade.deriveNextGoalStatus('completed', ['completed', 'unstarted'])
    ).toBe('open')

    seedGoal({ id: 'ms_fwd', status: 'completed', completedAt: T0 })
    seedIssue({
      id: 'iss_open_fwd',
      goalId: 'ms_fwd',
      status: 'todo',
      category: 'unstarted',
    })

    const forwardOnly = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_fwd', {
      organizationId: ORG_ID,
      allowReopen: false,
    })
    expect(forwardOnly).toEqual({
      updated: false,
      previousStatus: 'completed',
      nextStatus: 'completed',
    })
    expect(mocks.store.goals.get('ms_fwd')!.status).toBe('completed')
    expect(mocks.store.goalEvents).toHaveLength(0)

    // Live cascade (default allowReopen: true) still reopens the Goal.
    const live = await cascade.cascadeGoalStatus(TENANT_ID, 'ms_fwd', {
      organizationId: ORG_ID,
    })
    expect(live).toEqual({
      updated: true,
      previousStatus: 'completed',
      nextStatus: 'open',
    })
    expect(mocks.store.goals.get('ms_fwd')!.status).toBe('open')
  })
})

describe('plan-wide open Decisions and lifecycle code quality', () => {
  it('announces plan-wide and run-wide open Decisions to orchestrators without blocking any Brief and clears notices on accept', async () => {
    seedPlan({ id: 'wpg_wide', status: 'draft' })
    seedPhase({ id: 'pphase_1', planId: 'wpg_wide', status: 'planned' })
    seedRun({
      id: 'imprun_wide',
      issueId: 'iss_1',
      planId: 'wpg_wide',
      status: 'proposed',
    })
    seedBrief({
      id: 'impbrf_1',
      key: '01-work',
      runId: 'imprun_wide',
      phaseId: 'pphase_1',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_orch',
      runId: 'imprun_wide',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedExecution({
      id: 'agex_worker',
      runId: 'imprun_wide',
      briefId: 'impbrf_1',
      parentExecutionId: 'agex_orch',
      role: 'implementer',
      status: 'running',
    })
    // Plan-wide open Decision: planId set, no phaseId, no stepId, no brief/phase ref.
    seedDecision({
      id: 'impdec_plan_wide',
      planId: 'wpg_wide',
      runId: null,
      phaseId: null,
      stepId: null,
      number: 7,
      title: 'OPEN: Telemetry vendor',
      kind: 'open-question',
      bodyMarkdown: 'OPEN: Default to OpenTelemetry collector.',
      status: 'proposed',
    })
    // Run-wide open Decision: runId set, no phaseId, no stepId, no brief/phase ref.
    seedDecision({
      id: 'impdec_run_wide',
      planId: null,
      runId: 'imprun_wide',
      phaseId: null,
      stepId: null,
      number: 8,
      title: 'OPEN: Rollout window',
      kind: 'open-question',
      bodyMarkdown: 'Default: deploy during off-peak UTC.',
      status: 'proposed',
    })

    const res = await cascade.cascadeBriefExecutionBound(
      TENANT_ID,
      'imprun_wide',
      'agex_worker',
      { organizationId: ORG_ID }
    )

    expect(res).not.toBeNull()
    expect(res!.openDecisionIds.sort()).toEqual([
      'impdec_plan_wide',
      'impdec_run_wide',
    ])
    // Neither plan-wide nor run-wide open Decision blocks any Brief.
    expect(res!.blockedBriefs).toEqual([])
    expect(
      await cascade.findOpenDecisionBlockersForBrief(TENANT_ID, {
        id: 'impbrf_1',
        runId: 'imprun_wide',
        phaseId: 'pphase_1',
        stepId: null,
      })
    ).toEqual([])

    // Both emit decision.blocked notices to the orchestrator (and NOT the worker).
    expect(mocks.store.executionNotices).toHaveLength(2)
    expect(mocks.store.executionNotices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          recipientExecutionId: 'agex_orch',
          kind: 'decision.blocked',
          seenAt: null,
          summary: expect.stringContaining('#0007'),
          payload: expect.objectContaining({
            runId: 'imprun_wide',
            briefId: null,
            scope: 'plan',
            decisionId: 'impdec_plan_wide',
            defaultChoice: 'Default to OpenTelemetry collector.',
          }),
        }),
        expect.objectContaining({
          recipientExecutionId: 'agex_orch',
          kind: 'decision.blocked',
          seenAt: null,
          summary: expect.stringContaining('#0008'),
          payload: expect.objectContaining({
            runId: 'imprun_wide',
            briefId: null,
            scope: 'run',
            decisionId: 'impdec_run_wide',
            defaultChoice: 'Default: deploy during off-peak UTC.',
          }),
        }),
      ])
    )
    expect(
      mocks.store.executionNotices.some(
        (notice) => notice.recipientExecutionId === 'agex_worker'
      )
    ).toBe(false)

    // findUnscopedOpenDecisions returns both plan-wide and run-wide open Decisions.
    const unscoped = await cascade.findUnscopedOpenDecisions(TENANT_ID, [
      ...mocks.store.decisions.values(),
    ])
    expect(unscoped).toEqual([
      {
        decisionId: 'impdec_plan_wide',
        displayId: '#0007',
        title: 'OPEN: Telemetry vendor',
        defaultChoice: 'Default to OpenTelemetry collector.',
        scope: 'plan',
      },
      {
        decisionId: 'impdec_run_wide',
        displayId: '#0008',
        title: 'OPEN: Rollout window',
        defaultChoice: 'Default: deploy during off-peak UTC.',
        scope: 'run',
      },
    ])

    // Accepting clears the plan-wide notice automatically via the shared dedupeKey prefix.
    const cleared = await cascade.clearOpenDecisionBlockerNotices(
      TENANT_ID,
      'impdec_plan_wide'
    )
    expect(cleared).toBe(1)
    expect(
      mocks.store.executionNotices.find(
        (n) => n.payload.decisionId === 'impdec_plan_wide'
      )!.seenAt
    ).not.toBeNull()
    expect(
      mocks.store.executionNotices.find(
        (n) => n.payload.decisionId === 'impdec_run_wide'
      )!.seenAt
    ).toBeNull()
  })

  it('uses isTerminalExecutionStatus so interrupted and quota-exhausted orchestrators receive no notices', async () => {
    seedPlan({ id: 'wpg_term', status: 'draft' })
    seedRun({
      id: 'imprun_term',
      issueId: 'iss_1',
      planId: 'wpg_term',
      status: 'proposed',
    })
    seedExecution({
      id: 'agex_interrupted',
      runId: 'imprun_term',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'interrupted',
    })
    seedExecution({
      id: 'agex_quota',
      runId: 'imprun_term',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'quota-exhausted',
    })
    seedExecution({
      id: 'agex_live_orch',
      runId: 'imprun_term',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedDecision({
      id: 'impdec_wide_term',
      planId: 'wpg_term',
      runId: null,
      phaseId: null,
      stepId: null,
      number: 9,
      title: 'OPEN: Terminal filter check',
      kind: 'open-question',
      bodyMarkdown: 'Default: keep live only.',
      status: 'proposed',
    })

    await cascade.cascadeImplementationStart(TENANT_ID, 'imprun_term', {
      organizationId: ORG_ID,
    })

    expect(
      mocks.store.executionNotices.map((n) => n.recipientExecutionId)
    ).toEqual(['agex_live_orch'])
  })

  it('matches only real decisionTargetTypeSchema enum values (brief and phase, never step/run-step/plan-phase)', async () => {
    seedPhase({ id: 'pphase_enum', planId: 'wpg_1', status: 'planned' })
    seedStep({ id: 'impstp_enum', runId: 'imprun_1', status: 'planned' })
    seedBrief({
      id: 'impbrf_enum',
      runId: 'imprun_1',
      phaseId: 'pphase_enum',
      stepId: 'impstp_enum',
      status: 'ready',
    })
    seedDecision({
      id: 'impdec_bogus',
      planId: 'wpg_1',
      runId: null,
      phaseId: null,
      stepId: null,
      number: 10,
      title: 'OPEN: Bogus target ref',
      kind: 'open-question',
      bodyMarkdown: 'Default: ignored.',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_real_phase_ref',
      planId: 'wpg_1',
      runId: null,
      phaseId: null,
      stepId: null,
      number: 11,
      title: 'OPEN: Real phase ref',
      kind: 'open-question',
      bodyMarkdown: 'Default: matched.',
      status: 'proposed',
    })
    mocks.store.decisionReferences.push(
      {
        tenantId: TENANT_ID,
        decisionId: 'impdec_bogus',
        targetType: 'plan-phase',
        targetId: 'pphase_enum',
      },
      {
        tenantId: TENANT_ID,
        decisionId: 'impdec_bogus',
        targetType: 'run-step',
        targetId: 'impstp_enum',
      },
      {
        tenantId: TENANT_ID,
        decisionId: 'impdec_bogus',
        targetType: 'step',
        targetId: 'impstp_enum',
      },
      {
        tenantId: TENANT_ID,
        decisionId: 'impdec_real_phase_ref',
        targetType: 'phase',
        targetId: 'pphase_enum',
      }
    )

    const blockers = await cascade.findOpenDecisionBlockersForBrief(TENANT_ID, {
      id: 'impbrf_enum',
      runId: 'imprun_1',
      phaseId: 'pphase_enum',
      stepId: 'impstp_enum',
    })

    expect(blockers.map((b) => b.decisionId)).toEqual(['impdec_real_phase_ref'])
    expect(mocks.prisma.decisionReference.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT_ID,
        OR: [
          { targetType: 'brief', targetId: 'impbrf_enum' },
          { targetType: 'phase', targetId: 'pphase_enum' },
        ],
      },
      select: { decisionId: true },
    })
  })

  it('shares TRANSITIONS_TO_VERIFYING from delivery.lifecycle with valid run transitions', () => {
    for (const [start, hops] of Object.entries(
      lifecycle.TRANSITIONS_TO_VERIFYING
    )) {
      let current = start as Parameters<typeof lifecycle.canTransitionRun>[0]
      for (const next of hops) {
        expect(lifecycle.canTransitionRun(current, next)).toBe(true)
        current = next
      }
      expect(current).toBe('verifying')
    }
  })
})

describe('decision-approval policy in cascadeImplementationStart', () => {
  beforeEach(() => {
    mocks.updateDecision.mockImplementation(actualPlanService.updateDecision)
  })

  it('leaves agreed Decisions proposed and sends one decision.blocked notice to the Run orchestrator under a human decisionApproval policy', async () => {
    mocks.store.decisionApprovalPolicies.set(PROJECT_ID, 'human')
    seedPlan({ id: 'wpg_human', status: 'draft' })
    seedPhase({ id: 'pphase_human', planId: 'wpg_human', status: 'planned' })
    seedRun({
      id: 'imprun_human',
      projectId: PROJECT_ID,
      issueId: 'iss_1',
      planId: 'wpg_human',
      status: 'proposed',
    })
    seedExecution({
      id: 'agex_orch_live',
      runId: 'imprun_human',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedExecution({
      id: 'agex_orch_finished',
      runId: 'imprun_human',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'completed',
    })
    seedExecution({
      id: 'agex_worker_1',
      runId: 'imprun_human',
      briefId: 'impbrf_1',
      parentExecutionId: 'agex_orch_live',
      role: 'implementer',
      status: 'running',
    })
    seedDecision({
      id: 'impdec_run_agreed',
      projectId: PROJECT_ID,
      runId: 'imprun_human',
      planId: null,
      number: 1,
      title: 'Use Postgres advisory locks',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_plan_agreed',
      projectId: PROJECT_ID,
      runId: null,
      planId: 'wpg_human',
      phaseId: 'pphase_human',
      number: 2,
      title: 'Keep queue payloads typed',
      status: 'proposed',
    })

    const res = await cascade.cascadeBriefExecutionBound(
      TENANT_ID,
      'imprun_human',
      'agex_worker_1',
      { organizationId: ORG_ID }
    )

    expect(res).toEqual({
      runStatusHops: ['planning', 'ready', 'implementing'],
      activatedPlanIds: ['wpg_human'],
      acceptedDecisionIds: [],
      openDecisionIds: [],
      blockedBriefs: [],
    })

    // Run advanced and Plan activated, while agreed Decisions stayed proposed.
    expect(mocks.store.runs.get('imprun_human')!.status).toBe('implementing')
    expect(mocks.store.plans.get('wpg_human')!.status).toBe('active')
    expect(mocks.store.decisions.get('impdec_run_agreed')!.status).toBe(
      'proposed'
    )
    expect(mocks.store.decisions.get('impdec_plan_agreed')!.status).toBe(
      'proposed'
    )
    expect(
      mocks.store.deliveryEvents.filter(
        (event) => event.eventType === 'decision.accepted'
      )
    ).toHaveLength(0)

    // updateDecision received explicit verifiedPersonId: null for every agreed Decision.
    expect(mocks.updateDecision).toHaveBeenCalledTimes(2)
    expect(mocks.updateDecision).toHaveBeenCalledWith(
      ORG_ID,
      'impdec_run_agreed',
      { status: 'accepted' },
      { verifiedPersonId: null, actorUserId: null }
    )
    expect(mocks.updateDecision).toHaveBeenCalledWith(
      ORG_ID,
      'impdec_plan_agreed',
      { status: 'accepted' },
      { verifiedPersonId: null, actorUserId: null }
    )

    // Exactly one decision.blocked notice sent to the live orchestrator only.
    expect(mocks.store.executionNotices).toHaveLength(1)
    const notice = mocks.store.executionNotices[0]!
    expect(notice.recipientExecutionId).toBe('agex_orch_live')
    expect(notice.subjectExecutionId).toBeNull()
    expect(notice.kind).toBe('decision.blocked')
    expect(notice.seenAt).toBeNull()
    expect(notice.summary.length).toBeLessThanOrEqual(300)
    expect(notice.summary).toContain('decisionApproval')
    expect(notice.summary).toContain('human')
    expect(notice.summary).toContain('#0001 (impdec_run_agreed)')
    expect(notice.summary).toContain('#0002 (impdec_plan_agreed)')
    expect(notice.payload).toEqual({
      runId: 'imprun_human',
      projectId: PROJECT_ID,
      briefId: null,
      briefKey: null,
      reason: 'decision-approval-policy',
      policy: 'human',
      policySetting: 'decisionApproval',
      policyMessage: 'This project requires a person to approve decisions.',
      decisionIds: ['impdec_run_agreed', 'impdec_plan_agreed'],
      decisions: [
        {
          decisionId: 'impdec_run_agreed',
          displayId: '#0001',
          title: 'Use Postgres advisory locks',
        },
        {
          decisionId: 'impdec_plan_agreed',
          displayId: '#0002',
          title: 'Keep queue payloads typed',
        },
      ],
    })

    // Replaying cascadeImplementationStart does not duplicate the notice or accept Decisions.
    const replay = await cascade.cascadeImplementationStart(
      TENANT_ID,
      'imprun_human',
      { organizationId: ORG_ID }
    )
    expect(replay.acceptedDecisionIds).toEqual([])
    expect(mocks.store.executionNotices).toHaveLength(1)
    expect(mocks.store.decisions.get('impdec_run_agreed')!.status).toBe(
      'proposed'
    )
    expect(mocks.store.decisions.get('impdec_plan_agreed')!.status).toBe(
      'proposed'
    )
  })

  it('leaves Decisions proposed when an agent starts implementation', async () => {
    mocks.store.decisionApprovalPolicies.set(PROJECT_ID, 'agent')
    seedPlan({ id: 'wpg_agent', status: 'draft' })
    seedRun({
      id: 'imprun_agent',
      projectId: PROJECT_ID,
      issueId: 'iss_1',
      planId: 'wpg_agent',
      status: 'proposed',
    })
    seedExecution({
      id: 'agex_orch_agent',
      runId: 'imprun_agent',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedExecution({
      id: 'agex_worker_agent',
      runId: 'imprun_agent',
      briefId: 'impbrf_1',
      parentExecutionId: 'agex_orch_agent',
      role: 'implementer',
      status: 'running',
    })
    seedDecision({
      id: 'impdec_agent_run',
      projectId: PROJECT_ID,
      runId: 'imprun_agent',
      number: 1,
      title: 'Use Postgres advisory locks',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_agent_plan',
      projectId: PROJECT_ID,
      runId: null,
      planId: 'wpg_agent',
      number: 2,
      title: 'Keep queue payloads typed',
      status: 'proposed',
    })

    const res = await cascade.cascadeBriefExecutionBound(
      TENANT_ID,
      'imprun_agent',
      'agex_worker_agent',
      { organizationId: ORG_ID }
    )

    expect(res).toEqual({
      runStatusHops: ['planning', 'ready', 'implementing'],
      activatedPlanIds: ['wpg_agent'],
      acceptedDecisionIds: [],
      openDecisionIds: [],
      blockedBriefs: [],
    })
    expect(mocks.store.decisions.get('impdec_agent_run')!.status).toBe(
      'proposed'
    )
    expect(mocks.store.decisions.get('impdec_agent_plan')!.status).toBe(
      'proposed'
    )
    expect(
      mocks.store.deliveryEvents
        .filter((event) => event.eventType === 'decision.accepted')
        .map((event) => event.subjectId)
        .sort()
    ).toEqual([])
    expect(mocks.store.executionNotices).toHaveLength(1)
  })

  it('lets a verified person accept agreed Decisions as implementation starts', async () => {
    seedPlan({ id: 'wpg_default', status: 'draft' })
    seedRun({
      id: 'imprun_default',
      projectId: PROJECT_ID,
      issueId: 'iss_1',
      planId: 'wpg_default',
      status: 'proposed',
    })
    seedExecution({
      id: 'agex_worker_default',
      runId: 'imprun_default',
      briefId: 'impbrf_1',
      role: 'implementer',
      status: 'running',
    })
    seedDecision({
      id: 'impdec_default_run',
      projectId: PROJECT_ID,
      runId: 'imprun_default',
      number: 1,
      title: 'Default policy decision',
      status: 'proposed',
    })

    const res = await cascade.cascadeImplementationStart(
      TENANT_ID,
      'imprun_default',
      { organizationId: ORG_ID, verifiedPersonId: 'usr_reviewer' }
    )

    expect(res?.acceptedDecisionIds).toEqual(['impdec_default_run'])
    expect(mocks.store.decisions.get('impdec_default_run')!.status).toBe(
      'accepted'
    )
    expect(mocks.store.executionNotices).toHaveLength(0)
  })

  it('keeps human-policy notice separate from open-Decision blocker notices and caps summary at 300 chars', async () => {
    mocks.store.decisionApprovalPolicies.set(PROJECT_ID, 'human')
    seedPlan({ id: 'wpg_many', status: 'draft' })
    seedPhase({ id: 'pphase_many', planId: 'wpg_many', status: 'planned' })
    seedRun({
      id: 'imprun_many',
      projectId: PROJECT_ID,
      issueId: 'iss_1',
      planId: 'wpg_many',
      status: 'proposed',
    })
    seedBrief({
      id: 'impbrf_many',
      key: '01-many',
      runId: 'imprun_many',
      phaseId: 'pphase_many',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_orch_many',
      runId: 'imprun_many',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedDecision({
      id: 'impdec_open_one',
      projectId: PROJECT_ID,
      planId: 'wpg_many',
      phaseId: 'pphase_many',
      runId: null,
      number: 1,
      title: 'OPEN: Retention policy',
      kind: 'open-question',
      bodyMarkdown: 'Default: 30 days.',
      status: 'proposed',
    })
    for (let i = 2; i <= 9; i += 1) {
      seedDecision({
        id: `impdec_agreed_${i}`,
        projectId: PROJECT_ID,
        planId: 'wpg_many',
        runId: null,
        number: i,
        title: `Architecture decision number ${i} with a long descriptive title`,
        status: 'proposed',
      })
    }

    const res = await cascade.cascadeImplementationStart(
      TENANT_ID,
      'imprun_many',
      { organizationId: ORG_ID }
    )

    expect(res.acceptedDecisionIds).toEqual([])
    expect(res.openDecisionIds).toEqual(['impdec_open_one'])
    expect(res.blockedBriefs.map((brief) => brief.briefId)).toEqual([
      'impbrf_many',
    ])

    // One notice for the open Decision on the Brief + one summary notice for the 8 policy-blocked Decisions.
    expect(mocks.store.executionNotices).toHaveLength(2)
    const policyNotice = mocks.store.executionNotices.find(
      (notice) => notice.payload.reason === 'decision-approval-policy'
    )
    expect(policyNotice).toBeDefined()
    expect(policyNotice!.kind).toBe('decision.blocked')
    expect(policyNotice!.recipientExecutionId).toBe('agex_orch_many')
    expect(policyNotice!.summary.length).toBeLessThanOrEqual(300)
    expect(policyNotice!.summary).toContain('human')
    expect(policyNotice!.summary).toContain('more).')
    expect(policyNotice!.payload.decisionIds).toHaveLength(8)
  })

  it('rejects systemActor approval in updateDecision under human policy while still allowing a person', async () => {
    mocks.store.decisionApprovalPolicies.set(PROJECT_ID, 'human')
    seedRun({ id: 'imprun_direct', projectId: PROJECT_ID, status: 'implementing' })
    seedDecision({
      id: 'impdec_direct',
      projectId: PROJECT_ID,
      runId: 'imprun_direct',
      status: 'proposed',
    })

    const systemResult = await actualPlanService.updateDecision(
      ORG_ID,
      'impdec_direct',
      { status: 'accepted' },
      { systemActor: true, verifiedPersonId: null }
    )
    expect(systemResult.data).toBeNull()
    expect(systemResult.error?.code).toBe('projects/decision-approval-required')
    expect(mocks.store.decisions.get('impdec_direct')!.status).toBe('proposed')

    const personResult = await actualPlanService.updateDecision(
      ORG_ID,
      'impdec_direct',
      { status: 'accepted' },
      { verifiedPersonId: 'usr_person' }
    )
    expect(personResult.error).toBeNull()
    expect(personResult.data?.status).toBe('accepted')
    expect(mocks.store.decisions.get('impdec_direct')!.status).toBe('accepted')
  })

  it('does not emit an approval-policy notice when updateDecision fails for a non-policy error', async () => {
    seedRun({ id: 'imprun_err', projectId: PROJECT_ID, status: 'proposed' })
    seedExecution({
      id: 'agex_orch_err',
      runId: 'imprun_err',
      briefId: null,
      parentExecutionId: null,
      role: 'orchestrator',
      status: 'running',
    })
    seedDecision({
      id: 'impdec_err',
      projectId: PROJECT_ID,
      runId: 'imprun_err',
      status: 'proposed',
    })
    mocks.updateDecision.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/run-immutable',
        message: 'Run is immutable.',
        httpStatus: 409,
      },
    })

    const res = await cascade.cascadeImplementationStart(
      TENANT_ID,
      'imprun_err',
      { organizationId: ORG_ID }
    )

    expect(res.acceptedDecisionIds).toEqual([])
    expect(mocks.store.executionNotices).toHaveLength(0)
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

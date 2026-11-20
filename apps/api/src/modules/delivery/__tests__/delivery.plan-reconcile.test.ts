import { beforeEach, describe, expect, it, vi } from 'vitest'

type MockPlan = {
  id: string
  tenantId: string
  projectId: string
  key: string
  title: string
  status: string | null
  updatedAt: bigint
}

type MockPlanAssociation = {
  tenantId: string
  projectId: string
  planId: string
  targetType: string
  targetId: string
  relation: string
}

type MockPlanPhase = {
  id: string
  tenantId: string
  projectId: string
  planId: string
  number: number
  title: string
  status: string
  position: number
  updatedAt: bigint
}

type MockRun = {
  id: string
  tenantId: string
  projectId: string
  issueId: string
  planId: string | null
  number: number
  title: string
  status: string
  result: string | null
  createdByUserId: string | null
  startedAt: bigint | null
  completedAt: bigint | null
  updatedAt: bigint
}

type MockRunStep = {
  id: string
  tenantId: string
  runId: string
  key: string
  title: string
  sourceRef: string | null
  position: number
  status: string
  finishedAt: bigint | null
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
  runId: string | null
  planId: string | null
  phaseId: string | null
  stepId: string | null
  number: number | null
  title: string
  kind: string
  decisionMarkdown: string
  status: string
}

type MockDecisionReference = {
  tenantId: string
  decisionId: string
  targetType: string
  targetId: string
}

type MockGoal = {
  id: string
  tenantId: string
  projectId: string
  key: string
  name: string
  status: string
  completedAt: bigint | null
  deletedAt: bigint | null
  updatedAt: bigint
}

type MockIssue = {
  id: string
  tenantId: string
  projectId: string
  identifier: string
  title: string
  goalId: string | null
  status: string
  category: string
  archivedAt?: bigint | null
  deletedAt: bigint | null
}

type MockDevLink = {
  id: string
  tenantId: string
  workItemId: string
  kind: string
  runId: string | null
  url: string
  state: string | null
  codePullRequestState?: string | null
}

const TENANT_ID = 'prjten_1'
const ORG_ID = 'org_1'
const PROJECT_ID = 'prj_1'
const T0 = 1700000000n

const mocks = vi.hoisted(() => {
  const store = {
    tenants: new Map<string, { id: string; organizationId: string }>(),
    projects: new Set<string>(),
    plans: new Map<string, MockPlan>(),
    planAssociations: [] as MockPlanAssociation[],
    phases: new Map<string, MockPlanPhase>(),
    runs: new Map<string, MockRun>(),
    steps: new Map<string, MockRunStep>(),
    briefs: new Map<string, MockBrief>(),
    executions: new Map<string, MockExecution>(),
    decisions: new Map<string, MockDecision>(),
    decisionReferences: [] as MockDecisionReference[],
    executionNotices: [] as Array<Record<string, unknown>>,
    goals: new Map<string, MockGoal>(),
    issues: new Map<string, MockIssue>(),
    devLinks: [] as MockDevLink[],
    deliveryEvents: [] as Array<Record<string, unknown>>,
    activityEvents: [] as Array<Record<string, unknown>>,
    goalEvents: [] as Array<Record<string, unknown>>,
    stepCounter: 0,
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
    plan: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string
            id?: string
            projectId?: string
            OR?: Array<{ id?: string; key?: string }>
          }
        }) => {
          for (const row of store.plans.values()) {
            if (row.tenantId !== where.tenantId) continue
            if (where.projectId && row.projectId !== where.projectId) continue
            if (where.id && row.id !== where.id) continue
            if (
              where.OR &&
              !where.OR.some(
                (clause) =>
                  (clause.id && row.id === clause.id) ||
                  (clause.key && row.key === clause.key)
              )
            ) {
              continue
            }
            return { ...row }
          }
          return null
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            tenantId: string
            projectId?: string
            id?: { in: string[] }
            status?: string
          }
        }) => {
          return [...store.plans.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.projectId === undefined ||
                  row.projectId === where.projectId) &&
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
            projectId?: string
            OR?: Array<{ targetType: string; targetId: string }>
          }
        }) => {
          return store.planAssociations
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.projectId === undefined ||
                  row.projectId === where.projectId) &&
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
          where: { tenantId: string; planId?: string | { in: string[] } }
        }) => {
          return [...store.phases.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                matchesIn(row.planId, where.planId)
            )
            .sort((a, b) => a.number - b.number || a.position - b.position)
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
          where: { tenantId: string; projectId?: string; planId?: string }
        }) => {
          return [...store.runs.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.projectId === undefined ||
                  row.projectId === where.projectId) &&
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
      findMany: vi.fn(
        async ({ where }: { where: { tenantId: string; runId?: string } }) => {
          return [...store.steps.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.runId === undefined || row.runId === where.runId)
            )
            .sort((a, b) => a.position - b.position)
            .map((row) => ({ ...row }))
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
          data: Array<Record<string, unknown>>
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
            store.executionNotices.push({ seenAt: null, ...item })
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
              !String(notice.dedupeKey ?? '').startsWith(
                where.dedupeKey.startsWith
              )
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
          where: {
            tenantId: string
            id?: string
            projectId?: string
            deletedAt?: null
            OR?: Array<{ id?: string; key?: string; name?: string }>
          }
        }) => {
          for (const row of store.goals.values()) {
            if (row.tenantId !== where.tenantId) continue
            if (where.projectId && row.projectId !== where.projectId) continue
            if (where.deletedAt === null && row.deletedAt !== null) continue
            if (where.id && row.id !== where.id) continue
            if (
              where.OR &&
              !where.OR.some(
                (clause) =>
                  (clause.id && row.id === clause.id) ||
                  (clause.key && row.key === clause.key) ||
                  (clause.name && row.name === clause.name)
              )
            ) {
              continue
            }
            return { ...row }
          }
          return null
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; projectId?: string; deletedAt?: null }
        }) => {
          return [...store.goals.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.projectId === undefined ||
                  row.projectId === where.projectId) &&
                (where.deletedAt !== null || row.deletedAt === null)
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
            projectId?: string
            goalId?: string
            deletedAt?: null
            archivedAt?: null
          }
        }) => {
          return [...store.issues.values()]
            .filter(
              (row) =>
                row.tenantId === where.tenantId &&
                (where.projectId === undefined ||
                  row.projectId === where.projectId) &&
                (where.goalId === undefined || row.goalId === where.goalId) &&
                (where.deletedAt !== null || row.deletedAt === null) &&
                (where.archivedAt !== null || (row.archivedAt ?? null) === null)
            )
            .map((row) => ({
              ...row,
              archivedAt: row.archivedAt ?? null,
              workflowState: { category: row.category },
            }))
        }
      ),
    },
    workItemDevelopmentLink: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; workItemId: string; kind?: string }
        }) => {
          return store.devLinks
            .filter(
              (link) =>
                link.tenantId === where.tenantId &&
                link.workItemId === where.workItemId &&
                (where.kind === undefined || link.kind === where.kind)
            )
            .map((link) => ({
              id: link.id,
              runId: link.runId,
              url: link.url,
              state: link.state,
              codePullRequest: link.codePullRequestState
                ? { state: link.codePullRequestState }
                : null,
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
    resolveTenant: vi.fn(),
    retrieveProjectInTenant: vi.fn(),
    linksUpdate: vi.fn(),
    findPlanByRefInProject: vi.fn(),
    findPlanSummary: vi.fn(),
    listProjectPlanSummaries: vi.fn(),
    listProjectPlanAssociations: vi.fn(),
    listPlanPhaseSummaries: vi.fn(),
    listPlanPhaseIdsForPlans: vi.fn(),
    listSteps: vi.fn(),
    createStep: vi.fn(),
    updateBrief: vi.fn(),
    updateDecision: vi.fn(),
    updateRun: vi.fn(),
    completeRun: vi.fn(),
    transitionForDelivery: vi.fn(),
    createIssueTransaction: vi.fn((tx: unknown) => ({ transactionClient: tx })),
    appendOutboxEvent: vi.fn(),
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveProjectInTenant: mocks.retrieveProjectInTenant,
}))
vi.mock('../../plans/index.js', () => ({
  linksUpdate: mocks.linksUpdate,
  findPlanByRefInProject: mocks.findPlanByRefInProject,
  findPlanSummary: mocks.findPlanSummary,
  listProjectPlanSummaries: mocks.listProjectPlanSummaries,
  listProjectPlanAssociations: mocks.listProjectPlanAssociations,
  listPlanPhaseSummaries: mocks.listPlanPhaseSummaries,
  listPlanPhaseIdsForPlans: mocks.listPlanPhaseIdsForPlans,
}))
vi.mock('../delivery.plan-service.js', () => ({
  listSteps: mocks.listSteps,
  createStep: mocks.createStep,
  updateBrief: mocks.updateBrief,
  updateDecision: mocks.updateDecision,
}))
vi.mock('../delivery.service.js', () => ({
  updateRun: mocks.updateRun,
  completeRun: mocks.completeRun,
}))
vi.mock('../../issues/index.js', () => ({
  transitionForDelivery: mocks.transitionForDelivery,
  createIssueTransaction: mocks.createIssueTransaction,
}))
vi.mock('../../automation/index.js', () => ({
  appendOutboxEvent: mocks.appendOutboxEvent,
}))

const { reconcileProjectPlans, detectSuspectedDuplicateIssues } = await import(
  '../delivery.plan-reconcile.js'
)

function resetStore() {
  const { store } = mocks
  store.tenants.clear()
  store.projects.clear()
  store.plans.clear()
  store.planAssociations.length = 0
  store.phases.clear()
  store.runs.clear()
  store.steps.clear()
  store.briefs.clear()
  store.executions.clear()
  store.decisions.clear()
  store.decisionReferences.length = 0
  store.executionNotices.length = 0
  store.goals.clear()
  store.issues.clear()
  store.devLinks.length = 0
  store.deliveryEvents.length = 0
  store.activityEvents.length = 0
  store.goalEvents.length = 0
  store.stepCounter = 0

  store.tenants.set(TENANT_ID, { id: TENANT_ID, organizationId: ORG_ID })
  store.projects.add(PROJECT_ID)
}

function seedGoal(overrides: Partial<MockGoal> = {}): MockGoal {
  const row: MockGoal = {
    id: 'ms_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    key: 'goal-1',
    name: 'Goal 1',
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
    identifier: 'PROJ-1',
    title: 'Issue 1',
    goalId: null,
    status: 'in-progress',
    category: 'started',
    deletedAt: null,
    ...overrides,
  }
  mocks.store.issues.set(row.id, row)
  return row
}

function seedPlan(overrides: Partial<MockPlan> = {}): MockPlan {
  const row: MockPlan = {
    id: 'wpg_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    key: 'plan-1',
    title: 'Plan 1',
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
    projectId: PROJECT_ID,
    planId: 'wpg_1',
    number: 1,
    title: 'Phase 1',
    status: 'planned',
    position: 1,
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.phases.set(row.id, row)
  return row
}

function seedRun(overrides: Partial<MockRun> = {}): MockRun {
  const row: MockRun = {
    id: 'imprun_1',
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    issueId: 'iss_1',
    planId: 'wpg_1',
    number: 1,
    title: 'Run 1',
    status: 'proposed',
    result: null,
    createdByUserId: 'usr_1',
    startedAt: null,
    completedAt: null,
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
    key: 'phase-1',
    title: 'Phase 1',
    sourceRef: 'pphase_1',
    position: 1,
    status: 'planned',
    finishedAt: null,
    updatedAt: T0,
    ...overrides,
  }
  mocks.store.steps.set(row.id, row)
  return row
}

function seedBrief(overrides: Partial<MockBrief> = {}): MockBrief {
  const row: MockBrief = {
    id: 'impbrf_1',
    tenantId: TENANT_ID,
    runId: 'imprun_1',
    key: '01-work',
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
    status: 'completed',
    reportResult: 'completed',
    reports: [{ status: 'final', result: 'completed' }],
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
    planId: 'wpg_1',
    phaseId: null,
    stepId: null,
    number: 1,
    title: 'Agreed decision',
    kind: 'decision',
    decisionMarkdown: 'Use server cascade.',
    status: 'proposed',
    ...overrides,
  }
  mocks.store.decisions.set(row.id, row)
  return row
}

function seedProj243Fixture() {
  seedGoal({
    id: 'ms_243',
    key: 'agent-context-not-tool-list',
    name: 'Agent context not tool list',
    status: 'open',
  })
  seedIssue({
    id: 'iss_243',
    identifier: 'PROJ-243',
    title: 'MCP tool surface',
    goalId: 'ms_243',
    status: 'done',
    category: 'completed',
  })
  seedPlan({
    id: 'wpg_243',
    key: 'mcp-tool-surface',
    title: 'MCP tool surface',
    status: 'draft',
  })
  seedPhase({ id: 'pphase_1', planId: 'wpg_243', number: 1, title: 'Phase 1', status: 'planned' })
  seedPhase({ id: 'pphase_2', planId: 'wpg_243', number: 2, title: 'Phase 2', status: 'planned' })
  seedPhase({ id: 'pphase_3', planId: 'wpg_243', number: 3, title: 'Phase 3', status: 'planned' })
  seedRun({
    id: 'imprun_243',
    issueId: 'iss_243',
    planId: 'wpg_243',
    title: 'MCP tool surface run',
    status: 'proposed',
    result: null,
  })
  // Phase 1 and 2 have existing planned steps; phase 3 is missing a RunStep.
  seedStep({
    id: 'impstp_1',
    runId: 'imprun_243',
    key: 'phase-1',
    title: 'Phase 1',
    sourceRef: 'pphase_1',
    position: 1,
    status: 'planned',
  })
  seedStep({
    id: 'impstp_2',
    runId: 'imprun_243',
    key: 'phase-2',
    title: 'Phase 2',
    sourceRef: 'pphase_2',
    position: 2,
    status: 'planned',
  })
  seedBrief({
    id: 'impbrf_1',
    runId: 'imprun_243',
    key: '01-gateway',
    stepId: 'impstp_1',
    phaseId: 'pphase_1',
    status: 'ready',
  })
  seedBrief({
    id: 'impbrf_2',
    runId: 'imprun_243',
    key: '02-policy',
    stepId: 'impstp_2',
    phaseId: 'pphase_2',
    status: 'ready',
  })
  seedBrief({
    id: 'impbrf_3',
    runId: 'imprun_243',
    key: '03-tests',
    stepId: null, // Backfilled once phase-3 step is mirrored
    phaseId: 'pphase_3',
    status: 'ready',
  })
  // Brief 1: completed execution
  seedExecution({
    id: 'agex_1',
    runId: 'imprun_243',
    briefId: 'impbrf_1',
    status: 'completed',
    reportResult: 'completed',
    reports: [{ status: 'final', result: 'completed' }],
  })
  // Brief 2: failed attempt then retried completed attempt
  seedExecution({
    id: 'agex_2_fail',
    runId: 'imprun_243',
    briefId: 'impbrf_2',
    status: 'failed',
    reportResult: 'failed',
    reports: [{ status: 'final', result: 'failed' }],
  })
  seedExecution({
    id: 'agex_2_ok',
    runId: 'imprun_243',
    briefId: 'impbrf_2',
    status: 'completed',
    reportResult: 'completed',
    reports: [{ status: 'final', result: 'completed' }],
  })
  // Brief 3: completed execution
  seedExecution({
    id: 'agex_3',
    runId: 'imprun_243',
    briefId: 'impbrf_3',
    status: 'completed',
    reportResult: 'completed',
    reports: [{ status: 'final', result: 'completed' }],
  })
  seedDecision({
    id: 'impdec_1',
    runId: null,
    planId: 'wpg_243',
    number: 1,
    title: 'Six gateway tools',
    status: 'proposed',
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  resetStore()

  mocks.resolveTenant.mockImplementation(async (orgId: string) =>
    orgId === ORG_ID ? { id: TENANT_ID, organizationId: ORG_ID } : null
  )
  mocks.retrieveProjectInTenant.mockImplementation(
    async (_tenantId: string, projectId: string) =>
      mocks.store.projects.has(projectId) ? { id: projectId } : null
  )
  mocks.findPlanByRefInProject.mockImplementation(
    async (tenantId: string, projectId: string, planRef: string) =>
      mocks.prisma.plan.findFirst({
        where: {
          tenantId,
          projectId,
          OR: [{ id: planRef }, { key: planRef }],
        },
      })
  )
  mocks.findPlanSummary.mockImplementation(
    async (tenantId: string, planId: string) =>
      mocks.prisma.plan.findFirst({
        where: { tenantId, id: planId },
      })
  )
  mocks.listProjectPlanSummaries.mockImplementation(
    async (tenantId: string, projectId: string) =>
      mocks.prisma.plan.findMany({
        where: { tenantId, projectId },
      })
  )
  mocks.listProjectPlanAssociations.mockImplementation(
    async (tenantId: string, projectId: string) =>
      mocks.prisma.planAssociation.findMany({
        where: { tenantId, projectId },
      })
  )
  mocks.listPlanPhaseSummaries.mockImplementation(
    async (tenantId: string, planId: string) =>
      mocks.prisma.planPhase.findMany({
        where: { tenantId, planId },
      })
  )
  mocks.listPlanPhaseIdsForPlans.mockImplementation(
    async (tenantId: string, planIds: string[]) =>
      planIds.length === 0
        ? []
        : mocks.prisma.planPhase.findMany({
            where: { tenantId, planId: { in: planIds } },
          })
  )
  mocks.linksUpdate.mockImplementation(
    async (
      _orgId: string,
      projectId: string,
      planId: string,
      links: Array<{ targetType: string; targetId: string; relation: string }>
    ) => {
      mocks.store.planAssociations = mocks.store.planAssociations.filter(
        (a) => a.planId !== planId
      )
      for (const link of links) {
        mocks.store.planAssociations.push({
          tenantId: TENANT_ID,
          projectId,
          planId,
          ...link,
        })
      }
      return { data: { id: planId, associations: links }, error: null }
    }
  )
  mocks.listSteps.mockImplementation(async (_orgId: string, runId: string) => ({
    data: [...mocks.store.steps.values()]
      .filter((s) => s.runId === runId)
      .sort((a, b) => a.position - b.position),
    error: null,
  }))
  mocks.createStep.mockImplementation(
    async (
      _orgId: string,
      runId: string,
      body: { key: string; title: string; sourceRef?: string; position?: number }
    ) => {
      mocks.store.stepCounter += 1
      const id = `impstp_new_${mocks.store.stepCounter}`
      const row: MockRunStep = {
        id,
        tenantId: TENANT_ID,
        runId,
        key: body.key,
        title: body.title,
        sourceRef: body.sourceRef ?? null,
        position: body.position ?? mocks.store.stepCounter,
        status: 'planned',
        finishedAt: null,
        updatedAt: T0,
      }
      mocks.store.steps.set(id, row)
      return { data: { ...row }, error: null }
    }
  )
  mocks.updateBrief.mockImplementation(
    async (_orgId: string, briefId: string, body: { stepId?: string | null }) => {
      const existing = mocks.store.briefs.get(briefId)
      if (!existing) return { data: null, error: { code: 'not-found', message: 'not found' } }
      if (body.stepId !== undefined) existing.stepId = body.stepId
      return { data: { ...existing }, error: null }
    }
  )
  mocks.updateDecision.mockImplementation(
    async (_orgId: string, decisionId: string, body: { status?: string }) => {
      const existing = mocks.store.decisions.get(decisionId)
      if (!existing) return { data: null, error: { code: 'not-found', message: 'not found' } }
      if (body.status) existing.status = body.status
      return { data: { ...existing }, error: null }
    }
  )
  mocks.updateRun.mockImplementation(
    async (_orgId: string, runId: string, body: { status?: string }) => {
      const existing = mocks.store.runs.get(runId)
      if (!existing) return { data: null, error: { code: 'not-found', message: 'not found' } }
      if (body.status) existing.status = body.status
      return { data: { ...existing }, error: null }
    }
  )
  mocks.completeRun.mockImplementation(
    async (
      _orgId: string,
      runId: string,
      body: {
        result?: string | null
        completionSummary?: string | null
        finalizingExecutionId?: string | null
      },
      humanUserId: string | null = null,
      systemInterruption = false,
      _transaction?: unknown,
      systemActor = false
    ) => {
      const existing = mocks.store.runs.get(runId)
      if (!existing) return { data: null, error: { code: 'not-found', message: 'not found' } }
      if (
        !body.finalizingExecutionId &&
        !humanUserId &&
        !systemInterruption &&
        !systemActor
      ) {
        return {
          data: null,
          error: {
            code: 'projects/execution-required',
            message: 'Execution or system actor required.',
          },
        }
      }
      existing.status = 'completed'
      existing.result = body.result ?? 'completed'
      existing.completedAt = T0
      const actorType = body.finalizingExecutionId
        ? 'execution'
        : humanUserId
          ? 'user'
          : 'system'
      mocks.store.deliveryEvents.push({
        runId,
        type: 'delivery.finalized',
        actorType,
        actorUserId: humanUserId ?? null,
        executionId: body.finalizingExecutionId ?? null,
      })
      return { data: { ...existing }, error: null }
    }
  )
  mocks.transitionForDelivery.mockImplementation(
    async (_orgId: string, issueId: string, category: 'started' | 'completed') => {
      const issue = mocks.store.issues.get(issueId)
      if (!issue) return { data: null, error: { code: 'not-found', message: 'not found' } }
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

describe('plan.reconcile', () => {
  it('defaults dryRun to true, reports every planned change, and mutates nothing', async () => {
    seedProj243Fixture()

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID)
    expect(res.error).toBeNull()
    expect(res.data!.dryRun).toBe(true)
    expect(res.data!.changes.length).toBeGreaterThan(0)

    // Reports missing Plan links, missing RunStep, Brief backfill, Run/Plan/Decision/Brief/Step/Phase/Goal cascades.
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'plan:wpg_243',
        from: null,
        to: 'link:issue:iss_243:plans',
      })
    )
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'plan:wpg_243',
        from: null,
        to: 'link:goal:ms_243:primary_plan',
      })
    )
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'step:imprun_243:phase-3',
        from: null,
        to: 'planned',
      })
    )
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'decision:impdec_1',
        from: 'proposed',
        to: 'accepted',
      })
    )
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'brief:impbrf_1',
        from: 'ready',
        to: 'completed',
      })
    )
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'run:imprun_243',
        to: 'completed',
      })
    )
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'plan:wpg_243',
        to: 'completed',
      })
    )
    expect(res.data!.changes).toContainEqual(
      expect.objectContaining({
        record: 'goal:ms_243',
        from: 'open',
        to: 'completed',
      })
    )

    // Zero writes performed during dryRun.
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.createStep).not.toHaveBeenCalled()
    expect(mocks.updateBrief).not.toHaveBeenCalled()
    expect(mocks.updateDecision).not.toHaveBeenCalled()
    expect(mocks.updateRun).not.toHaveBeenCalled()
    expect(mocks.completeRun).not.toHaveBeenCalled()
    expect(mocks.store.runs.get('imprun_243')!.status).toBe('proposed')
    expect(mocks.store.plans.get('wpg_243')!.status).toBe('draft')
    expect(mocks.store.goals.get('ms_243')!.status).toBe('open')
    expect(mocks.store.briefs.get('impbrf_1')!.status).toBe('ready')
    expect(mocks.store.decisions.get('impdec_1')!.status).toBe('proposed')
  })

  it('applies changes on a PROJ-243-shaped fixture until fully completed, and second run reports zero changes', async () => {
    seedProj243Fixture()

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()
    expect(applied.data!.dryRun).toBe(false)
    expect(applied.data!.changes.length).toBeGreaterThan(0)

    // Plan linked to Run, Issue, and Goal.
    expect(mocks.store.planAssociations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          planId: 'wpg_243',
          targetType: 'run',
          targetId: 'imprun_243',
          relation: 'plans',
        }),
        expect.objectContaining({
          planId: 'wpg_243',
          targetType: 'issue',
          targetId: 'iss_243',
          relation: 'plans',
        }),
        expect.objectContaining({
          planId: 'wpg_243',
          targetType: 'goal',
          targetId: 'ms_243',
          relation: 'primary_plan',
        }),
      ])
    )

    // Missing phase-3 RunStep was created via Phase 2 mirror helper and linked to impbrf_3.
    const step3 = [...mocks.store.steps.values()].find(
      (s) => s.key === 'phase-3' && s.sourceRef === 'pphase_3'
    )
    expect(step3).toBeDefined()
    expect(mocks.store.briefs.get('impbrf_3')!.stepId).toBe(step3!.id)

    // Every Brief, Step, PlanPhase, Decision, Run, Plan, and Goal is completed/accepted.
    expect(mocks.store.decisions.get('impdec_1')!.status).toBe('accepted')
    expect(mocks.store.briefs.get('impbrf_1')!.status).toBe('completed')
    expect(mocks.store.briefs.get('impbrf_2')!.status).toBe('completed')
    expect(mocks.store.briefs.get('impbrf_3')!.status).toBe('completed')
    expect(mocks.store.steps.get('impstp_1')!.status).toBe('completed')
    expect(mocks.store.steps.get('impstp_2')!.status).toBe('completed')
    expect(step3!.status).toBe('completed')
    expect(mocks.store.phases.get('pphase_1')!.status).toBe('done')
    expect(mocks.store.phases.get('pphase_2')!.status).toBe('done')
    expect(mocks.store.phases.get('pphase_3')!.status).toBe('done')
    expect(mocks.store.runs.get('imprun_243')!.status).toBe('completed')
    expect(mocks.store.plans.get('wpg_243')!.status).toBe('completed')
    expect(mocks.store.goals.get('ms_243')!.status).toBe('completed')

    // Second run (both dryRun and apply) reports zero changes.
    const secondPreview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(secondPreview.error).toBeNull()
    expect(secondPreview.data!.changes).toEqual([])

    const secondApply = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(secondApply.error).toBeNull()
    expect(secondApply.data!.changes).toEqual([])
  })

  it('completes a Run when a merged PR exists and cascades Issue, Plan, and Goal', async () => {
    seedGoal({ id: 'ms_pr', status: 'open' })
    seedIssue({
      id: 'iss_pr',
      identifier: 'PROJ-276',
      title: 'Database foundations',
      goalId: 'ms_pr',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({ id: 'wpg_pr', status: 'draft' })
    seedRun({
      id: 'imprun_pr',
      issueId: 'iss_pr',
      planId: 'wpg_pr',
      status: 'proposed',
    })
    mocks.store.devLinks.push({
      id: 'dev_pr_1',
      tenantId: TENANT_ID,
      workItemId: 'iss_pr',
      kind: 'pull-request',
      runId: 'imprun_pr',
      url: 'https://github.com/org/repo/pull/979',
      state: 'merged',
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(mocks.store.runs.get('imprun_pr')!.status).toBe('completed')
    expect(mocks.store.issues.get('iss_pr')!.category).toBe('completed')
    expect(mocks.store.plans.get('wpg_pr')!.status).toBe('completed')
    expect(mocks.store.goals.get('ms_pr')!.status).toBe('completed')
  })

  it('does not complete a Run when its Issue is still open and no merged PR exists, and reports a warning', async () => {
    seedGoal({ id: 'ms_open', status: 'open' })
    seedIssue({
      id: 'iss_open',
      identifier: 'PROJ-300',
      title: 'In progress feature',
      goalId: 'ms_open',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({ id: 'wpg_open', status: 'draft' })
    seedRun({
      id: 'imprun_open',
      issueId: 'iss_open',
      planId: 'wpg_open',
      status: 'proposed',
    })
    seedBrief({ id: 'impbrf_open', runId: 'imprun_open', status: 'ready' })
    seedExecution({
      id: 'agex_open',
      runId: 'imprun_open',
      briefId: 'impbrf_open',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(mocks.completeRun).not.toHaveBeenCalled()
    expect(mocks.store.runs.get('imprun_open')!.status).toBe('implementing')
    expect(mocks.store.briefs.get('impbrf_open')!.status).toBe('completed')
    expect(mocks.store.plans.get('wpg_open')!.status).toBe('active')
    expect(mocks.store.goals.get('ms_open')!.status).toBe('open')
    expect(res.data!.warnings).toContainEqual(
      expect.stringContaining('imprun_open')
    )
    expect(res.data!.warnings).toContainEqual(
      expect.stringContaining('no merged pull request')
    )
  })

  it('reports suspected duplicate Issues created by import without modifying them', async () => {
    seedIssue({
      id: 'iss_276',
      identifier: 'PROJ-276',
      title: 'Database foundations',
      status: 'todo',
      category: 'unstarted',
    })
    seedIssue({
      id: 'iss_277',
      identifier: 'PROJ-277',
      title: 'Database foundations (PROJ-276)',
      status: 'todo',
      category: 'unstarted',
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(res.data!.changes).toEqual([])
    expect(res.data!.warnings).toEqual([
      'Suspected duplicate Issue PROJ-277 ("Database foundations (PROJ-276)") references existing Issue PROJ-276 ("Database foundations"); not modified.',
    ])
    // Neither Issue was changed.
    expect(mocks.store.issues.get('iss_276')!.status).toBe('todo')
    expect(mocks.store.issues.get('iss_277')!.status).toBe('todo')
    expect(mocks.transitionForDelivery).not.toHaveBeenCalled()

    // Pure detector ignores self-references and unknown keys.
    expect(
      detectSuspectedDuplicateIssues(
        [
          { id: '1', identifier: 'PROJ-10', title: 'Self PROJ-10 and PROJ-999' },
        ],
        [{ id: '1', identifier: 'PROJ-10', title: 'Self PROJ-10 and PROJ-999' }]
      )
    ).toEqual([])
  })

  it('keeps open Decisions proposed with a warning while accepting agreed Decisions', async () => {
    seedIssue({
      id: 'iss_dec',
      identifier: 'PROJ-400',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({ id: 'wpg_dec', status: 'draft' })
    seedRun({
      id: 'imprun_dec',
      issueId: 'iss_dec',
      planId: 'wpg_dec',
      status: 'proposed',
    })
    seedBrief({ id: 'impbrf_dec', runId: 'imprun_dec', status: 'ready' })
    seedExecution({
      id: 'agex_dec',
      runId: 'imprun_dec',
      briefId: 'impbrf_dec',
      status: 'running',
      reportResult: null,
      reports: [],
    })
    seedDecision({
      id: 'impdec_agreed',
      planId: 'wpg_dec',
      runId: null,
      number: 1,
      title: 'Agreed API shape',
      kind: 'decision',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_open',
      planId: 'wpg_dec',
      runId: null,
      number: 2,
      title: 'OPEN: Retention period',
      kind: 'open-question',
      decisionMarkdown: 'Default: 30 days.',
      status: 'proposed',
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(mocks.store.decisions.get('impdec_agreed')!.status).toBe('accepted')
    expect(mocks.store.decisions.get('impdec_open')!.status).toBe('proposed')
    expect(res.data!.warnings).toContainEqual(
      expect.stringContaining('D02')
    )
  })

  it('scopes reconciliation when plan or goal filters are provided', async () => {
    seedGoal({ id: 'ms_a', key: 'goal-a', status: 'open' })
    seedGoal({ id: 'ms_b', key: 'goal-b', status: 'open' })
    seedIssue({
      id: 'iss_a',
      identifier: 'PROJ-10',
      goalId: 'ms_a',
      status: 'done',
      category: 'completed',
    })
    seedIssue({
      id: 'iss_b',
      identifier: 'PROJ-20',
      goalId: 'ms_b',
      status: 'done',
      category: 'completed',
    })

    const scoped = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      goal: 'goal-a',
      dryRun: false,
    })
    expect(scoped.error).toBeNull()
    expect(mocks.store.goals.get('ms_a')!.status).toBe('completed')
    expect(mocks.store.goals.get('ms_b')!.status).toBe('open')

    const missingGoal = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      goal: 'no-such-goal',
    })
    expect(missingGoal.error?.code).toBe('projects/goal-not-found')
  })

  it('never reopens a completed Goal that has open Issues, warning instead in both dryRun and apply', async () => {
    seedGoal({
      id: 'ms_closed',
      key: 'shipped-goal',
      name: 'Shipped Goal',
      status: 'completed',
      completedAt: T0,
    })
    seedIssue({
      id: 'iss_closed_1',
      identifier: 'PROJ-501',
      goalId: 'ms_closed',
      status: 'done',
      category: 'completed',
    })
    seedIssue({
      id: 'iss_closed_2',
      identifier: 'PROJ-502',
      goalId: 'ms_closed',
      status: 'in-progress',
      category: 'started',
    })
    seedRun({
      id: 'imprun_closed_1',
      issueId: 'iss_closed_1',
      planId: null,
      status: 'completed',
      result: 'completed',
    })

    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(preview.error).toBeNull()
    expect(
      preview.data!.changes.some((c) => c.record === 'goal:ms_closed')
    ).toBe(false)
    expect(preview.data!.warnings).toContainEqual(
      'Goal shipped-goal (ms_closed) is completed but has 1 open Issue.'
    )
    expect(mocks.store.goals.get('ms_closed')!.status).toBe('completed')

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()
    expect(
      applied.data!.changes.some((c) => c.record === 'goal:ms_closed')
    ).toBe(false)
    expect(applied.data!.warnings).toContainEqual(
      'Goal shipped-goal (ms_closed) is completed but has 1 open Issue.'
    )
    expect(mocks.store.goals.get('ms_closed')!.status).toBe('completed')
    expect(mocks.store.goalEvents).toEqual([])
  })

  it('never completes an abandoned Run with no work recorded on a done Issue', async () => {
    seedIssue({
      id: 'iss_abandoned',
      identifier: 'PROJ-510',
      status: 'done',
      category: 'completed',
    })
    seedPlan({ id: 'wpg_abandoned', status: 'draft' })
    seedRun({
      id: 'imprun_abandoned',
      issueId: 'iss_abandoned',
      planId: 'wpg_abandoned',
      status: 'proposed',
    })

    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(preview.error).toBeNull()
    expect(
      preview.data!.changes.some(
        (c) => c.record === 'run:imprun_abandoned' && c.to === 'completed'
      )
    ).toBe(false)
    expect(preview.data!.warnings).toContainEqual(
      'Run imprun_abandoned has no work recorded; left proposed.'
    )

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()
    expect(mocks.completeRun).not.toHaveBeenCalled()
    expect(mocks.store.runs.get('imprun_abandoned')!.status).toBe('proposed')
    expect(mocks.store.plans.get('wpg_abandoned')!.status).toBe('draft')
    expect(applied.data!.warnings).toContainEqual(
      'Run imprun_abandoned has no work recorded; left proposed.'
    )
  })

  it('never completes a Run on a done Issue when its only Execution report failed and no merged PR exists', async () => {
    seedIssue({
      id: 'iss_failed_only',
      identifier: 'PROJ-511',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_failed_only',
      issueId: 'iss_failed_only',
      planId: null,
      status: 'implementing',
    })
    seedBrief({
      id: 'impbrf_failed_only',
      runId: 'imprun_failed_only',
      status: 'in-progress',
    })
    seedExecution({
      id: 'agex_failed_only',
      runId: 'imprun_failed_only',
      briefId: 'impbrf_failed_only',
      status: 'failed',
      reportResult: 'failed',
      reports: [{ status: 'final', result: 'failed' }],
    })

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()
    expect(mocks.completeRun).not.toHaveBeenCalled()
    expect(mocks.store.runs.get('imprun_failed_only')!.status).toBe(
      'implementing'
    )
    expect(applied.data!.warnings).toContainEqual(
      'Run imprun_failed_only has no work recorded; left implementing.'
    )
  })

  it('with two Runs on one done Issue, completes only the Run with a completed report or linked merged PR and warns on the abandoned Run', async () => {
    // Case 1: completed final report on Run 1, zero executions on Run 2.
    seedIssue({
      id: 'iss_two_rep',
      identifier: 'PROJ-512',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_rep_ok',
      issueId: 'iss_two_rep',
      planId: null,
      number: 1,
      status: 'implementing',
    })
    seedRun({
      id: 'imprun_rep_empty',
      issueId: 'iss_two_rep',
      planId: null,
      number: 2,
      status: 'proposed',
    })
    seedBrief({ id: 'impbrf_rep_ok', runId: 'imprun_rep_ok', status: 'ready' })
    seedExecution({
      id: 'agex_rep_ok',
      runId: 'imprun_rep_ok',
      briefId: 'impbrf_rep_ok',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    // Case 2: merged PR explicitly linked to Run 1, zero work on Run 2.
    seedIssue({
      id: 'iss_two_pr',
      identifier: 'PROJ-513',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_pr_owner',
      issueId: 'iss_two_pr',
      planId: null,
      number: 1,
      status: 'proposed',
    })
    seedRun({
      id: 'imprun_pr_empty',
      issueId: 'iss_two_pr',
      planId: null,
      number: 2,
      status: 'proposed',
    })
    mocks.store.devLinks.push({
      id: 'dev_pr_linked',
      tenantId: TENANT_ID,
      workItemId: 'iss_two_pr',
      kind: 'pull-request',
      runId: 'imprun_pr_owner',
      url: 'https://github.com/org/repo/pull/513',
      state: 'merged',
    })

    // Case 3: unattributed merged PR (runId: null) with two non-terminal Runs -> neither completes.
    seedIssue({
      id: 'iss_unattr_two',
      identifier: 'PROJ-514',
      status: 'in-progress',
      category: 'started',
    })
    seedRun({
      id: 'imprun_unattr_a',
      issueId: 'iss_unattr_two',
      planId: null,
      number: 1,
      status: 'proposed',
    })
    seedRun({
      id: 'imprun_unattr_b',
      issueId: 'iss_unattr_two',
      planId: null,
      number: 2,
      status: 'proposed',
    })
    mocks.store.devLinks.push({
      id: 'dev_pr_unattr_two',
      tenantId: TENANT_ID,
      workItemId: 'iss_unattr_two',
      kind: 'pull-request',
      runId: null,
      url: 'https://github.com/org/repo/pull/514',
      state: 'merged',
    })

    // Case 4: unattributed merged PR (runId: null) with exactly one non-terminal Run -> completes.
    seedIssue({
      id: 'iss_unattr_one',
      identifier: 'PROJ-515',
      status: 'in-progress',
      category: 'started',
    })
    seedRun({
      id: 'imprun_unattr_only',
      issueId: 'iss_unattr_one',
      planId: null,
      number: 1,
      status: 'proposed',
    })
    mocks.store.devLinks.push({
      id: 'dev_pr_unattr_one',
      tenantId: TENANT_ID,
      workItemId: 'iss_unattr_one',
      kind: 'pull-request',
      runId: null,
      url: 'https://github.com/org/repo/pull/515',
      state: 'merged',
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()

    expect(mocks.store.runs.get('imprun_rep_ok')!.status).toBe('completed')
    expect(mocks.store.runs.get('imprun_rep_empty')!.status).toBe('proposed')
    expect(res.data!.warnings).toContainEqual(
      'Run imprun_rep_empty has no work recorded; left proposed.'
    )

    expect(mocks.store.runs.get('imprun_pr_owner')!.status).toBe('completed')
    expect(mocks.store.runs.get('imprun_pr_empty')!.status).toBe('proposed')
    expect(res.data!.warnings).toContainEqual(
      'Run imprun_pr_empty has no work recorded; left proposed.'
    )

    expect(mocks.store.runs.get('imprun_unattr_a')!.status).toBe('proposed')
    expect(mocks.store.runs.get('imprun_unattr_b')!.status).toBe('proposed')
    expect(res.data!.warnings).toContainEqual(
      'Run imprun_unattr_a has no work recorded; left proposed.'
    )
    expect(res.data!.warnings).toContainEqual(
      'Run imprun_unattr_b has no work recorded; left proposed.'
    )

    expect(mocks.store.runs.get('imprun_unattr_only')!.status).toBe('completed')
  })

  it('completes Runs via the system actor path without borrowing run.createdByUserId or passing a fake user id', async () => {
    seedIssue({
      id: 'iss_sys_owned',
      identifier: 'PROJ-520',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_sys_owned',
      issueId: 'iss_sys_owned',
      planId: null,
      status: 'implementing',
      createdByUserId: 'usr_real_owner',
    })
    seedBrief({
      id: 'impbrf_sys_owned',
      runId: 'imprun_sys_owned',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_sys_owned',
      runId: 'imprun_sys_owned',
      briefId: 'impbrf_sys_owned',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    seedIssue({
      id: 'iss_sys_anon',
      identifier: 'PROJ-521',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_sys_anon',
      issueId: 'iss_sys_anon',
      planId: null,
      status: 'implementing',
      createdByUserId: null,
    })
    seedBrief({
      id: 'impbrf_sys_anon',
      runId: 'imprun_sys_anon',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_sys_anon',
      runId: 'imprun_sys_anon',
      briefId: 'impbrf_sys_anon',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(mocks.store.runs.get('imprun_sys_owned')!.status).toBe('completed')
    expect(mocks.store.runs.get('imprun_sys_anon')!.status).toBe('completed')

    expect(mocks.completeRun).toHaveBeenCalledWith(
      ORG_ID,
      'imprun_sys_owned',
      expect.objectContaining({ result: 'completed' }),
      null,
      false,
      undefined,
      true
    )
    expect(mocks.completeRun).toHaveBeenCalledWith(
      ORG_ID,
      'imprun_sys_anon',
      expect.objectContaining({ result: 'completed' }),
      null,
      false,
      undefined,
      true
    )
    for (const call of mocks.completeRun.mock.calls) {
      expect(call[3]).toBeNull()
      expect(call[6]).toBe(true)
    }
    expect(mocks.store.deliveryEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          runId: 'imprun_sys_owned',
          type: 'delivery.finalized',
          actorType: 'system',
          actorUserId: null,
        }),
        expect.objectContaining({
          runId: 'imprun_sys_anon',
          type: 'delivery.finalized',
          actorType: 'system',
          actorUserId: null,
        }),
      ])
    )
  })

  it('produces the exact same set of record/to change pairs in dryRun and apply on a PROJ-243-shaped fixture', async () => {
    seedProj243Fixture()

    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(preview.error).toBeNull()
    expect(preview.data!.changes.length).toBeGreaterThan(0)

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()

    const toSortedPairs = (
      changes: Array<{ record: string; to: string }>
    ) =>
      changes
        .map(({ record, to }) => ({ record, to }))
        .sort((a, b) =>
          `${a.record}\u0000${a.to}`.localeCompare(`${b.record}\u0000${b.to}`)
        )

    expect(toSortedPairs(applied.data!.changes)).toEqual(
      toSortedPairs(preview.data!.changes)
    )
  })

  it('activates and completes a PROJ-243-shaped fixture whose Plan status is null in dryRun and apply with dryRun == apply', async () => {
    seedProj243Fixture()
    mocks.store.plans.get('wpg_243')!.status = null

    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(preview.error).toBeNull()
    const previewPlanStatusChanges = preview.data!.changes.filter(
      (c) => c.record === 'plan:wpg_243' && !c.to.startsWith('link:')
    )
    expect(previewPlanStatusChanges).toEqual([
      expect.objectContaining({
        record: 'plan:wpg_243',
        from: 'draft',
        to: 'active',
      }),
      expect.objectContaining({
        record: 'plan:wpg_243',
        from: 'active',
        to: 'completed',
      }),
    ])
    // Dry run mutates nothing.
    expect(mocks.store.plans.get('wpg_243')!.status).toBeNull()

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()
    expect(mocks.store.plans.get('wpg_243')!.status).toBe('completed')
    const appliedPlanStatusChanges = applied.data!.changes.filter(
      (c) => c.record === 'plan:wpg_243' && !c.to.startsWith('link:')
    )
    expect(appliedPlanStatusChanges).toEqual([
      expect.objectContaining({
        record: 'plan:wpg_243',
        from: 'draft',
        to: 'active',
      }),
      expect.objectContaining({
        record: 'plan:wpg_243',
        from: 'active',
        to: 'completed',
      }),
    ])

    const toSortedTriples = (
      changes: Array<{ record: string; from: string | null; to: string }>
    ) =>
      changes
        .map(({ record, from, to }) => ({ record, from, to }))
        .sort((a, b) =>
          `${a.record}\u0000${a.from ?? ''}\u0000${a.to}`.localeCompare(
            `${b.record}\u0000${b.from ?? ''}\u0000${b.to}`
          )
        )

    expect(toSortedTriples(applied.data!.changes)).toEqual(
      toSortedTriples(preview.data!.changes)
    )

    // Subsequent reconcile reports zero changes.
    const secondPreview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(secondPreview.error).toBeNull()
    expect(secondPreview.data!.changes).toEqual([])
  })

  it('moves a null-status Plan on an already-completed Run through draft -> active -> completed in both dryRun and apply', async () => {
    seedIssue({
      id: 'iss_already_done',
      identifier: 'PROJ-600',
      status: 'done',
      category: 'completed',
    })
    seedPlan({
      id: 'wpg_null_done_run',
      key: 'null-done-run',
      title: 'Null status with completed run',
      status: null,
    })
    seedRun({
      id: 'imprun_already_done',
      issueId: 'iss_already_done',
      planId: 'wpg_null_done_run',
      status: 'completed',
      result: 'completed',
    })
    mocks.store.planAssociations.push(
      {
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        planId: 'wpg_null_done_run',
        targetType: 'run',
        targetId: 'imprun_already_done',
        relation: 'plans',
      },
      {
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        planId: 'wpg_null_done_run',
        targetType: 'issue',
        targetId: 'iss_already_done',
        relation: 'plans',
      }
    )

    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(preview.error).toBeNull()
    expect(preview.data!.changes).toEqual([
      expect.objectContaining({
        record: 'plan:wpg_null_done_run',
        from: 'draft',
        to: 'active',
      }),
      expect.objectContaining({
        record: 'plan:wpg_null_done_run',
        from: 'active',
        to: 'completed',
      }),
    ])
    expect(mocks.store.plans.get('wpg_null_done_run')!.status).toBeNull()

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()
    expect(mocks.store.plans.get('wpg_null_done_run')!.status).toBe('completed')
    expect(applied.data!.changes).toEqual(preview.data!.changes)

    const planEvents = mocks.store.activityEvents.filter(
      (event) =>
        event.entityType === 'plan' &&
        event.entityId === 'wpg_null_done_run' &&
        event.eventType === 'plan.status_changed'
    )
    expect(planEvents.map((event) => event.metadata)).toEqual([
      expect.objectContaining({
        from: 'draft',
        to: 'active',
        runId: 'imprun_already_done',
      }),
      expect.objectContaining({
        from: 'active',
        to: 'completed',
        runId: 'imprun_already_done',
      }),
    ])
  })

  it('deduplicates reported Plan link changes in dryRun and apply', async () => {
    seedGoal({ id: 'ms_dup', key: 'dup-goal', status: 'open' })
    seedIssue({
      id: 'iss_dup',
      identifier: 'PROJ-610',
      goalId: 'ms_dup',
      status: 'in-progress',
      category: 'started',
    })
    const dupPlan = seedPlan({
      id: 'wpg_40da4f13',
      key: 'dup-links',
      title: 'Duplicate link plan',
      status: null,
    })
    seedRun({
      id: 'imprun_81e630ef',
      issueId: 'iss_dup',
      planId: 'wpg_40da4f13',
      status: 'proposed',
    })

    // Simulate duplicate Plan rows returned from the project summary listing.
    mocks.listProjectPlanSummaries.mockResolvedValue([dupPlan, { ...dupPlan }])

    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(preview.error).toBeNull()
    const runLinkChanges = preview.data!.changes.filter(
      (c) =>
        c.record === 'plan:wpg_40da4f13' &&
        c.to === 'link:run:imprun_81e630ef:plans'
    )
    const issueLinkChanges = preview.data!.changes.filter(
      (c) =>
        c.record === 'plan:wpg_40da4f13' &&
        c.to === 'link:issue:iss_dup:plans'
    )
    const goalLinkChanges = preview.data!.changes.filter(
      (c) =>
        c.record === 'plan:wpg_40da4f13' &&
        c.to === 'link:goal:ms_dup:primary_plan'
    )
    expect(runLinkChanges).toHaveLength(1)
    expect(issueLinkChanges).toHaveLength(1)
    expect(goalLinkChanges).toHaveLength(1)

    const applied = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(applied.error).toBeNull()
    expect(
      applied.data!.changes.filter(
        (c) =>
          c.record === 'plan:wpg_40da4f13' &&
          c.to === 'link:run:imprun_81e630ef:plans'
      )
    ).toHaveLength(1)
    expect(mocks.linksUpdate).toHaveBeenCalledTimes(1)
  })
})

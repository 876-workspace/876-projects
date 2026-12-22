import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
  lastServerActivityAt?: bigint | null
  lastSessionUpdateAt?: bigint | null
  sessionActivityAt?: bigint | null
  startedAt?: bigint | null
  updatedAt?: bigint | null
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
  bodyMarkdown: string
  status: string
  decidedAt?: bigint | null
  decidedByUserId?: string | null
  decidedByExecutionId?: string | null
  updatedAt?: bigint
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
    policies: new Map<
      string,
      { projectId: string; decisionApproval: string | null }
    >(),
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
    projectDevelopmentPolicy: {
      findFirst: vi.fn(async ({ where }: { where: { projectId: string } }) => {
        const row = store.policies.get(where.projectId)
        return row ? { ...row } : null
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
              reports: row.reports.filter(
                (report) => report.status === 'final'
              ),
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
            id?: string | { in: string[] }
            status?: string
            decidedAt?: bigint | null
            decidedByUserId?: string | null
            decidedByExecutionId?: string | null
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
                matchesIn(row.id, where.id) &&
                (where.status === undefined || row.status === where.status) &&
                (where.decidedAt === undefined ||
                  (row.decidedAt ?? null) === where.decidedAt) &&
                (where.decidedByUserId === undefined ||
                  (row.decidedByUserId ?? null) === where.decidedByUserId) &&
                (where.decidedByExecutionId === undefined ||
                  (row.decidedByExecutionId ?? null) ===
                    where.decidedByExecutionId) &&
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
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            tenantId: string
            id?: string | { in: string[] }
            status?: string
          }
          data: Partial<MockDecision>
        }) => {
          let count = 0
          for (const [id, row] of store.decisions.entries()) {
            if (row.tenantId !== where.tenantId) continue
            if (!matchesIn(row.id, where.id)) continue
            if (where.status !== undefined && row.status !== where.status) {
              continue
            }
            store.decisions.set(id, { ...row, ...data })
            count += 1
          }
          return { count }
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
            OR?: Array<{ dedupeKey?: { startsWith: string } }>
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
            if (
              where.OR &&
              !where.OR.some(
                (clause) =>
                  clause.dedupeKey?.startsWith &&
                  String(notice.dedupeKey ?? '').startsWith(
                    clause.dedupeKey.startsWith
                  )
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
      createMany: vi.fn(
        async ({ data }: { data: Array<Record<string, unknown>> }) => {
          for (const item of data) {
            store.deliveryEvents.push(item)
          }
          return { count: data.length }
        }
      ),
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
    readRunCompletionState: vi.fn(),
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
vi.mock('../delivery.finalization-repository.js', () => ({
  readRunCompletionState: mocks.readRunCompletionState,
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

const {
  acceptAgreedDecisionsBatched,
  reconcileProjectPlans: reconcileProjectPlansForCaller,
  detectSuspectedDuplicateIssues,
  DEFAULT_RECONCILE_BATCH_LIMIT,
  DEFAULT_RECONCILE_TIME_BUDGET_MS,
} = await import('../delivery.plan-reconcile.js')

function reconcileProjectPlans(
  organizationId: string,
  projectId: string,
  input?: Parameters<typeof reconcileProjectPlansForCaller>[2],
  verifiedPersonId: string | null = 'usr_reviewer'
) {
  return reconcileProjectPlansForCaller(
    organizationId,
    projectId,
    input,
    verifiedPersonId
  )
}

function resetStore() {
  const { store } = mocks
  store.tenants.clear()
  store.projects.clear()
  store.policies.clear()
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

function seedPolicy(
  overrides: {
    projectId?: string
    decisionApproval?: string | null
  } = {}
) {
  const row = {
    projectId: overrides.projectId ?? PROJECT_ID,
    decisionApproval: overrides.decisionApproval ?? 'agent',
  }
  mocks.store.policies.set(row.projectId, row)
  return row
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
    bodyMarkdown: 'Use server cascade.',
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
  seedPhase({
    id: 'pphase_1',
    planId: 'wpg_243',
    number: 1,
    title: 'Phase 1',
    status: 'planned',
  })
  seedPhase({
    id: 'pphase_2',
    planId: 'wpg_243',
    number: 2,
    title: 'Phase 2',
    status: 'planned',
  })
  seedPhase({
    id: 'pphase_3',
    planId: 'wpg_243',
    number: 3,
    title: 'Phase 3',
    status: 'planned',
  })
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
  mocks.readRunCompletionState.mockImplementation(
    async (_tenantId: string, _projectId: string, id: string) => ({
      run: { ...mocks.store.runs.get(id), id, strategy: 'single' },
      checks: [],
      criteria: [],
      executions: [...mocks.store.executions.values()].filter(
        (entry) => entry.runId === id
      ),
      steps: [],
      briefs: [],
      reports: [],
      taskAttempts: [],
      policy: { verificationPolicy: 'recommended' },
    })
  )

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
      body: {
        key: string
        title: string
        sourceRef?: string
        position?: number
      }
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
    async (
      _orgId: string,
      briefId: string,
      body: { stepId?: string | null }
    ) => {
      const existing = mocks.store.briefs.get(briefId)
      if (!existing)
        return {
          data: null,
          error: { code: 'not-found', message: 'not found' },
        }
      if (body.stepId !== undefined) existing.stepId = body.stepId
      return { data: { ...existing }, error: null }
    }
  )
  mocks.updateDecision.mockImplementation(
    async (_orgId: string, decisionId: string, body: { status?: string }) => {
      const existing = mocks.store.decisions.get(decisionId)
      if (!existing)
        return {
          data: null,
          error: { code: 'not-found', message: 'not found' },
        }
      if (body.status) existing.status = body.status
      return { data: { ...existing }, error: null }
    }
  )
  mocks.updateRun.mockImplementation(
    async (_orgId: string, runId: string, body: { status?: string }) => {
      const existing = mocks.store.runs.get(runId)
      if (!existing)
        return {
          data: null,
          error: { code: 'not-found', message: 'not found' },
        }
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
      if (!existing)
        return {
          data: null,
          error: { code: 'not-found', message: 'not found' },
        }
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
    async (
      _orgId: string,
      issueId: string,
      category: 'started' | 'completed'
    ) => {
      const issue = mocks.store.issues.get(issueId)
      if (!issue)
        return {
          data: null,
          error: { code: 'not-found', message: 'not found' },
        }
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

afterEach(() => {
  vi.useRealTimers()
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
          {
            id: '1',
            identifier: 'PROJ-10',
            title: 'Self PROJ-10 and PROJ-999',
          },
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
      bodyMarkdown: 'Default: 30 days.',
      status: 'proposed',
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(mocks.store.decisions.get('impdec_agreed')!.status).toBe('accepted')
    expect(mocks.store.decisions.get('impdec_open')!.status).toBe('proposed')
    expect(res.data!.warnings).toContainEqual(expect.stringContaining('#0002'))
  })

  it('does not count the proposed Decisions of a superseded Plan as open', async () => {
    seedIssue({
      id: 'iss_sup',
      identifier: 'PROJ-410',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({ id: 'wpg_new', status: 'active' })
    seedPlan({ id: 'wpg_old', status: 'superseded' })
    seedRun({
      id: 'imprun_sup',
      issueId: 'iss_sup',
      planId: 'wpg_new',
      status: 'proposed',
    })
    seedExecution({
      id: 'agex_sup',
      runId: 'imprun_sup',
      status: 'running',
      reportResult: null,
      reports: [],
    })
    mocks.store.planAssociations.push({
      tenantId: TENANT_ID,
      projectId: PROJECT_ID,
      planId: 'wpg_old',
      targetType: 'issue',
      targetId: 'iss_sup',
    } as never)
    seedDecision({
      id: 'impdec_old_open',
      planId: 'wpg_old',
      runId: null,
      number: 1,
      title: 'OPEN: Old question',
      kind: 'open-question',
      status: 'proposed',
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })

    expect(res.error).toBeNull()
    expect(res.data!.warnings.join(' ')).not.toContain('Old question')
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

    const allWarnings: string[] = []
    let cursor: string | null | undefined = undefined
    let batches = 0
    do {
      batches += 1
      const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
        dryRun: false,
        ...(cursor ? { cursor } : {}),
      })
      expect(res.error).toBeNull()
      allWarnings.push(...res.data!.warnings)
      cursor = res.data!.nextCursor
    } while (cursor)
    expect(batches).toBe(3)

    expect(mocks.store.runs.get('imprun_rep_ok')!.status).toBe('completed')
    expect(mocks.store.runs.get('imprun_rep_empty')!.status).toBe('proposed')
    expect(allWarnings).toContainEqual(
      'Run imprun_rep_empty has no work recorded; left proposed.'
    )

    expect(mocks.store.runs.get('imprun_pr_owner')!.status).toBe('completed')
    expect(mocks.store.runs.get('imprun_pr_empty')!.status).toBe('proposed')
    expect(allWarnings).toContainEqual(
      'Run imprun_pr_empty has no work recorded; left proposed.'
    )

    expect(mocks.store.runs.get('imprun_unattr_a')!.status).toBe('proposed')
    expect(mocks.store.runs.get('imprun_unattr_b')!.status).toBe('proposed')
    expect(allWarnings).toContainEqual(
      'Run imprun_unattr_a has no work recorded; left proposed.'
    )
    expect(allWarnings).toContainEqual(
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

  it('does not predict a successful completion when a live acceptance criterion still blocks it', async () => {
    seedProj243Fixture()
    mocks.readRunCompletionState.mockImplementationOnce(
      async (_tenantId, _projectId, id) => ({
        run: { ...mocks.store.runs.get(id), id, strategy: 'single' },
        checks: [],
        criteria: [{ id: 'criterion_open', status: 'pending' }],
        executions: [],
        steps: [],
        briefs: [],
        reports: [],
        taskAttempts: [],
        policy: { verificationPolicy: 'recommended' },
      })
    )
    const result = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(result.error).toBeNull()
    expect(result.data?.changes).not.toContainEqual(
      expect.objectContaining({ record: 'run:imprun_243', to: 'completed' })
    )
    expect(result.data?.warnings).toContainEqual(
      expect.stringContaining('criteria: criterion_open')
    )
    expect(mocks.completeRun).not.toHaveBeenCalled()
  })

  it('previews unfinished semantic work without rewriting any task or Finalization', async () => {
    seedProj243Fixture()
    const attempt = { id: 'task_left_open', status: 'pending' }
    mocks.readRunCompletionState.mockImplementationOnce(
      async (_tenantId, _projectId, id) => ({
        run: { ...mocks.store.runs.get(id), id, strategy: 'single' },
        checks: [],
        criteria: [],
        executions: [],
        steps: [],
        briefs: [],
        reports: [],
        taskAttempts: [attempt],
        policy: { verificationPolicy: 'recommended' },
      })
    )
    const result = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(result.error).toBeNull()
    expect(result.data?.changes).toContainEqual(
      expect.objectContaining({
        record: 'run:imprun_243',
        to: 'completed',
        reason: expect.stringContaining('1 open task as unfinished'),
      })
    )
    expect(mocks.completeRun).not.toHaveBeenCalled()
    expect(attempt.status).toBe('pending')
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

    const toSortedPairs = (changes: Array<{ record: string; to: string }>) =>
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
        c.record === 'plan:wpg_40da4f13' && c.to === 'link:issue:iss_dup:plans'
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

  it('batches apply by limit and cursor covering all Runs once, runs Plan links and Goals only in the final batch, and matches dryRun', async () => {
    seedGoal({ id: 'ms_batch', key: 'batch-goal', status: 'open' })
    for (let i = 1; i <= 5; i += 1) {
      const issueId = `iss_b${i}`
      const planId = `wpg_b${i}`
      const runId = `imprun_b${i}`
      const briefId = `impbrf_b${i}`
      seedIssue({
        id: issueId,
        identifier: `PROJ-${700 + i}`,
        title: `Batch issue ${i}`,
        goalId: 'ms_batch',
        status: 'done',
        category: 'completed',
      })
      seedPlan({
        id: planId,
        key: `batch-plan-${i}`,
        title: `Batch plan ${i}`,
        status: 'draft',
      })
      seedRun({
        id: runId,
        issueId,
        planId,
        number: i,
        title: `Batch run ${i}`,
        status: 'proposed',
      })
      seedBrief({
        id: briefId,
        runId,
        key: `0${i}-work`,
        status: 'ready',
      })
      seedExecution({
        id: `agex_b${i}`,
        runId,
        briefId,
        status: 'completed',
        reportResult: 'completed',
        reports: [{ status: 'final', result: 'completed' }],
      })
    }
    // Suspected duplicate issue referencing PROJ-701 (should be reported once on final batch).
    seedIssue({
      id: 'iss_dup_701',
      identifier: 'PROJ-799',
      title: 'Batch issue 1 (PROJ-701)',
      goalId: null,
      status: 'todo',
      category: 'unstarted',
    })

    // dryRun ignores limit/cursor and returns full preview in one call with nextCursor: null.
    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
      limit: 2,
      cursor: 'imprun_b2',
    })
    expect(preview.error).toBeNull()
    expect(preview.data!.nextCursor).toBeNull()
    expect(preview.data!.changes.length).toBeGreaterThan(0)
    expect(mocks.completeRun).not.toHaveBeenCalled()

    // Apply in batches of 2 Runs.
    const batch1 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 2,
    })
    expect(batch1.error).toBeNull()
    expect(batch1.data!.nextCursor).toBe('imprun_b2')
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_b1',
      'imprun_b2',
    ])
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.store.goals.get('ms_batch')!.status).toBe('open')
    expect(batch1.data!.warnings).toEqual([])

    const batch2 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 2,
      cursor: batch1.data!.nextCursor,
    })
    expect(batch2.error).toBeNull()
    expect(batch2.data!.nextCursor).toBe('imprun_b4')
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_b1',
      'imprun_b2',
      'imprun_b3',
      'imprun_b4',
    ])
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.store.goals.get('ms_batch')!.status).toBe('open')
    expect(batch2.data!.warnings).toEqual([])

    const batch3 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 2,
      cursor: batch2.data!.nextCursor,
    })
    expect(batch3.error).toBeNull()
    expect(batch3.data!.nextCursor).toBeNull()
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_b1',
      'imprun_b2',
      'imprun_b3',
      'imprun_b4',
      'imprun_b5',
    ])
    // Final batch links all 5 Plans and completes the Goal.
    expect(mocks.linksUpdate).toHaveBeenCalledTimes(5)
    expect(mocks.store.goals.get('ms_batch')!.status).toBe('completed')
    expect(batch3.data!.warnings).toEqual([
      'Suspected duplicate Issue PROJ-799 ("Batch issue 1 (PROJ-701)") references existing Issue PROJ-701 ("Batch issue 1"); not modified.',
    ])

    // Combined apply changes across all batches equal dryRun changes (dryRun == apply).
    const allAppliedChanges = [
      ...batch1.data!.changes,
      ...batch2.data!.changes,
      ...batch3.data!.changes,
    ]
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
    expect(toSortedTriples(allAppliedChanges)).toEqual(
      toSortedTriples(preview.data!.changes)
    )
    expect([
      ...batch1.data!.warnings,
      ...batch2.data!.warnings,
      ...batch3.data!.warnings,
    ]).toEqual(preview.data!.warnings)

    // Subsequent reconcile finds zero remaining changes across full pass.
    const afterPreview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(afterPreview.error).toBeNull()
    expect(afterPreview.data!.nextCursor).toBeNull()
    expect(afterPreview.data!.changes).toEqual([])

    const afterChanges: Array<{ record: string; to: string }> = []
    let afterCursor: string | null | undefined = undefined
    do {
      const after = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
        dryRun: false,
        ...(afterCursor ? { cursor: afterCursor } : {}),
      })
      expect(after.error).toBeNull()
      afterChanges.push(...after.data!.changes)
      afterCursor = after.data!.nextCursor
    } while (afterCursor)
    expect(afterChanges).toEqual([])
  })

  it('defaults batch limit to DEFAULT_RECONCILE_BATCH_LIMIT (3) Runs per apply call', async () => {
    expect(DEFAULT_RECONCILE_BATCH_LIMIT).toBe(3)
    for (let i = 1; i <= 4; i += 1) {
      seedIssue({
        id: `iss_d${i}`,
        identifier: `PROJ-${720 + i}`,
        status: 'done',
        category: 'completed',
      })
      seedRun({
        id: `imprun_d${i}`,
        issueId: `iss_d${i}`,
        planId: null,
        status: 'implementing',
      })
      seedBrief({ id: `impbrf_d${i}`, runId: `imprun_d${i}`, status: 'ready' })
      seedExecution({
        id: `agex_d${i}`,
        runId: `imprun_d${i}`,
        briefId: `impbrf_d${i}`,
        status: 'completed',
        reportResult: 'completed',
        reports: [{ status: 'final', result: 'completed' }],
      })
    }

    const first = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(first.error).toBeNull()
    expect(first.data!.nextCursor).toBe('imprun_d3')
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_d1',
      'imprun_d2',
      'imprun_d3',
    ])

    const second = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      cursor: first.data!.nextCursor,
    })
    expect(second.error).toBeNull()
    expect(second.data!.nextCursor).toBeNull()
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_d1',
      'imprun_d2',
      'imprun_d3',
      'imprun_d4',
    ])
  })

  it('stops starting new Runs once the 15s time guard elapses and resumes from nextCursor across Runs, Plan links, and Goals', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-20T10:00:00.000Z'))
    expect(DEFAULT_RECONCILE_TIME_BUDGET_MS).toBe(15_000)

    seedGoal({ id: 'ms_tg1', key: 'tg-1', status: 'open' })
    seedGoal({ id: 'ms_tg2', key: 'tg-2', status: 'open' })
    for (let i = 1; i <= 4; i += 1) {
      seedIssue({
        id: `iss_tg${i}`,
        identifier: `PROJ-${740 + i}`,
        goalId: i <= 2 ? 'ms_tg1' : 'ms_tg2',
        status: 'done',
        category: 'completed',
      })
      seedPlan({ id: `wpg_tg${i}`, key: `tg-plan-${i}`, status: 'draft' })
      seedRun({
        id: `imprun_tg${i}`,
        issueId: `iss_tg${i}`,
        planId: `wpg_tg${i}`,
        status: 'implementing',
      })
      seedBrief({
        id: `impbrf_tg${i}`,
        runId: `imprun_tg${i}`,
        status: 'ready',
      })
      seedExecution({
        id: `agex_tg${i}`,
        runId: `imprun_tg${i}`,
        briefId: `impbrf_tg${i}`,
        status: 'completed',
        reportResult: 'completed',
        reports: [{ status: 'final', result: 'completed' }],
      })
    }

    // Each Run completion advances fake clock by 8s, so after 2 Runs (16s >= 15s) the guard trips.
    const defaultCompleteRun = mocks.completeRun.getMockImplementation()!
    mocks.completeRun.mockImplementation(async (...args) => {
      const res = await defaultCompleteRun(...args)
      vi.advanceTimersByTime(8_000)
      return res
    })

    // Batch 1 (limit 4): stops after 2 Runs (16s >= 15s) before starting imprun_tg3.
    const b1 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 4,
    })
    expect(b1.error).toBeNull()
    expect(b1.data!.nextCursor).toBe('imprun_tg2')
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_tg1',
      'imprun_tg2',
    ])

    // Batch 2 (cursor imprun_tg2): finishes imprun_tg3 & imprun_tg4 (16s >= 15s),
    // yields before Plan links & Goals with nextCursor: 'imprun_tg4'.
    const b2 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 4,
      cursor: b1.data!.nextCursor,
    })
    expect(b2.error).toBeNull()
    expect(b2.data!.nextCursor).toBe('imprun_tg4')
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_tg1',
      'imprun_tg2',
      'imprun_tg3',
      'imprun_tg4',
    ])
    expect(mocks.linksUpdate).not.toHaveBeenCalled()

    // Make Plan links slow (16s after wpg_tg1) to prove Plan-link continuation cursor.
    const defaultLinksUpdate = mocks.linksUpdate.getMockImplementation()!
    mocks.linksUpdate.mockImplementationOnce(async (...args) => {
      const res = await defaultLinksUpdate(...args)
      vi.advanceTimersByTime(16_000)
      return res
    })

    // Batch 3 (cursor imprun_tg4): 0 Runs, links wpg_tg1 (16s), yields before wpg_tg2.
    const b3 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 4,
      cursor: b2.data!.nextCursor,
    })
    expect(b3.error).toBeNull()
    expect(b3.data!.nextCursor).toBe('plan:wpg_tg1')
    expect(mocks.linksUpdate).toHaveBeenCalledTimes(1)

    // Make Goal 1 slow (16s) to prove Goal continuation cursor.
    const defaultGoalUpdate = mocks.prisma.goal.update.getMockImplementation()!
    mocks.prisma.goal.update.mockImplementationOnce(async (...args) => {
      const res = await defaultGoalUpdate(...args)
      vi.advanceTimersByTime(16_000)
      return res
    })

    // Batch 4 (cursor plan:wpg_tg1): links remaining plans wpg_tg2..4, completes ms_tg1 (16s), yields before ms_tg2.
    const b4 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 4,
      cursor: b3.data!.nextCursor,
    })
    expect(b4.error).toBeNull()
    expect(b4.data!.nextCursor).toBe('goal:ms_tg1')
    expect(mocks.linksUpdate).toHaveBeenCalledTimes(4)
    expect(mocks.store.goals.get('ms_tg1')!.status).toBe('completed')
    expect(mocks.store.goals.get('ms_tg2')!.status).toBe('open')

    // Batch 5 (cursor goal:ms_tg1): completes ms_tg2 and finishes with nextCursor: null.
    const b5 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 4,
      cursor: b4.data!.nextCursor,
    })
    expect(b5.error).toBeNull()
    expect(b5.data!.nextCursor).toBeNull()
    expect(mocks.store.goals.get('ms_tg2')!.status).toBe('completed')
    expect(mocks.completeRun).toHaveBeenCalledTimes(4)
    expect(mocks.linksUpdate).toHaveBeenCalledTimes(4)
  })

  it('warns once naming stale blocking Executions with status and last activity, and skips the blocked Run in later batches', async () => {
    // Run 1: clean, completes in Batch 1.
    seedIssue({
      id: 'iss_blk_1',
      identifier: 'PROJ-761',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_blk_1',
      issueId: 'iss_blk_1',
      planId: null,
      status: 'implementing',
    })
    seedBrief({ id: 'impbrf_blk_1', runId: 'imprun_blk_1', status: 'ready' })
    seedExecution({
      id: 'agex_blk_1_done',
      runId: 'imprun_blk_1',
      briefId: 'impbrf_blk_1',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    // Run 2: has a completed report AND two stale active child executions blocking completion.
    seedIssue({
      id: 'iss_blk_2',
      identifier: 'PROJ-762',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_blk_2',
      issueId: 'iss_blk_2',
      planId: null,
      status: 'implementing',
    })
    seedBrief({ id: 'impbrf_blk_2', runId: 'imprun_blk_2', status: 'ready' })
    seedExecution({
      id: 'agex_blk_2_done',
      runId: 'imprun_blk_2',
      briefId: 'impbrf_blk_2',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })
    seedExecution({
      id: 'agex_blk_2_stale_run',
      runId: 'imprun_blk_2',
      briefId: null,
      parentExecutionId: 'agex_blk_2_done',
      role: 'implementer',
      status: 'running',
      reportResult: null,
      lastServerActivityAt: 1795000000n,
      reports: [],
    })
    seedExecution({
      id: 'agex_blk_2_stale_queue',
      runId: 'imprun_blk_2',
      briefId: null,
      parentExecutionId: 'agex_blk_2_done',
      role: 'reviewer',
      status: 'queued',
      reportResult: null,
      updatedAt: 1794900000n,
      reports: [],
    })

    // Run 3: clean, completes in Batch 2 (cursor moved past imprun_blk_2).
    seedIssue({
      id: 'iss_blk_3',
      identifier: 'PROJ-763',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_blk_3',
      issueId: 'iss_blk_3',
      planId: null,
      status: 'implementing',
    })
    seedBrief({ id: 'impbrf_blk_3', runId: 'imprun_blk_3', status: 'ready' })
    seedExecution({
      id: 'agex_blk_3_done',
      runId: 'imprun_blk_3',
      briefId: 'impbrf_blk_3',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })

    const expectedWarning =
      'Run imprun_blk_2 could not be completed: This run cannot be completed yet. (executions: agex_blk_2_stale_run (status: running, last activity 2026-11-18T11:06:40.000Z), agex_blk_2_stale_queue (status: queued, last activity 2026-11-17T07:20:00.000Z))'

    // Preview warns with the same details and does not predict completion of imprun_blk_2.
    const preview = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: true,
    })
    expect(preview.error).toBeNull()
    expect(preview.data!.warnings).toEqual([expectedWarning])
    expect(
      preview.data!.changes.some(
        (c) => c.record === 'run:imprun_blk_2' && c.to === 'completed'
      )
    ).toBe(false)

    // Batch 1 (limit 2): processes imprun_blk_1 and imprun_blk_2, warns once, moves cursor to imprun_blk_2.
    const batch1 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 2,
    })
    expect(batch1.error).toBeNull()
    expect(batch1.data!.nextCursor).toBe('imprun_blk_2')
    expect(batch1.data!.warnings).toEqual([expectedWarning])
    expect(mocks.store.runs.get('imprun_blk_1')!.status).toBe('completed')
    expect(mocks.store.runs.get('imprun_blk_2')!.status).toBe('implementing')
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_blk_1',
    ])

    // Batch 2 (cursor imprun_blk_2): skips imprun_blk_2 completely and finishes imprun_blk_3.
    const batch2 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 2,
      cursor: batch1.data!.nextCursor,
    })
    expect(batch2.error).toBeNull()
    expect(batch2.data!.nextCursor).toBeNull()
    expect(batch2.data!.warnings).toEqual([])
    expect(mocks.store.runs.get('imprun_blk_3')!.status).toBe('completed')
    expect(mocks.completeRun.mock.calls.map((c) => c[1])).toEqual([
      'imprun_blk_1',
      'imprun_blk_3',
    ])
  })

  it('enriches completeRun execution blocker errors with status and last activity and moves cursor past the Run', async () => {
    seedIssue({
      id: 'iss_err_1',
      identifier: 'PROJ-770',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_err_1',
      issueId: 'iss_err_1',
      planId: null,
      status: 'implementing',
    })
    seedBrief({ id: 'impbrf_err_1', runId: 'imprun_err_1', status: 'ready' })
    seedExecution({
      id: 'agex_err_1',
      runId: 'imprun_err_1',
      briefId: 'impbrf_err_1',
      status: 'completed',
      reportResult: 'completed',
      lastSessionUpdateAt: 1795000000n,
      reports: [{ status: 'final', result: 'completed' }],
    })
    mocks.completeRun.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/completion-blocked',
        message: 'This run cannot be completed yet.',
        blockers: [{ kind: 'executions', ids: ['agex_err_1'] }],
      },
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(res.data!.nextCursor).toBeNull()
    expect(res.data!.warnings).toEqual([
      'Run imprun_err_1 could not be completed: This run cannot be completed yet. (executions: agex_err_1 (status: completed, last activity 2026-11-18T11:06:40.000Z))',
    ])
  })

  it('accepts 13 agreed Decisions in one batched write with per-Decision history events and zero updateDecision round trips', async () => {
    seedIssue({
      id: 'iss_13dec',
      identifier: 'PROJ-780',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({
      id: 'wpg_13dec',
      key: 'thirteen-decisions',
      status: 'draft',
    })
    seedPhase({
      id: 'pphase_13dec',
      planId: 'wpg_13dec',
      number: 1,
      title: 'Phase 1',
      status: 'planned',
    })
    seedRun({
      id: 'imprun_13dec',
      issueId: 'iss_13dec',
      planId: 'wpg_13dec',
      status: 'proposed',
    })
    seedBrief({
      id: 'impbrf_13dec',
      runId: 'imprun_13dec',
      phaseId: 'pphase_13dec',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_13dec',
      runId: 'imprun_13dec',
      briefId: 'impbrf_13dec',
      status: 'running',
      reportResult: null,
      reports: [],
    })
    for (let i = 1; i <= 13; i += 1) {
      seedDecision({
        id: `impdec_agreed_${i}`,
        runId: i <= 4 ? 'imprun_13dec' : null,
        planId: 'wpg_13dec',
        phaseId: i > 10 ? 'pphase_13dec' : null,
        number: i,
        title: `Agreed decision ${i}`,
        kind: 'decision',
        status: 'proposed',
      })
    }
    seedDecision({
      id: 'impdec_open_14',
      runId: null,
      planId: 'wpg_13dec',
      number: 14,
      title: 'OPEN: Needs user confirmation',
      kind: 'open-question',
      bodyMarkdown: 'Default: option A.',
      status: 'proposed',
    })
    mocks.store.executionNotices.push({
      tenantId: TENANT_ID,
      kind: 'decision.blocked',
      seenAt: null,
      dedupeKey: 'decision-blocker:impdec_agreed_1:impbrf_13dec:agex_13dec',
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      plan: 'wpg_13dec',
    })

    expect(res.error).toBeNull()
    expect(res.data!.nextCursor).toBeNull()

    // Zero per-Decision updateDecision round trips; one batched decision.updateMany + one deliveryEvent.createMany.
    expect(mocks.updateDecision).not.toHaveBeenCalled()
    expect(mocks.prisma.decision.updateMany).toHaveBeenCalledTimes(1)
    expect(mocks.prisma.deliveryEvent.createMany).toHaveBeenCalledTimes(1)

    for (let i = 1; i <= 13; i += 1) {
      const dec = mocks.store.decisions.get(`impdec_agreed_${i}`)!
      expect(dec.status).toBe('accepted')
      expect(dec.decidedAt).toBeTypeOf('bigint')
    }
    expect(mocks.store.decisions.get('impdec_open_14')!.status).toBe('proposed')

    const decisionEvents = mocks.store.deliveryEvents.filter(
      (event) => event.eventType === 'decision.accepted'
    )
    expect(decisionEvents).toHaveLength(13)
    expect(decisionEvents.map((event) => event.subjectId).sort()).toEqual(
      Array.from({ length: 13 }, (_, idx) => `impdec_agreed_${idx + 1}`).sort()
    )
    for (const event of decisionEvents) {
      expect(event).toMatchObject({
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        issueId: 'iss_13dec',
        runId: 'imprun_13dec',
        subjectType: 'decision',
        eventType: 'decision.accepted',
        actorType: 'user',
        actorUserId: 'usr_reviewer',
        metadata: { fromStatus: 'proposed', toStatus: 'accepted' },
      })
    }

    // Stale blocker notice on the accepted decision was cleared.
    expect(mocks.store.executionNotices[0]!.seenAt).toBeTypeOf('bigint')
    expect(res.data!.warnings).toContainEqual(
      expect.stringContaining('Open Decision #0014')
    )

    // Measure per-Run DB write cost on a 13-Decision Run:
    // 1 decision.updateMany + 1 deliveryEvent.createMany + 1 executionNotice.updateMany (all 13 decisions in 1 tx)
    // + 1 run.update + 3 run status delivery/activity events + 1 plan.update + 1 step create + 1 brief update + 1 linksUpdate.
    expect(mocks.prisma.decision.updateMany).toHaveBeenCalledTimes(1)
    expect(mocks.prisma.deliveryEvent.createMany).toHaveBeenCalledTimes(1)
    expect(mocks.prisma.executionNotice.updateMany).toHaveBeenCalledTimes(1)
    expect(mocks.prisma.run.update).toHaveBeenCalledTimes(1)
    expect(mocks.prisma.plan.update).toHaveBeenCalledTimes(1)
    expect(mocks.createStep).toHaveBeenCalledTimes(1)
    expect(mocks.updateBrief).toHaveBeenCalledTimes(1)
    expect(mocks.linksUpdate).toHaveBeenCalledTimes(1)
  })

  it('performs zero DB writes and skips PR link and cascade queries for an already-completed clean Run', async () => {
    seedGoal({ id: 'ms_clean', key: 'clean-goal', status: 'completed' })
    seedIssue({
      id: 'iss_clean',
      identifier: 'PROJ-790',
      goalId: 'ms_clean',
      status: 'done',
      category: 'completed',
    })
    seedPlan({ id: 'wpg_clean', key: 'clean-plan', status: 'completed' })
    seedPhase({
      id: 'pphase_clean',
      planId: 'wpg_clean',
      number: 1,
      title: 'Phase 1',
      status: 'done',
    })
    seedRun({
      id: 'imprun_clean',
      issueId: 'iss_clean',
      planId: 'wpg_clean',
      status: 'completed',
      result: 'completed',
    })
    seedStep({
      id: 'impstp_clean',
      runId: 'imprun_clean',
      key: 'phase-1',
      sourceRef: 'pphase_clean',
      status: 'completed',
    })
    seedBrief({
      id: 'impbrf_clean',
      runId: 'imprun_clean',
      stepId: 'impstp_clean',
      phaseId: 'pphase_clean',
      status: 'completed',
      closedAt: T0,
    })
    seedExecution({
      id: 'agex_clean',
      runId: 'imprun_clean',
      briefId: 'impbrf_clean',
      status: 'completed',
      reportResult: 'completed',
      reports: [{ status: 'final', result: 'completed' }],
    })
    mocks.store.planAssociations.push(
      {
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        planId: 'wpg_clean',
        targetType: 'run',
        targetId: 'imprun_clean',
        relation: 'plans',
      },
      {
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        planId: 'wpg_clean',
        targetType: 'issue',
        targetId: 'iss_clean',
        relation: 'plans',
      },
      {
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        planId: 'wpg_clean',
        targetType: 'goal',
        targetId: 'ms_clean',
        relation: 'primary_plan',
      }
    )

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })

    expect(res.error).toBeNull()
    expect(res.data!.nextCursor).toBeNull()
    expect(res.data!.changes).toEqual([])
    expect(res.data!.warnings).toEqual([])
    expect(mocks.prisma.workItemDevelopmentLink.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.brief.update).not.toHaveBeenCalled()
    expect(mocks.prisma.runStep.update).not.toHaveBeenCalled()
    expect(mocks.prisma.planPhase.update).not.toHaveBeenCalled()
    expect(mocks.prisma.plan.update).not.toHaveBeenCalled()
    expect(mocks.prisma.decision.updateMany).not.toHaveBeenCalled()
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled()
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.completeRun).not.toHaveBeenCalled()
  })

  it('keeps Decisions proposed when reconciliation has no verified person', async () => {
    seedPolicy({ decisionApproval: 'human' })

    // Run 1: proposed Run + draft Plan + 2 agreed Decisions + 1 open Decision.
    seedIssue({
      id: 'iss_human_1',
      identifier: 'PROJ-810',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({
      id: 'wpg_human_1',
      key: 'human-policy-plan-1',
      status: 'draft',
    })
    seedRun({
      id: 'imprun_human_1',
      issueId: 'iss_human_1',
      planId: 'wpg_human_1',
      status: 'proposed',
    })
    seedBrief({
      id: 'impbrf_human_1',
      runId: 'imprun_human_1',
      status: 'ready',
    })
    seedExecution({
      id: 'agex_human_1',
      runId: 'imprun_human_1',
      briefId: 'impbrf_human_1',
      status: 'running',
      reportResult: null,
      reports: [],
    })
    seedDecision({
      id: 'impdec_human_1',
      runId: 'imprun_human_1',
      planId: 'wpg_human_1',
      number: 1,
      title: 'Use Postgres advisory locks',
      kind: 'decision',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_human_2',
      runId: null,
      planId: 'wpg_human_1',
      number: 2,
      title: 'Store receipts in JSONB',
      kind: 'decision',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_human_open',
      runId: null,
      planId: 'wpg_human_1',
      number: 3,
      title: 'OPEN: Retention window',
      kind: 'open-question',
      bodyMarkdown: 'Default: 30 days.',
      status: 'proposed',
    })

    // Run 2: already implementing with 1 agreed Decision to verify policy is checked once per project.
    seedIssue({
      id: 'iss_human_2',
      identifier: 'PROJ-811',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({
      id: 'wpg_human_2',
      key: 'human-policy-plan-2',
      status: 'active',
    })
    seedRun({
      id: 'imprun_human_2',
      issueId: 'iss_human_2',
      planId: 'wpg_human_2',
      status: 'implementing',
    })
    seedDecision({
      id: 'impdec_human_3',
      runId: 'imprun_human_2',
      planId: 'wpg_human_2',
      number: 1,
      title: 'Reuse cursor pagination',
      kind: 'decision',
      status: 'proposed',
    })

    // Preview (dryRun: true): warns naming policy + decisions, predicts no decision acceptance.
    const preview = await reconcileProjectPlans(
      ORG_ID,
      PROJECT_ID,
      {
        dryRun: true,
      },
      null
    )
    expect(preview.error).toBeNull()
    expect(
      mocks.prisma.projectDevelopmentPolicy.findFirst
    ).not.toHaveBeenCalled()
    expect(
      preview.data!.changes.some((c) => c.record.startsWith('decision:'))
    ).toBe(false)
    expect(preview.data!.warnings).toContainEqual(
      'Run imprun_human_1: This project requires a person to approve decisions. Left 2 Decisions proposed: #0001 (impdec_human_1, "Use Postgres advisory locks"), #0002 (impdec_human_2, "Store receipts in JSONB").'
    )
    expect(preview.data!.warnings).toContainEqual(
      'Run imprun_human_2: This project requires a person to approve decisions. Left 1 Decision proposed: #0001 (impdec_human_3, "Reuse cursor pagination").'
    )
    expect(preview.data!.warnings).toContainEqual(
      'Open Decision #0003 ("OPEN: Retention window") left proposed; awaiting user approval.'
    )

    mocks.prisma.projectDevelopmentPolicy.findFirst.mockClear()

    // Apply (dryRun: false): leaves every Decision proposed, emits the same warnings, checks policy once.
    const applied = await reconcileProjectPlans(
      ORG_ID,
      PROJECT_ID,
      {
        dryRun: false,
      },
      null
    )
    expect(applied.error).toBeNull()
    expect(
      mocks.prisma.projectDevelopmentPolicy.findFirst
    ).not.toHaveBeenCalled()
    expect(mocks.store.decisions.get('impdec_human_1')!.status).toBe('proposed')
    expect(mocks.store.decisions.get('impdec_human_2')!.status).toBe('proposed')
    expect(mocks.store.decisions.get('impdec_human_3')!.status).toBe('proposed')
    expect(mocks.store.decisions.get('impdec_human_open')!.status).toBe(
      'proposed'
    )
    expect(mocks.prisma.decision.updateMany).not.toHaveBeenCalled()
    expect(mocks.updateDecision).not.toHaveBeenCalled()
    expect(
      mocks.store.deliveryEvents.filter(
        (event) => event.eventType === 'decision.accepted'
      )
    ).toEqual([])
    expect(
      applied.data!.changes.some((c) => c.record.startsWith('decision:'))
    ).toBe(false)
    // Run and draft Plan still advance cleanly without accepting Decisions.
    expect(mocks.store.runs.get('imprun_human_1')!.status).toBe('implementing')
    expect(mocks.store.plans.get('wpg_human_1')!.status).toBe('active')
    expect(applied.data!.warnings).toEqual(preview.data!.warnings)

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
  })

  it('accepts agreed Decisions across multiple Runs when a person reconciles', async () => {
    seedPolicy({ decisionApproval: 'agent' })

    for (const idx of [1, 2]) {
      seedIssue({
        id: `iss_agent_${idx}`,
        identifier: `PROJ-${820 + idx}`,
        status: 'in-progress',
        category: 'started',
      })
      seedPlan({
        id: `wpg_agent_${idx}`,
        key: `agent-policy-plan-${idx}`,
        status: 'draft',
      })
      seedRun({
        id: `imprun_agent_${idx}`,
        issueId: `iss_agent_${idx}`,
        planId: `wpg_agent_${idx}`,
        status: 'proposed',
      })
      seedBrief({
        id: `impbrf_agent_${idx}`,
        runId: `imprun_agent_${idx}`,
        status: 'ready',
      })
      seedExecution({
        id: `agex_agent_${idx}`,
        runId: `imprun_agent_${idx}`,
        briefId: `impbrf_agent_${idx}`,
        status: 'running',
        reportResult: null,
        reports: [],
      })
      seedDecision({
        id: `impdec_agent_${idx}`,
        runId: `imprun_agent_${idx}`,
        planId: `wpg_agent_${idx}`,
        number: idx,
        title: `Agent-allowed decision ${idx}`,
        kind: 'decision',
        status: 'proposed',
      })
    }

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()
    expect(
      mocks.prisma.projectDevelopmentPolicy.findFirst
    ).not.toHaveBeenCalled()
    expect(mocks.store.decisions.get('impdec_agent_1')!.status).toBe('accepted')
    expect(mocks.store.decisions.get('impdec_agent_2')!.status).toBe('accepted')
    expect(res.data!.warnings.some((w) => w.includes('decisionApproval'))).toBe(
      false
    )
    const acceptedEvents = mocks.store.deliveryEvents.filter(
      (event) => event.eventType === 'decision.accepted'
    )
    expect(acceptedEvents.map((event) => event.subjectId).sort()).toEqual([
      'impdec_agent_1',
      'impdec_agent_2',
    ])
  })

  it('writes decision.accepted events and clears blocker notices only for Decisions that actually moved from proposed to accepted', async () => {
    seedIssue({
      id: 'iss_partial_batch',
      identifier: 'PROJ-830',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({
      id: 'wpg_partial_batch',
      key: 'partial-batch-plan',
      status: 'active',
    })
    seedRun({
      id: 'imprun_partial_batch',
      issueId: 'iss_partial_batch',
      planId: 'wpg_partial_batch',
      status: 'implementing',
    })
    seedDecision({
      id: 'impdec_pb_1',
      runId: 'imprun_partial_batch',
      planId: 'wpg_partial_batch',
      stepId: 'impstp_pb_1',
      number: 1,
      title: 'Still proposed 1',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_pb_2',
      runId: 'imprun_partial_batch',
      planId: 'wpg_partial_batch',
      stepId: 'impstp_pb_2',
      number: 2,
      title: 'Already accepted 2',
      status: 'accepted',
      decidedAt: T0,
    })
    seedDecision({
      id: 'impdec_pb_3',
      runId: 'imprun_partial_batch',
      planId: 'wpg_partial_batch',
      stepId: null,
      number: 3,
      title: 'Still proposed 3',
      status: 'proposed',
    })
    mocks.store.executionNotices.push(
      {
        tenantId: TENANT_ID,
        kind: 'decision.blocked',
        seenAt: null,
        dedupeKey: 'decision-blocker:impdec_pb_1:impbrf_1:agex_1',
      },
      {
        tenantId: TENANT_ID,
        kind: 'decision.blocked',
        seenAt: null,
        dedupeKey: 'decision-blocker:impdec_pb_2:impbrf_1:agex_1',
      },
      {
        tenantId: TENANT_ID,
        kind: 'decision.blocked',
        seenAt: null,
        dedupeKey: 'decision-blocker:impdec_pb_3:impbrf_1:agex_1',
      }
    )

    // Direct batch call with 1 already-accepted Decision out of 3 -> 2 events, 2 cleared notices.
    const acceptedIds = await acceptAgreedDecisionsBatched({
      tenantId: TENANT_ID,
      projectId: PROJECT_ID,
      runId: 'imprun_partial_batch',
      issueId: 'iss_partial_batch',
      verifiedPersonId: 'usr_reviewer',
      decisions: [
        { id: 'impdec_pb_1', stepId: 'impstp_pb_1' },
        { id: 'impdec_pb_2', stepId: 'impstp_pb_2' },
        { id: 'impdec_pb_3', stepId: null },
      ],
    })

    expect(acceptedIds.sort()).toEqual(['impdec_pb_1', 'impdec_pb_3'])
    expect(mocks.store.decisions.get('impdec_pb_1')!.status).toBe('accepted')
    expect(mocks.store.decisions.get('impdec_pb_2')!.status).toBe('accepted')
    expect(mocks.store.decisions.get('impdec_pb_2')!.decidedAt).toBe(T0)
    expect(mocks.store.decisions.get('impdec_pb_3')!.status).toBe('accepted')

    const acceptedEvents = mocks.store.deliveryEvents.filter(
      (event) => event.eventType === 'decision.accepted'
    )
    expect(acceptedEvents).toHaveLength(2)
    expect(acceptedEvents.map((event) => event.subjectId).sort()).toEqual([
      'impdec_pb_1',
      'impdec_pb_3',
    ])

    // Only notices for the 2 Decisions that actually moved were cleared.
    expect(mocks.store.executionNotices[0]!.seenAt).toBeTypeOf('bigint')
    expect(mocks.store.executionNotices[1]!.seenAt).toBeNull()
    expect(mocks.store.executionNotices[2]!.seenAt).toBeTypeOf('bigint')
  })

  it('reconcile records one fewer event and change when a Decision is accepted concurrently before the batch transaction runs', async () => {
    seedIssue({
      id: 'iss_race',
      identifier: 'PROJ-831',
      status: 'in-progress',
      category: 'started',
    })
    seedPlan({
      id: 'wpg_race',
      key: 'race-batch-plan',
      status: 'active',
    })
    seedRun({
      id: 'imprun_race',
      issueId: 'iss_race',
      planId: 'wpg_race',
      status: 'implementing',
    })
    seedDecision({
      id: 'impdec_race_1',
      runId: 'imprun_race',
      planId: 'wpg_race',
      number: 1,
      title: 'Race decision 1',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_race_2',
      runId: 'imprun_race',
      planId: 'wpg_race',
      number: 2,
      title: 'Race decision 2',
      status: 'proposed',
    })
    seedDecision({
      id: 'impdec_race_3',
      runId: 'imprun_race',
      planId: 'wpg_race',
      number: 3,
      title: 'Race decision 3',
      status: 'proposed',
    })
    mocks.store.executionNotices.push(
      {
        tenantId: TENANT_ID,
        kind: 'decision.blocked',
        seenAt: null,
        dedupeKey: 'decision-blocker:impdec_race_1:impbrf_1:agex_1',
      },
      {
        tenantId: TENANT_ID,
        kind: 'decision.blocked',
        seenAt: null,
        dedupeKey: 'decision-blocker:impdec_race_2:impbrf_1:agex_1',
      },
      {
        tenantId: TENANT_ID,
        kind: 'decision.blocked',
        seenAt: null,
        dedupeKey: 'decision-blocker:impdec_race_3:impbrf_1:agex_1',
      }
    )

    // Simulate impdec_race_2 being accepted concurrently after the Run read
    // proposedDecisions and before the batch transaction executes.
    const defaultTx = mocks.prisma.$transaction.getMockImplementation()!
    mocks.prisma.$transaction.mockImplementationOnce(async (cb) => {
      const raced = mocks.store.decisions.get('impdec_race_2')!
      raced.status = 'accepted'
      raced.decidedAt = T0
      return defaultTx(cb)
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
    })
    expect(res.error).toBeNull()

    const decisionChanges = res.data!.changes.filter((c) =>
      c.record.startsWith('decision:')
    )
    expect(decisionChanges.map((c) => c.record).sort()).toEqual([
      'decision:impdec_race_1',
      'decision:impdec_race_3',
    ])

    const acceptedEvents = mocks.store.deliveryEvents.filter(
      (event) => event.eventType === 'decision.accepted'
    )
    expect(acceptedEvents).toHaveLength(2)
    expect(acceptedEvents.map((event) => event.subjectId).sort()).toEqual([
      'impdec_race_1',
      'impdec_race_3',
    ])
    expect(mocks.store.executionNotices[0]!.seenAt).toBeTypeOf('bigint')
    expect(mocks.store.executionNotices[1]!.seenAt).toBeNull()
    expect(mocks.store.executionNotices[2]!.seenAt).toBeTypeOf('bigint')
  })

  it('records a warning when completing a Run throws in apply mode, continues to the next Run, and advances the cursor past it', async () => {
    for (const idx of [1, 2, 3]) {
      seedIssue({
        id: `iss_throw_${idx}`,
        identifier: `PROJ-${840 + idx}`,
        status: 'done',
        category: 'completed',
      })
      seedRun({
        id: `imprun_throw_${idx}`,
        issueId: `iss_throw_${idx}`,
        planId: null,
        status: 'implementing',
      })
      seedBrief({
        id: `impbrf_throw_${idx}`,
        runId: `imprun_throw_${idx}`,
        status: 'ready',
      })
      seedExecution({
        id: `agex_throw_${idx}`,
        runId: `imprun_throw_${idx}`,
        briefId: `impbrf_throw_${idx}`,
        status: 'completed',
        reportResult: 'completed',
        reports: [{ status: 'final', result: 'completed' }],
      })
    }

    const defaultCompleteRun = mocks.completeRun.getMockImplementation()!
    mocks.completeRun.mockImplementation(async (...args) => {
      const runId = args[1]
      if (runId === 'imprun_throw_1') {
        throw new Error(
          'Transaction API error: A commit cannot be executed on an expired transaction.'
        )
      }
      if (runId === 'imprun_throw_2') {
        throw new Error('Unexpected deadlock on imprun_throw_2')
      }
      return defaultCompleteRun(...args)
    })

    // Batch 1 (limit 2): imprun_throw_1 throws -> warned, imprun_throw_2 still processed -> throws -> warned, cursor advances to imprun_throw_2.
    const batch1 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 2,
    })
    expect(batch1.error).toBeNull()
    expect(batch1.data!.nextCursor).toBe('imprun_throw_2')
    expect(batch1.data!.warnings).toEqual([
      'Run imprun_throw_1 could not be reconciled: Transaction API error: A commit cannot be executed on an expired transaction.',
      'Run imprun_throw_2 could not be reconciled: Unexpected deadlock on imprun_throw_2',
    ])
    expect(mocks.completeRun.mock.calls.map((call) => call[1])).toEqual([
      'imprun_throw_1',
      'imprun_throw_2',
    ])

    // Batch 2 (cursor imprun_throw_2): advances past both failed Runs and completes imprun_throw_3.
    const batch2 = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 2,
      cursor: batch1.data!.nextCursor,
    })
    expect(batch2.error).toBeNull()
    expect(batch2.data!.nextCursor).toBeNull()
    expect(batch2.data!.warnings).toEqual([])
    expect(mocks.store.runs.get('imprun_throw_3')!.status).toBe('completed')
    expect(mocks.completeRun.mock.calls.map((call) => call[1])).toEqual([
      'imprun_throw_1',
      'imprun_throw_2',
      'imprun_throw_3',
    ])
  })

  it('still completes the next Run in the same batch after one Run throws during completion', async () => {
    for (const idx of [1, 2]) {
      seedIssue({
        id: `iss_cont_${idx}`,
        identifier: `PROJ-${850 + idx}`,
        status: 'done',
        category: 'completed',
      })
      seedRun({
        id: `imprun_cont_${idx}`,
        issueId: `iss_cont_${idx}`,
        planId: null,
        status: 'implementing',
      })
      seedBrief({
        id: `impbrf_cont_${idx}`,
        runId: `imprun_cont_${idx}`,
        status: 'ready',
      })
      seedExecution({
        id: `agex_cont_${idx}`,
        runId: `imprun_cont_${idx}`,
        briefId: `impbrf_cont_${idx}`,
        status: 'completed',
        reportResult: 'completed',
        reports: [{ status: 'final', result: 'completed' }],
      })
    }

    const defaultCompleteRun = mocks.completeRun.getMockImplementation()!
    mocks.completeRun.mockImplementation(async (...args) => {
      if (args[1] === 'imprun_cont_1') {
        throw new Error('Transaction timeout')
      }
      return defaultCompleteRun(...args)
    })

    const res = await reconcileProjectPlans(ORG_ID, PROJECT_ID, {
      dryRun: false,
      limit: 3,
    })

    expect(res.error).toBeNull()
    expect(res.data!.nextCursor).toBeNull()
    expect(res.data!.warnings).toEqual([
      'Run imprun_cont_1 could not be reconciled: Transaction timeout',
    ])
    expect(mocks.store.runs.get('imprun_cont_1')!.status).toBe('verifying')
    expect(mocks.store.runs.get('imprun_cont_2')!.status).toBe('completed')
    expect(
      res.data!.changes.some(
        (change) =>
          change.record === 'run:imprun_cont_2' && change.to === 'completed'
      )
    ).toBe(true)
  })

  it('does not swallow unexpected errors thrown while reconciling a Run in dryRun mode', async () => {
    seedIssue({
      id: 'iss_dry_err',
      identifier: 'PROJ-860',
      status: 'done',
      category: 'completed',
    })
    seedRun({
      id: 'imprun_dry_err',
      issueId: 'iss_dry_err',
      planId: null,
      status: 'implementing',
    })

    mocks.prisma.brief.findMany.mockRejectedValueOnce(
      new Error('Simulated DB read failure')
    )

    await expect(
      reconcileProjectPlans(ORG_ID, PROJECT_ID, { dryRun: true })
    ).rejects.toThrow('Simulated DB read failure')
  })
})

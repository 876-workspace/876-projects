import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = {
  id: string
  tenantId: string
  runId: string | null
  planId: string | null
  createdAt: bigint
}
type Where = {
  tenantId: string
  runId?: string
  planId?: string
  OR?: { runId?: string; planId?: string }[]
}

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: { decision: { findMany: mocks.findMany } },
}))

vi.mock('../delivery.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../delivery.service.js')>()),
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
}))

const { listDecisions } = await import('../delivery.plan-service.js')

const row = (
  id: string,
  runId: string | null,
  planId: string | null,
  createdAt: number,
  tenantId = 'ten_1'
): Row & Record<string, unknown> => ({
  id,
  tenantId,
  runId,
  planId,
  createdAt: BigInt(createdAt),
  updatedAt: BigInt(createdAt),
  decidedAt: null,
  alternatives: [],
  number: null,
  projectId: 'prj_1',
  plan: null,
})

const rows = [
  row('run_only', 'run_1', null, 1),
  row('run_and_plan', 'run_1', 'plan_1', 2),
  // Imported with the plan folder: no Run.
  row('imported', null, 'plan_1', 3),
  row('other_run', 'run_2', null, 4),
  row('other_plan', null, 'plan_2', 5),
  row('other_tenant', null, 'plan_1', 6, 'ten_2'),
]

const matches = (decision: Row, where: Where) =>
  decision.tenantId === where.tenantId &&
  (where.runId === undefined || decision.runId === where.runId) &&
  (where.planId === undefined || decision.planId === where.planId) &&
  (where.OR === undefined ||
    where.OR.some(
      (clause) =>
        (clause.runId === undefined || decision.runId === clause.runId) &&
        (clause.planId === undefined || decision.planId === clause.planId)
    ))

function runWithPlan(planId: string | null) {
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'run_1', planId, projectId: 'prj_1' },
    error: null,
  })
}

describe('listDecisions for a Run', () => {
  beforeEach(() => {
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'ten_1' },
      error: null,
    })
    mocks.findMany.mockImplementation(async ({ where }: { where: Where }) =>
      rows.filter((decision) => matches(decision, where))
    )
  })

  it("returns the Run's own Decisions and those of its Plan, each once", async () => {
    runWithPlan('plan_1')

    const result = await listDecisions('org_1', 'run_1')

    expect(result.data?.map((decision) => decision.id)).toEqual([
      'run_only',
      'run_and_plan',
      'imported',
    ])
  })

  it('returns only its own Decisions when the Run has no Plan', async () => {
    runWithPlan(null)

    const result = await listDecisions('org_1', 'run_1')

    expect(result.data?.map((decision) => decision.id)).toEqual([
      'run_only',
      'run_and_plan',
    ])
  })
})

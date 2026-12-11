import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    issue: { findFirst: vi.fn() },
    plan: { findMany: vi.fn() },
    planAssociation: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
  }
  return {
    tx,
    transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  }
})

vi.mock('../../db/index.js', () => ({
  prisma: { $transaction: db.transaction },
}))
vi.mock('../../db/generated/prisma/client.js', () => ({
  Prisma: { sql: (...args: unknown[]) => args },
}))
vi.mock('./plans.service.js', () => ({
  retrievePage: vi.fn(async () => ({
    data: { id: 'plan_new', tenantId: 'ten_1', projectId: 'prj_1' },
    error: null,
  })),
  planLineage: vi.fn(),
}))
vi.mock('../collaboration/index.js', () => ({
  validateExecutionAuthor: vi.fn(async () => null),
}))
vi.mock('../delivery/index.js', () => ({
  retrieveExecution: vi.fn(async () => ({
    data: {
      runId: 'imprun_2',
      harnessKey: 'claude',
      harnessVersion: null,
      modelProviderKey: 'anthropic',
      rawModelIdentifier: null,
      modelKey: 'sonnet',
    },
    error: null,
  })),
}))
vi.mock('../issues/index.js', () => ({
  recordIssueActivity: vi.fn(async () => undefined),
}))

import { supersede } from './lineage.service.js'

describe('plan supersession', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.tx.issue.findFirst.mockResolvedValue({ id: 'iss_1' })
    db.tx.plan.findMany.mockResolvedValue([
      { id: 'plan_new' },
      { id: 'plan_old' },
    ])
    db.tx.planAssociation.findFirst.mockResolvedValue(null)
    db.tx.planAssociation.findMany.mockResolvedValue([{ planId: 'plan_old' }])
  })

  it('links the successor to the predecessor and returns the full lineage', async () => {
    const result = await supersede('org_1', 'CORE', 'plan_new', {
      predecessorIds: ['plan_old'],
      targetType: 'issue',
      targetId: 'iss_1',
      reason: 'Planning run completed',
      authorUserId: 'user_1',
      authorExecutionId: 'agex_1',
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      object: 'projects.plan-lineage',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      successorId: 'plan_new',
      predecessorIds: ['plan_old'],
      targetType: 'issue',
      targetId: 'iss_1',
      reason: 'Planning run completed',
      provenance: { executionId: 'agex_1', runId: 'imprun_2' },
    })
    const edges = db.tx.planAssociation.createMany.mock.calls
      .map(([arg]) => arg.data)
      .flat()
      .filter((row: { relation: string }) => row.relation === 'supersedes')
    expect(edges).toEqual([
      expect.objectContaining({
        planId: 'plan_new',
        targetType: 'plan',
        targetId: 'plan_old',
      }),
    ])
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    planAssociation: { findFirst: vi.fn(), createMany: vi.fn() },
    plan: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    planRevision: { findFirst: vi.fn(), create: vi.fn(), count: vi.fn() },
    run: { findFirst: vi.fn(), update: vi.fn() },
  }
  return {
    tx,
    transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  }
})

vi.mock('../../../db/index.js', () => ({
  prisma: { $transaction: db.transaction },
}))

import { getError } from '../../../http/errors.js'
import { writeIssuePlan } from '../plan.repository.js'
import { updatePlan } from '../plans.repository.js'

const EXPECTED_MESSAGE =
  'This plan belongs to a completed run and cannot change. Write a new plan in a new folder and link it with the plan.supersede workflow.'

describe('plan immutability for completed runs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.tx.planAssociation.findFirst.mockResolvedValue(null)
    db.tx.plan.findMany.mockResolvedValue([
      { id: 'plan_1', status: 'active', currentRevisionId: 'rev_1' },
    ])
    db.tx.planRevision.findFirst.mockResolvedValue({
      contentFormat: 'markdown',
      contentJson: null,
    })
    db.tx.$queryRaw.mockResolvedValue([
      { id: 'plan_1', currentRevisionId: 'rev_1', status: 'active' },
    ])
  })

  it('defines plan/completed error with the exact message and HTTP 422', () => {
    const err = getError('plan/completed')
    expect(err.code).toBe('plan/completed')
    expect(err.message).toBe(EXPECTED_MESSAGE)
    expect(err.httpStatus).toBe(422)
  })

  it('blocks updatePlan when the plan is pinned to a completed Run and queries only completed status', async () => {
    db.tx.run.findFirst.mockResolvedValue({ id: 'imprun_done' })

    const result = await updatePlan(
      'ten_1',
      'prj_1',
      'plan_1',
      {
        body: '# Updated',
        contentFormat: 'markdown',
        contentJson: null,
        contentSchemaVersion: null,
      },
      1000n,
      'rev_1'
    )

    expect(result).toEqual({ status: 'completed-run' })
    expect(db.tx.run.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        planId: 'plan_1',
        status: 'completed',
      },
      select: { id: true },
    })
    expect(db.tx.plan.update).not.toHaveBeenCalled()
    expect(db.tx.planRevision.create).not.toHaveBeenCalled()
  })

  it('blocks updatePlan when the plan itself has status completed', async () => {
    db.tx.$queryRaw.mockResolvedValue([
      { id: 'plan_1', currentRevisionId: 'rev_1', status: 'completed' },
    ])
    db.tx.run.findFirst.mockResolvedValue(null)

    const result = await updatePlan(
      'ten_1',
      'prj_1',
      'plan_1',
      {
        body: '# Updated',
        contentFormat: 'markdown',
        contentJson: null,
        contentSchemaVersion: null,
      },
      1000n,
      'rev_1'
    )

    expect(result).toEqual({ status: 'completed-run' })
    expect(db.tx.plan.update).not.toHaveBeenCalled()
  })

  it('allows updatePlan when no completed Run pins the plan (e.g., active or failed/canceled run)', async () => {
    db.tx.run.findFirst.mockResolvedValue(null)
    db.tx.plan.update.mockResolvedValue({ id: 'plan_1', title: 'Plan 1' })
    db.tx.planRevision.count.mockResolvedValue(1)

    const result = await updatePlan(
      'ten_1',
      'prj_1',
      'plan_1',
      {
        body: '# Revised after failed run',
        contentFormat: 'markdown',
        contentJson: null,
        contentSchemaVersion: null,
        dryRun: true,
      },
      1000n,
      'rev_1'
    )

    expect(result).toEqual({ status: 'dry-run' })
  })

  it('blocks writeIssuePlan when the issue plan belongs to a completed Run', async () => {
    db.tx.run.findFirst.mockResolvedValue({ id: 'imprun_done' })

    const result = await writeIssuePlan({
      tenantId: 'ten_1',
      projectId: 'prj_1',
      issueId: 'iss_1',
      slug: 'plan',
      status: 'active',
      bodyMarkdown: '# Attempted edit',
      timestamp: 1000n,
      expectedRevisionId: 'rev_1',
    })

    expect(result).toEqual({ status: 'completed-run' })
    expect(db.tx.run.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId: 'ten_1',
        planId: 'plan_1',
        status: 'completed',
      },
      select: { id: true },
    })
    expect(db.tx.plan.update).not.toHaveBeenCalled()
  })
})

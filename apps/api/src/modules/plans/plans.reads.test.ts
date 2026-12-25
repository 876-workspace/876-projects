import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    plan: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    planAssociation: {
      findMany: vi.fn(),
    },
    planPhase: {
      findMany: vi.fn(),
    },
  },
}))

vi.mock('../../db/index.js', () => ({
  get prisma() {
    return prismaMock
  },
}))

import {
  findPlanByRefInProject,
  listPlanPhaseSummaries,
  listPlans,
} from './plans.reads.js'

describe('plans.reads project and phase query helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('findPlanByRefInProject resolves a plan by id or key within tenant and project', async () => {
    const plan = {
      id: 'wpg_1',
      key: 'status-flows-up',
      title: 'Status flows up',
      status: 'active',
    }
    prismaMock.plan.findFirst.mockResolvedValue(plan)

    const result = await findPlanByRefInProject(
      'prjten_1',
      'prj_1',
      'status-flows-up'
    )

    expect(result).toEqual(plan)
    expect(prismaMock.plan.findFirst).toHaveBeenCalledTimes(1)
    expect(prismaMock.plan.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId: 'prjten_1',
        projectId: 'prj_1',
        OR: [{ id: 'status-flows-up' }, { key: 'status-flows-up' }],
      },
      select: { id: true, key: true, title: true, status: true },
    })
  })

  it('listPlanPhaseSummaries lists phases ordered by number then position', async () => {
    const rows = [
      { id: 'pphase_1', number: 1, title: 'Phase 1', status: 'planned' },
      { id: 'pphase_2', number: 2, title: 'Phase 2', status: 'done' },
    ]
    prismaMock.planPhase.findMany.mockResolvedValue(rows)

    const result = await listPlanPhaseSummaries('prjten_1', 'wpg_1')

    expect(result).toEqual(rows)
    expect(prismaMock.planPhase.findMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.planPhase.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'prjten_1', planId: 'wpg_1' },
      orderBy: [{ number: 'asc' }, { position: 'asc' }],
      select: { id: true, number: true, title: true, status: true },
    })
  })

  it('listPlans filters by the folder of an imported Plan within tenant and project', async () => {
    prismaMock.plan.findMany.mockResolvedValue([])

    await listPlans('prjten_1', 'prj_1', { limit: 10, folder: 'short-reads' })

    expect(prismaMock.plan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'prjten_1',
          projectId: 'prj_1',
          sourceRef: 'plan:short-reads',
        }),
      })
    )
  })
})

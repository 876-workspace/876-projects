import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  runFindMany: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    run: {
      findMany: mocks.runFindMany,
    },
  },
}))

import { findRunByPlan } from '../delivery.repository.js'

describe('delivery.repository findRunByPlan', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('returns null when only failed or canceled Runs pin the plan', async () => {
    mocks.runFindMany.mockResolvedValue([
      { id: 'imprun_failed', status: 'failed' },
      { id: 'imprun_canceled', status: 'canceled' },
    ])

    const found = await findRunByPlan('ten_1', 'prj_1', 'plan_1')
    expect(found).toBeNull()
  })

  it('prefers an active Run over completed, failed, or canceled Runs', async () => {
    mocks.runFindMany.mockResolvedValue([
      { id: 'imprun_failed', status: 'failed' },
      { id: 'imprun_active', status: 'implementing' },
      { id: 'imprun_done', status: 'completed' },
    ])

    const found = await findRunByPlan('ten_1', 'prj_1', 'plan_1')
    expect(found).toEqual({ id: 'imprun_active', status: 'implementing' })
  })

  it('returns the completed Run when no active Run exists, ignoring newer failed/canceled Runs', async () => {
    mocks.runFindMany.mockResolvedValue([
      { id: 'imprun_canceled', status: 'canceled' },
      { id: 'imprun_failed', status: 'failed' },
      { id: 'imprun_done', status: 'completed' },
    ])

    const found = await findRunByPlan('ten_1', 'prj_1', 'plan_1')
    expect(found).toEqual({ id: 'imprun_done', status: 'completed' })
  })
})

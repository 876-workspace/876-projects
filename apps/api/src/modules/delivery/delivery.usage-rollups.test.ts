import { beforeEach, describe, expect, it, vi } from 'vitest'

const { queryRaw } = vi.hoisted(() => ({
  queryRaw: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: { $queryRaw: queryRaw },
}))

import { findExecutionIdsWithDescendants } from './delivery.repository.js'

beforeEach(() => {
  vi.clearAllMocks()
  queryRaw.mockResolvedValue([{ id: 'ex_root' }, { id: 'ex_child_other_run' }])
})

describe('findExecutionIdsWithDescendants', () => {

  it('short-circuits without querying when projectId is outside readable projectIds', async () => {
    const ids = await findExecutionIdsWithDescendants('t1', {
      projectId: 'p_forbidden',
      projectIds: ['p_allowed'],
    })
    expect(ids).toEqual([])
    expect(queryRaw).not.toHaveBeenCalled()
  })
})

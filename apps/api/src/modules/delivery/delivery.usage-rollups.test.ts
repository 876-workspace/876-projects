import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../db/generated/prisma/client.js'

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
  it('runs one recursive CTE query for issueId covering assignedIssueId, run.issueId, and delegated children', async () => {
    const ids = await findExecutionIdsWithDescendants('t1', {
      issueId: 'iss_1',
    })

    expect(ids).toEqual(['ex_root', 'ex_child_other_run'])
    expect(queryRaw).toHaveBeenCalledTimes(1)
    const sql = queryRaw.mock.calls[0]![0] as Prisma.Sql
    expect(sql.sql).toContain('WITH RECURSIVE seed AS')
    expect(sql.sql).toContain('child.parent_execution_id = t.id')
    expect(sql.sql).toContain('e.assigned_issue_id = ? OR r.issue_id = ?')
    expect(sql.values).toContain('t1')
    expect(sql.values).toContain('iss_1')
  })

  it('runs one recursive CTE query for goalId joining runs and issues to goal_id', async () => {
    const ids = await findExecutionIdsWithDescendants('t1', {
      goalId: 'ms_1',
    })

    expect(ids).toEqual(['ex_root', 'ex_child_other_run'])
    expect(queryRaw).toHaveBeenCalledTimes(1)
    const sql = queryRaw.mock.calls[0]![0] as Prisma.Sql
    expect(sql.sql).toContain('WITH RECURSIVE seed AS')
    expect(sql.sql).toContain('ri.goal_id = ? OR ai.goal_id = ?')
    expect(sql.values).toContain('ms_1')
  })

  it('short-circuits without querying when projectId is outside readable projectIds', async () => {
    const ids = await findExecutionIdsWithDescendants('t1', {
      projectId: 'p_forbidden',
      projectIds: ['p_allowed'],
    })
    expect(ids).toEqual([])
    expect(queryRaw).not.toHaveBeenCalled()
  })
})

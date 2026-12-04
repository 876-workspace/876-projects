import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryRaw = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({
  prisma: { $queryRaw: queryRaw },
}))

import {
  basisPoints,
  calculateExecutionFlow,
  executionFlowSql,
  hundredths,
} from './execution-flow.repository.js'
import type { CalcInput } from './statistics.types.js'

const base: CalcInput = {
  tenantId: 'ten_1',
  scope: { type: 'organization' },
  access: null,
  now: 1_700_000_000,
  window: { from: 1_000, to: 2_000 },
  spine: null,
  breakdown: null,
  limit: 10,
  filters: {},
}
const text = (sql: { sql: string }) => sql.sql.replace(/\s+/g, ' ')

/** Answers each query by a marker in its SQL, like a fixture of Executions. */
function fixture(answers: Record<string, unknown[]>) {
  queryRaw.mockImplementation(async (sql: { sql: string }) => {
    const query = text(sql)
    for (const [marker, rows] of Object.entries(answers))
      if (query.includes(marker)) return rows
    return []
  })
}

beforeEach(() => {
  queryRaw.mockReset()
})

describe('execution outcomes', () => {
  it('counts every finished Execution and keeps canceled as its own row', async () => {
    fixture({
      'GROUP BY e.status': [
        { key: 'completed', n: 6 },
        { key: 'failed', n: 2 },
        { key: 'canceled', n: 1 },
      ],
      'count(*)::int AS n': [{ n: 9, ok: 6 }],
    })
    const result = await calculateExecutionFlow(
      { ...base, breakdown: 'status' },
      'outcomes'
    )
    expect(result.value).toBe(9)
    expect(result.breakdown?.map((row) => row.key)).toEqual([
      'completed',
      'failed',
      'canceled',
    ])
  })

  it('reads any status for outcomes but never canceled for the success rate', () => {
    const outcomes = executionFlowSql(base, 'outcomes').total
    const rate = executionFlowSql(base, 'success-rate').total
    expect(outcomes.values).not.toContain('canceled')
    expect(rate.values.flat()).not.toContain('canceled')
    expect(rate.values.flat()).toEqual(
      expect.arrayContaining(['completed', 'failed', 'killed', 'interrupted', 'quota-exhausted'])
    )
  })

  it('scopes to a Project, a user and the caller access', () => {
    const sql = executionFlowSql(
      {
        ...base,
        scope: { type: 'project', id: 'prj_1' },
        access: { projectIds: ['prj_1'], allowShared: false, teamIds: undefined },
      },
      'outcomes'
    ).total
    expect(text(sql)).toContain('r.project_id = ?')
    expect(sql.values).toContain('prj_1')
    expect(
      executionFlowSql({ ...base, scope: { type: 'user', id: 'usr_1' } }, 'outcomes')
        .total.values
    ).toContain('usr_1')
  })
})

describe('success rate', () => {
  it('divides completed by all counted finishes from totals', async () => {
    fixture({ 'count(*)::int AS n': [{ n: 8, ok: 6 }] })
    expect((await calculateExecutionFlow(base, 'success-rate')).value).toBe(
      7500
    )
  })

  it('calculates each bucket from its own totals, never an average of rates', async () => {
    fixture({
      'width_bucket': [
        { idx: 1, n: 1, ok: 1 },
        { idx: 3, n: 9, ok: 0 },
      ],
      'count(*)::int AS n': [{ n: 10, ok: 1 }],
    })
    const spine = [
      { start: 1_000, end: 1_300 },
      { start: 1_300, end: 1_600 },
      { start: 1_600, end: 2_000 },
    ]
    const result = await calculateExecutionFlow({ ...base, spine }, 'success-rate')
    expect(result.value).toBe(1000)
    expect(result.series).toEqual([10_000, null, 0])
  })

  it('is unavailable when nothing finished', async () => {
    fixture({ 'count(*)::int AS n': [{ n: 0, ok: 0 }] })
    await expect(calculateExecutionFlow(base, 'success-rate')).rejects.toMatchObject({
      code: 'metrics/nothing-to-measure',
    })
  })

  it('rounds basis points and hundredths', () => {
    expect(basisPoints(2, 3)).toBe(6667)
    expect(hundredths(3, 2)).toBe(150)
  })
})

describe('attempts per Issue', () => {
  it('divides Executions by distinct Issues, in hundredths', async () => {
    fixture({ 'count(DISTINCT': [{ n: 7, issues: 4 }] })
    expect((await calculateExecutionFlow(base, 'per-issue')).value).toBe(175)
  })

  it('is unavailable without any Execution', async () => {
    fixture({ 'count(DISTINCT': [{ n: 0, issues: 0 }] })
    await expect(calculateExecutionFlow(base, 'per-issue')).rejects.toMatchObject({
      code: 'metrics/nothing-to-measure',
    })
  })
})

describe('queue wait', () => {
  it('reports the median wait', async () => {
    fixture({ percentile_cont: [{ n: 5, p50: 41.6 }] })
    expect((await calculateExecutionFlow(base, 'queue-wait')).value).toBe(42)
  })

  it('is unavailable when nothing started', async () => {
    fixture({ percentile_cont: [{ n: 0, p50: null }] })
    await expect(calculateExecutionFlow(base, 'queue-wait')).rejects.toMatchObject({
      code: 'metrics/nothing-to-measure',
    })
  })
})

describe('missing reports', () => {
  it('counts finished Executions whose only reports are synthetic', async () => {
    const query = executionFlowSql(base, 'missing-report').total
    const sql = text(query)
    expect(sql).toContain("rep.kind = 'recovery'")
    expect(sql).toContain("daemon:recovery:%")
    expect(sql).toContain("server:recovery:%")
    expect(sql).toContain('NOT EXISTS')
    expect(sql).toMatch(/EXISTS \(SELECT 1 FROM projects_execution_reports rep/)
    expect(query.values.flat()).not.toContain('canceled')
    fixture({ 'projects_execution_reports': [{ n: 3 }] })
    expect((await calculateExecutionFlow(base, 'missing-report')).value).toBe(3)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryRaw = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({
  prisma: { $queryRaw: queryRaw, goal: { count: vi.fn() } },
}))

import {
  calculateFlow,
  completedCountSql,
  durationMetricSql,
  reopenedMetricSql,
  scopeChangeSql,
  timeInStatusSql,
} from './flow-metrics.repository.js'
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

/** Answers each query by a marker in its SQL, like a fixture of Issues and events. */
function fixture(answers: {
  earliest?: number | null
  [marker: string]: unknown
}) {
  queryRaw.mockImplementation(async (sql: { sql: string }) => {
    const query = text(sql)
    if (query.includes('min(created_at)'))
      return [{ at: answers.earliest === undefined ? 500 : answers.earliest }]
    for (const [marker, rows] of Object.entries(answers))
      if (marker !== 'earliest' && query.includes(marker)) return rows
    return []
  })
}

// A block body: Vitest runs a function returned by a hook as its teardown, and
// `mockReset` returns the mock itself.
beforeEach(() => {
  queryRaw.mockReset()
})

describe('history', () => {
  it('is unavailable for a window that starts before the first event', async () => {
    fixture({ earliest: 1_500 })
    await expect(calculateFlow(base, 'cycle-time')).rejects.toMatchObject({
      code: 'metrics/no-history',
      message: 'History starts on 1970-01-01',
    })
  })

  it('is unavailable when the tenant has no events', async () => {
    fixture({ earliest: null })
    await expect(calculateFlow(base, 'reopened')).rejects.toMatchObject({
      code: 'metrics/no-history',
    })
  })
})

describe('cycle and lead time', () => {
  it('reports the median and p85 from SQL percentiles', async () => {
    fixture({ 'percentile_cont(0.85)': [{ n: 4, p50: 3600.4, p85: 7200 }] })
    const result = await calculateFlow(
      { ...base, breakdown: 'percentile' },
      'cycle-time'
    )
    expect(result.value).toBe(3600)
    expect(result.breakdown).toEqual([
      { key: 'p50', label: 'Median (p50)', value: 3600 },
      { key: 'p85', label: '85th percentile (p85)', value: 7200 },
    ])
    const sql = text(durationMetricSql(base, 'cycle-time').total)
    expect(sql).toContain('percentile_cont(0.5) WITHIN GROUP')
    expect(sql).toContain('(i.completed_at - i.started_at)')
    expect(sql).toContain('i.started_at IS NOT NULL')
    expect(text(durationMetricSql(base, 'lead-time').total)).toContain(
      '(i.completed_at - i.created_at)'
    )
  })

  it('leaves empty buckets out of the series', async () => {
    fixture({
      'percentile_cont(0.85)': [{ n: 2, p50: 100, p85: 100 }],
      width_bucket: [{ idx: 2, p50: 90 }],
    })
    const spine = [
      { start: 1_000, end: 1_500 },
      { start: 1_500, end: 2_000 },
    ]
    const result = await calculateFlow({ ...base, spine }, 'lead-time')
    expect(result.series).toEqual([null, 90])
  })

  it('has nothing to measure without finished Issues', async () => {
    fixture({ 'percentile_cont(0.85)': [{ n: 0, p50: null, p85: null }] })
    await expect(calculateFlow(base, 'cycle-time')).rejects.toMatchObject({
      code: 'metrics/nothing-to-measure',
    })
  })
})

describe('reopened Issues and the reopen rate', () => {
  it('counts distinct Issues with a reopened event', () => {
    const sql = text(reopenedMetricSql(base).total)
    expect(sql).toContain('count(DISTINCT e.issue_id)')
    expect(sql).toContain("e.type = 'reopened'")
    expect(sql).toContain('i.deleted_at IS NULL')
  })

  it('divides reopened by completed Issues in basis points', async () => {
    fixture({ 'count(DISTINCT': [{ n: 1 }], 'ws.category': [{ n: 8 }] })
    const result = await calculateFlow(base, 'reopen-rate')
    expect(result.value).toBe(1250)
  })

  it('is unavailable when nothing was completed', async () => {
    fixture({ 'count(DISTINCT': [{ n: 2 }], 'ws.category': [{ n: 0 }] })
    await expect(calculateFlow(base, 'reopen-rate')).rejects.toMatchObject({
      code: 'metrics/nothing-to-measure',
    })
    expect(text(completedCountSql(base).total)).toContain(
      "ws.category = 'completed'"
    )
  })
})

describe('scope changes', () => {
  const project = {
    ...base,
    scope: { type: 'project', id: 'prj_1' },
  } as CalcInput

  it('counts Issues created in and moved into a Project', () => {
    const sql = scopeChangeSql(project, 'added')
    expect(text(sql.total)).toContain('e.type = ?')
    expect(sql.total.values).toContain('project-changed')
    expect(text(sql.total)).toContain('e.to_value =')
    expect(text(sql.total)).toContain('i.created_at AS ts')
    expect(text(sql.total)).toContain('UNION ALL')
  })

  it('counts Issues canceled in and moved out of a Goal', () => {
    const goal = { ...base, scope: { type: 'goal', id: 'gol_1' } } as CalcInput
    const sql = scopeChangeSql(goal, 'removed')
    expect(sql.total.values).toContain('goal-changed')
    expect(text(sql.total)).toContain('e.from_value =')
    expect(text(sql.total)).toContain("ws.category = 'canceled'")
    expect(text(sql.total)).toContain('i.goal_id =')
  })

  it('sums both halves', async () => {
    fixture({ 'UNION ALL': [{ n: 5 }] })
    expect((await calculateFlow(project, 'scope-added')).value).toBe(5)
  })

  it('needs a project or goal scope', () => {
    expect(() => scopeChangeSql(base, 'added')).toThrow()
  })
})

describe('time in status', () => {
  it('averages seconds per workflow category over the finished Issues', async () => {
    fixture({
      'GROUP BY categorized.category': [
        { key: 'started', total: 600 },
        { key: 'unstarted', total: 200 },
      ],
      'count(*)::int AS n': [{ n: 2 }],
    })
    const result = await calculateFlow(
      { ...base, breakdown: 'status-category' },
      'time-in-status'
    )
    expect(result.value).toBe(400)
    expect(result.breakdown?.map((row) => [row.key, row.value])).toEqual([
      ['started', 300],
      ['unstarted', 100],
    ])
    const sql = text(timeInStatusSql(base))
    expect(sql).toContain('LAG(e.created_at)')
    expect(sql).toContain("e.type = 'status-changed'")
  })
})

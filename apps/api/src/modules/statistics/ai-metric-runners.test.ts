import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ queryRaw: vi.fn() }))
vi.mock('../../db/index.js', () => ({ prisma: { $queryRaw: mocks.queryRaw } }))

const {
  aiExecutionsMetricSql,
  aiCostMetricSql,
  calculateAiExecutions,
  calculateAiApiEquivalentCost,
} = await import('./ai-metric-runners.js')
const {
  buildPlatformAiExecutionsSql,
  buildPlatformAiOrganizationsByModelSql,
  buildPlatformAiCostSql,
  queryPlatformAiExecutions,
  queryPlatformAiOrganizationsByModel,
  queryPlatformAiApiEquivalentCost,
} = await import('./platform-statistics.repository.js')

const WINDOW = { from: 1_788_000_000, to: 1_788_864_000 }

beforeEach(() => {
  vi.clearAllMocks()
})

describe('organization AI metric runners', () => {
  const baseInput = {
    tenantId: 'ten_1',
    scope: { type: 'organization' as const },
    access: null,
    now: WINDOW.to,
    window: WINDOW,
    spine: null,
    breakdown: null as string | null,
    limit: 10,
    filters: {},
  }

  it.each([
    ['model', 'projects_ai_models', 'm.name'],
    ['model-family', 'projects_ai_model_families', 'f.name'],
    ['model-developer', 'projects_ai_organizations', 'o.name'],
    ['harness', 'projects_ai_harnesses', 'h.name'],
    ['reasoning', 'projects_execution_launch_provenance', 'lp.requested_effort'],
  ] as const)(
    'joins catalog/provenance table for %s breakdown label resolution',
    (dimension, expectedTable, expectedColumn) => {
      const sql = aiExecutionsMetricSql({
        ...baseInput,
        breakdown: dimension,
      }).breakdown(dimension)
      expect(sql.sql).toContain(expectedTable)
      expect(sql.sql).toContain(expectedColumn)
      expect(sql.sql).toContain("THEN 'Unknown'")
    }
  )

  it('calculates ai-executions with resolved breakdown labels', async () => {
    mocks.queryRaw
      .mockResolvedValueOnce([{ n: 12 }])
      .mockResolvedValueOnce([
        { key: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', value: 8 },
        { key: 'unknown', label: 'Unknown', value: 4 },
      ])

    const result = await calculateAiExecutions({
      ...baseInput,
      breakdown: 'model',
    })
    expect(result).toEqual({
      value: 12,
      series: null,
      breakdown: [
        { key: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', value: 8 },
        { key: 'unknown', label: 'Unknown', value: 4 },
      ],
    })
  })

  it('calculates ai-api-equivalent-cost in exact SQL minor units grouped by currency with developer labels', async () => {
    const sql = aiCostMetricSql({
      ...baseInput,
      breakdown: 'model-developer',
    })
    expect(sql.totals.sql).toContain(
      'SUM(COALESCE(u.reported_cost, u.calculated_cost)) * 100'
    )
    expect(sql.totals.sql).toContain('::bigint::text')
    expect(sql.breakdown('model-developer').sql).toContain(
      'projects_ai_organizations'
    )

    mocks.queryRaw
      .mockResolvedValueOnce([{ currency: 'USD', value: '1250' }])
      .mockResolvedValueOnce([
        {
          currency: 'USD',
          key: 'anthropic',
          label: 'Anthropic',
          value: '900',
        },
        {
          currency: 'USD',
          key: 'openai',
          label: 'OpenAI',
          value: '350',
        },
      ])

    const result = await calculateAiApiEquivalentCost({
      ...baseInput,
      breakdown: 'model-developer',
    })
    expect(result.groups).toEqual([
      {
        currency: 'USD',
        value: '1250',
        series: null,
        breakdown: [
          { key: 'anthropic', label: 'Anthropic', value: '900' },
          { key: 'openai', label: 'OpenAI', value: '350' },
        ],
      },
    ])
  })
})

describe('platform AI aggregate SQL (D14)', () => {
  it('never selects tenant_id or organization_id into platform result projections', () => {
    const execSql = buildPlatformAiExecutionsSql(WINDOW, 'model', 10)
    const orgsSql = buildPlatformAiOrganizationsByModelSql(WINDOW, 'model', 50)
    const costSql = buildPlatformAiCostSql(WINDOW, 'model-developer')

    // Ensure SELECT list never exposes raw tenant_id / organization_id columns.
    for (const query of [
      execSql.total,
      execSql.breakdown!,
      orgsSql.total,
      orgsSql.breakdown!,
      costSql.totals,
      costSql.breakdown!,
    ]) {
      const selectClause = query.sql.slice(
        0,
        query.sql.toUpperCase().indexOf('FROM ')
      )
      expect(selectClause).not.toMatch(/AS\s+"?(tenant|org)/i)
      expect(selectClause).not.toMatch(/,\s*e\.tenant_id/i)
      expect(selectClause).not.toContain('organization_id')
    }

    // Distinct organizations per model caps limit at 50 and joins catalog models for labels.
    expect(orgsSql.breakdown!.sql).toContain('count(DISTINCT e.tenant_id)::int')
    expect(orgsSql.breakdown!.sql).toContain('LEFT JOIN projects_ai_models m')
    expect(orgsSql.breakdown!.values).toContain(50)

    const capped = buildPlatformAiOrganizationsByModelSql(WINDOW, 'model', 200)
    expect(capped.breakdown!.values).toContain(50)
  })

  it('returns platform aggregates containing only catalog keys and labels, never tenant IDs', async () => {
    mocks.queryRaw
      .mockResolvedValueOnce([{ n: 25 }])
      .mockResolvedValueOnce([
        { key: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', value: 15 },
      ])
    const execs = await queryPlatformAiExecutions(WINDOW, 'model', 10)
    expect(execs).toEqual([
      {
        currency: null,
        value: '25',
        breakdown: [
          {
            key: 'claude-sonnet-5-5',
            label: 'Claude Sonnet 5.5',
            value: '15',
          },
        ],
      },
    ])
    expect(JSON.stringify(execs)).not.toMatch(/ten_|org_/)

    mocks.queryRaw
      .mockResolvedValueOnce([{ n: 7 }])
      .mockResolvedValueOnce([
        { key: 'gpt-6-2-sol', label: 'GPT-6.2 Sol', value: 6 },
      ])
    const byModel = await queryPlatformAiOrganizationsByModel(
      WINDOW,
      'model',
      50
    )
    expect(byModel[0]!.breakdown).toEqual([
      { key: 'gpt-6-2-sol', label: 'GPT-6.2 Sol', value: '6' },
    ])
    expect(JSON.stringify(byModel)).not.toMatch(/ten_|org_/)

    mocks.queryRaw
      .mockResolvedValueOnce([{ currency: 'USD', value: '4200' }])
      .mockResolvedValueOnce([
        { currency: 'USD', key: 'anthropic', label: 'Anthropic', value: '4200' },
      ])
    const cost = await queryPlatformAiApiEquivalentCost(
      WINDOW,
      'model-developer',
      10
    )
    expect(cost).toEqual([
      {
        currency: 'USD',
        value: '4200',
        breakdown: [{ key: 'anthropic', label: 'Anthropic', value: '4200' }],
      },
    ])
    expect(JSON.stringify(cost)).not.toMatch(/ten_|org_/)
  })
})

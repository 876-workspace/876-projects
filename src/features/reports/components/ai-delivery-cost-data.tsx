import type { UsageSummaryGroup } from '@876/projects/contracts'

import type { AiDeliveryReportQuery } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { Dashboard } from '@/design-system/data/dashboard'
import {
  buildCountRankedMetric,
  buildMoneyRankedMetric,
  buildTrendMetric,
  computeDelta,
  formatCompactTokens,
  formatEstimatedCost,
  parseCalendarDateSeconds,
  previousPeriodOf,
  toUsageSummaryRange,
} from '../dashboard-metrics'
import { DashboardKpiStrip, type DashboardKpiItem } from './dashboard-kpi-strip'
import {
  TabbedRankedListTile,
  type RankedListTab,
} from './tabbed-ranked-list-tile'
import { TabbedTrendTile, type TrendSeriesTab } from './tabbed-trend-tile'

const AI_USAGE_TILES = [
  defineTile({
    key: 'ai-usage-trend',
    title: 'Daily AI usage',
    kind: 'chart',
    sizes: ['full'],
    defaultSize: 'full',
    zone: 'grid',
    metrics: ['ai-daily-tokens', 'ai-daily-cost'],
  }),
  defineTile({
    key: 'ai-usage-by-project',
    title: 'Usage by project',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['ai-project-cost', 'ai-project-tokens'],
  }),
  defineTile({
    key: 'ai-usage-by-agent',
    title: 'Usage by model & harness',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['ai-model-tokens', 'ai-model-cost', 'ai-harness-tokens'],
  }),
] as const

const AI_USAGE_DASHBOARD = resolveDashboard(
  {
    key: 'reports-ai-delivery-usage',
    notices: [],
    actions: [],
    grid: [
      { tile: 'ai-usage-trend', size: 'full' },
      { tile: 'ai-usage-by-project', size: 'half' },
      { tile: 'ai-usage-by-agent', size: 'half' },
    ],
  },
  AI_USAGE_TILES,
  { permissions: [], modules: [] }
)

function groupTokens(group: UsageSummaryGroup): number {
  return (
    group.inputTokens +
    group.cachedInputTokens +
    group.cacheWriteTokens +
    group.outputTokens +
    group.reasoningTokens
  )
}

function summarizeGroups(groups: readonly UsageSummaryGroup[]) {
  let input = 0
  let output = 0
  let total = 0
  let unpriced = 0
  const currencies = new Set<string>()
  let cost = 0
  let hasPriced = false

  for (const group of groups) {
    input +=
      group.inputTokens + group.cachedInputTokens + group.cacheWriteTokens
    output += group.outputTokens + group.reasoningTokens
    total += groupTokens(group)
    unpriced += group.unpricedObservations
    if (group.estimatedCost !== null && group.currency) {
      currencies.add(group.currency.toUpperCase())
      cost += group.estimatedCost
      hasPriced = true
    }
  }

  const singleCurrency = currencies.size === 1 ? [...currencies][0]! : null
  return {
    input,
    output,
    total,
    unpriced,
    currency: singleCurrency,
    cost: hasPriced && singleCurrency ? cost : null,
  }
}

function majorToMinorCents(amount: number): bigint {
  return BigInt(Math.round(amount * 100))
}

export async function AiDeliveryCostDashboardData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const range = toUsageSummaryRange(period)
  const prevPeriod = previousPeriodOf(period)
  const prevRange = prevPeriod ? toUsageSummaryRange(prevPeriod) : null
  const projectFilter = period.projectId ? { projectId: period.projectId } : {}

  const [
    dayResult,
    prevDayResult,
    projectResult,
    modelResult,
    harnessResult,
    projectsList,
  ] = await Promise.all([
    projects.delivery.usage.summary(orgId, {
      ...range,
      groupBy: 'day',
      ...projectFilter,
    }),
    prevRange
      ? projects.delivery.usage.summary(orgId, {
          ...prevRange,
          groupBy: 'day',
          ...projectFilter,
        })
      : Promise.resolve(null),
    projects.delivery.usage.summary(orgId, {
      ...range,
      groupBy: 'project',
      ...projectFilter,
    }),
    projects.delivery.usage.summary(orgId, {
      ...range,
      groupBy: 'model',
      ...projectFilter,
    }),
    projects.delivery.usage.summary(orgId, {
      ...range,
      groupBy: 'harness',
      ...projectFilter,
    }),
    projects.projects.list(orgId, { limit: 100 }),
  ])

  const dayGroups = dayResult.error ? [] : (dayResult.data?.groups ?? [])
  const prevDayGroups =
    prevDayResult && !prevDayResult.error
      ? (prevDayResult.data?.groups ?? [])
      : []
  const projectGroups = projectResult.error
    ? []
    : (projectResult.data?.groups ?? [])
  const modelGroups = modelResult.error ? [] : (modelResult.data?.groups ?? [])
  const harnessGroups = harnessResult.error
    ? []
    : (harnessResult.data?.groups ?? [])

  if (
    dayResult.error &&
    projectResult.error &&
    modelResult.error &&
    harnessResult.error
  ) {
    return null
  }

  const projectNames = new Map<string, string>()
  for (const project of projectsList.data?.data ?? []) {
    projectNames.set(project.id, project.name)
  }

  const totals = summarizeGroups(dayGroups)
  const prevTotals =
    prevDayGroups.length > 0 ? summarizeGroups(prevDayGroups) : null

  const sortedDays = [...dayGroups].sort((a, b) => a.key.localeCompare(b.key))
  const sortedPrevDays = [...prevDayGroups].sort((a, b) =>
    a.key.localeCompare(b.key)
  )

  const tokenBuckets = sortedDays.flatMap((group, index) => {
    const start = parseCalendarDateSeconds(group.key)
    if (start === null) return []
    const prevGroup = sortedPrevDays[index]
    return [
      {
        start,
        end: start + 86_400,
        value: groupTokens(group),
        previous: prevGroup ? groupTokens(prevGroup) : null,
      },
    ]
  })
  const tokenTrend = buildTrendMetric({
    key: 'ai-daily-tokens',
    unit: 'count',
    granularity: 'day',
    period,
    comparisonPeriod: prevPeriod,
    buckets: tokenBuckets,
  })

  const hasDailyCost =
    totals.currency !== null &&
    sortedDays.some((group) => group.estimatedCost !== null)
  const costBuckets = hasDailyCost
    ? sortedDays.flatMap((group, index) => {
        const start = parseCalendarDateSeconds(group.key)
        if (start === null) return []
        const prevGroup = sortedPrevDays[index]
        return [
          {
            start,
            end: start + 86_400,
            value:
              group.estimatedCost !== null
                ? Math.round(group.estimatedCost * 100)
                : 0,
            previous:
              prevGroup && prevGroup.estimatedCost !== null
                ? Math.round(prevGroup.estimatedCost * 100)
                : null,
          },
        ]
      })
    : []
  const costTrend = hasDailyCost
    ? buildTrendMetric({
        key: 'ai-daily-cost',
        unit: 'money',
        granularity: 'day',
        period,
        comparisonPeriod: prevPeriod,
        currency: totals.currency,
        buckets: costBuckets,
      })
    : null

  const trendTabs: TrendSeriesTab[] = [
    {
      key: 'tokens',
      label: 'Tokens',
      result: tokenTrend,
      periodLabel: `${range.since} to ${range.until}`,
      emptyMessage: 'No token usage recorded in this period.',
    },
    ...(costTrend
      ? [
          {
            key: 'cost',
            label: 'Estimated cost',
            result: costTrend,
            currency: totals.currency,
            periodLabel: `${range.since} to ${range.until}`,
            emptyMessage: 'No priced usage recorded in this period.',
          },
        ]
      : []),
  ]

  const projectCurrency = summarizeGroups(projectGroups).currency
  const projectCostRows = projectCurrency
    ? projectGroups.flatMap((group) =>
        group.estimatedCost !== null &&
        group.currency?.toUpperCase() === projectCurrency
          ? [
              {
                key: group.key,
                label: projectNames.get(group.key) ?? group.key,
                minor: majorToMinorCents(group.estimatedCost),
              },
            ]
          : []
      )
    : []
  const projectHrefs: Record<string, string> = {}
  for (const group of projectGroups) {
    if (projectNames.has(group.key)) {
      projectHrefs[group.key] =
        `/reports/ai-delivery?from=${period.from}&to=${period.to}&projectId=${encodeURIComponent(group.key)}`
    }
  }

  const projectTabs: RankedListTab[] = [
    ...(projectCurrency && projectCostRows.length > 0
      ? [
          {
            key: 'project-cost',
            label: 'Cost by project',
            metricLabel: `Est. ${projectCurrency}`,
            result: buildMoneyRankedMetric(
              'ai-project-cost',
              projectCurrency,
              projectCostRows,
              { period }
            ),
            currency: projectCurrency,
            rowHrefs: projectHrefs,
            emptyMessage: 'No priced project usage in this period.',
          },
        ]
      : []),
    {
      key: 'project-tokens',
      label: 'Tokens by project',
      metricLabel: 'Tokens',
      result: buildCountRankedMetric(
        'ai-project-tokens',
        projectGroups.map((group) => ({
          key: group.key,
          label: projectNames.get(group.key) ?? group.key,
          value: groupTokens(group),
        })),
        { period }
      ),
      rowHrefs: projectHrefs,
      emptyMessage: 'No project token usage recorded in this period.',
    },
  ]

  const modelCurrency = summarizeGroups(modelGroups).currency
  const modelCostRows = modelCurrency
    ? modelGroups.flatMap((group) =>
        group.estimatedCost !== null &&
        group.currency?.toUpperCase() === modelCurrency
          ? [
              {
                key: group.key,
                label: group.key,
                minor: majorToMinorCents(group.estimatedCost),
              },
            ]
          : []
      )
    : []

  const agentTabs: RankedListTab[] = [
    {
      key: 'model-tokens',
      label: 'Models',
      metricLabel: 'Tokens',
      result: buildCountRankedMetric(
        'ai-model-tokens',
        modelGroups.map((group) => ({
          key: group.key,
          label: group.key,
          value: groupTokens(group),
        })),
        { period }
      ),
      emptyMessage: 'No model usage recorded in this period.',
    },
    ...(modelCurrency && modelCostRows.length > 0
      ? [
          {
            key: 'model-cost',
            label: 'Model cost',
            metricLabel: `Est. ${modelCurrency}`,
            result: buildMoneyRankedMetric(
              'ai-model-cost',
              modelCurrency,
              modelCostRows,
              { period }
            ),
            currency: modelCurrency,
            emptyMessage: 'No priced model usage recorded.',
          },
        ]
      : []),
    {
      key: 'harness-tokens',
      label: 'Harnesses',
      metricLabel: 'Tokens',
      result: buildCountRankedMetric(
        'ai-harness-tokens',
        harnessGroups.map((group) => ({
          key: group.key,
          label: group.key,
          value: groupTokens(group),
        })),
        { period }
      ),
      emptyMessage: 'No harness usage recorded in this period.',
    },
  ]

  const kpis: DashboardKpiItem[] = [
    {
      key: 'tokens-total',
      label: 'Total tokens',
      value: formatCompactTokens(totals.total),
      delta: computeDelta(totals.total, prevTotals?.total, 'neutral'),
    },
    {
      key: 'tokens-input',
      label: 'Input tokens',
      value: formatCompactTokens(totals.input),
      delta: computeDelta(totals.input, prevTotals?.input, 'neutral'),
    },
    {
      key: 'tokens-output',
      label: 'Output tokens',
      value: formatCompactTokens(totals.output),
      delta: computeDelta(totals.output, prevTotals?.output, 'neutral'),
    },
    {
      key: 'estimated-cost',
      label: 'Estimated cost',
      value: formatEstimatedCost(totals.cost, totals.currency),
      delta:
        totals.cost !== null &&
        prevTotals?.cost !== null &&
        prevTotals?.currency === totals.currency
          ? computeDelta(
              Math.round(totals.cost * 100),
              Math.round(prevTotals.cost * 100),
              'down-is-good'
            )
          : null,
      hint:
        totals.unpriced > 0
          ? `${totals.unpriced} unpriced observations`
          : totals.cost !== null
            ? 'Estimate'
            : undefined,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      {totals.total > 0 || totals.cost !== null ? (
        <DashboardKpiStrip items={kpis} label="AI token and cost usage" />
      ) : null}
      <Dashboard
        dashboard={AI_USAGE_DASHBOARD}
        renderTile={(tile, size) => {
          if (tile.key === 'ai-usage-trend') {
            return (
              <TabbedTrendTile
                title="Daily AI usage"
                size={size}
                tabs={trendTabs}
              />
            )
          }
          if (tile.key === 'ai-usage-by-project') {
            return (
              <TabbedRankedListTile
                title="Usage by project"
                size={size}
                tabs={projectTabs}
              />
            )
          }
          return (
            <TabbedRankedListTile
              title="Usage by model and harness"
              size={size}
              tabs={agentTabs}
            />
          )
        }}
      />
    </div>
  )
}

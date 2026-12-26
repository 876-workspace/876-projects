import Link from 'next/link'
import {
  totalTokens,
  type UsageFigures,
  type UsageSummaryGroup,
} from '@876/projects/contracts'

import type { AiDeliveryReportQuery } from '@/types/reporting'
import { projects } from '@/lib/clients/projects'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { Dashboard } from '@/design-system/data/dashboard'
import {
  buildCountRankedMetric,
  buildMoneyRankedMetric,
  buildTrendMetric,
  parseCalendarDateSeconds,
  previousPeriodOf,
  toUsageSummaryRange,
} from '../dashboard-metrics'
import {
  API_PRICE_LABEL,
  formatApiValue,
  formatCompactNumber,
  paidAmount,
  unpricedNote,
} from '@/features/usage/usage-amounts'
import {
  addDays,
  daysOf,
  historyHref,
} from '@/features/usage/history/usage-history-query'
import { usageChange } from '@/features/usage/usage-change'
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
    metrics: ['ai-daily-tokens', 'ai-daily-api-value'],
  }),
  defineTile({
    key: 'ai-usage-by-project',
    title: 'Usage by project',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['ai-project-api-value', 'ai-project-tokens'],
  }),
  defineTile({
    key: 'ai-usage-by-agent',
    title: 'Usage by model & harness',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['ai-model-tokens', 'ai-model-api-value', 'ai-harness-tokens'],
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

/** Whole cents, for charts that draw minor units. Rounded from the exact text. */
function cents({ apiValue }: Pick<UsageFigures, 'apiValue'>): bigint | null {
  if (apiValue === null) return null
  const [whole = '0', fraction = ''] = apiValue.split('.')
  const thousandths = BigInt(whole + fraction.slice(0, 3).padEnd(3, '0'))
  return (thousandths + 5n) / 10n
}
const plotCents = (figures: UsageFigures) => {
  const minor = cents(figures)
  return minor === null ? null : Number(minor)
}

/** Groups with a value in the currency of the whole range. */
function valueRows(
  groups: readonly UsageSummaryGroup[],
  currency: string | null,
  labelOf: (key: string) => string = (key) => key
) {
  return groups.flatMap((group) => {
    const minor = cents(group)
    return minor === null || currency === null || group.currency !== currency
      ? []
      : [{ key: group.key, label: labelOf(group.key), minor }]
  })
}

/** A group whose tokens nobody reported has no place in a ranking. */
function tokenRows(
  groups: readonly UsageSummaryGroup[],
  labelOf: (key: string) => string = (key) => key
) {
  return groups.flatMap((group) => {
    const value = totalTokens(group)
    return value === null
      ? []
      : [{ key: group.key, label: labelOf(group.key), value }]
  })
}

export async function AiDeliveryCostDashboardData({
  orgId,
  period,
  historyIsOffered,
}: {
  orgId: string
  period: AiDeliveryReportQuery
  /** Whether this person may open the usage history. */
  historyIsOffered: boolean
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

  const total = dayResult.data?.total ?? null
  const prevTotal =
    prevDayGroups.length > 0 ? (prevDayResult?.data?.total ?? null) : null

  const sortedDays = [...dayGroups].sort((a, b) => a.key.localeCompare(b.key))
  const prevDays = new Map(prevDayGroups.map((group) => [group.key, group]))
  /** The day at the same place in the previous range. Days without usage have none. */
  const prevDayOf = (day: string) =>
    prevRange
      ? prevDays.get(
          addDays(
            prevRange.since,
            daysOf({ since: range.since, until: day }).length - 1
          )
        )
      : undefined

  const tokenBuckets = sortedDays.flatMap((group) => {
    const start = parseCalendarDateSeconds(group.key)
    const value = totalTokens(group)
    if (start === null || value === null) return []
    const prevGroup = prevDayOf(group.key)
    return [
      {
        start,
        end: start + 86_400,
        value,
        previous: prevGroup ? totalTokens(prevGroup) : null,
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

  const currency = total?.currency ?? null
  const valueBuckets = sortedDays.flatMap((group) => {
    const start = parseCalendarDateSeconds(group.key)
    const value = plotCents(group)
    // A day without a price is not a day that cost nothing.
    if (start === null || value === null) return []
    const prevGroup = prevDayOf(group.key)
    return [
      {
        start,
        end: start + 86_400,
        value,
        previous: prevGroup ? plotCents(prevGroup) : null,
      },
    ]
  })
  const valueTrend =
    currency !== null && valueBuckets.length > 0
      ? buildTrendMetric({
          key: 'ai-daily-api-value',
          unit: 'money',
          granularity: 'day',
          period,
          comparisonPeriod: prevPeriod,
          currency,
          buckets: valueBuckets,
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
    ...(valueTrend
      ? [
          {
            key: 'api-value',
            label: API_PRICE_LABEL,
            result: valueTrend,
            currency,
            periodLabel: `${range.since} to ${range.until}`,
            emptyMessage: 'No priced usage recorded in this period.',
          },
        ]
      : []),
  ]

  const projectCurrency = projectResult.data?.total.currency ?? null
  const projectValueRows = valueRows(
    projectGroups,
    projectCurrency,
    (key) => projectNames.get(key) ?? key
  )
  const projectHrefs: Record<string, string> = {}
  for (const group of projectGroups) {
    if (projectNames.has(group.key)) {
      projectHrefs[group.key] =
        `/reports/ai-delivery?from=${period.from}&to=${period.to}&projectId=${encodeURIComponent(group.key)}`
    }
  }

  const projectTabs: RankedListTab[] = [
    ...(projectCurrency && projectValueRows.length > 0
      ? [
          {
            key: 'project-api-value',
            label: 'Value by project',
            metricLabel: `${API_PRICE_LABEL}, ${projectCurrency}`,
            result: buildMoneyRankedMetric(
              'ai-project-api-value',
              projectCurrency,
              projectValueRows,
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
        tokenRows(projectGroups, (key) => projectNames.get(key) ?? key),
        { period }
      ),
      rowHrefs: projectHrefs,
      emptyMessage: 'No project token usage recorded in this period.',
    },
  ]

  const modelCurrency = modelResult.data?.total.currency ?? null
  const modelValueRows = valueRows(modelGroups, modelCurrency)

  const agentTabs: RankedListTab[] = [
    {
      key: 'model-tokens',
      label: 'Models',
      metricLabel: 'Tokens',
      result: buildCountRankedMetric(
        'ai-model-tokens',
        tokenRows(modelGroups),
        { period }
      ),
      emptyMessage: 'No model usage recorded in this period.',
    },
    ...(modelCurrency && modelValueRows.length > 0
      ? [
          {
            key: 'model-api-value',
            label: 'Model value',
            metricLabel: `${API_PRICE_LABEL}, ${modelCurrency}`,
            result: buildMoneyRankedMetric(
              'ai-model-api-value',
              modelCurrency,
              modelValueRows,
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
        tokenRows(harnessGroups),
        { period }
      ),
      emptyMessage: 'No harness usage recorded in this period.',
    },
  ]

  const paid = total ? paidAmount(total) : null
  const tokensOf = (figures: UsageFigures | null) =>
    figures && totalTokens(figures)
  const count = (
    key: string,
    label: string,
    of: (figures: UsageFigures | null) => number | null
  ): DashboardKpiItem => ({
    key,
    label,
    value: formatCompactNumber(of(total)),
    delta: usageChange(of(total), of(prevTotal)),
  })
  const kpis: DashboardKpiItem[] = [
    count('tokens-total', 'Total tokens', tokensOf),
    count('tokens-input', 'Input tokens', (of) => of && of.inputTokens),
    count('tokens-output', 'Output tokens', (of) => of && of.outputTokens),
    {
      key: 'api-value',
      label: API_PRICE_LABEL,
      value: (total && formatApiValue(total)) ?? '—',
      delta:
        total && prevTotal?.currency === currency
          ? usageChange(total.apiValue, prevTotal.apiValue)
          : null,
      hint: unpricedNote(total?.unpricedRequests ?? 0) ?? undefined,
    },
    ...(paid ? [{ key: 'paid', label: paid.label, value: paid.amount }] : []),
  ]

  return (
    <div className="flex flex-col gap-4">
      {historyIsOffered ? (
        <Link
          href={historyHref({ range: 'custom', ...range, ...projectFilter })}
          className="text-small text-fg-muted hover:text-fg self-end hover:underline"
        >
          Open history
        </Link>
      ) : null}
      {tokensOf(total) || total?.apiValue ? (
        <DashboardKpiStrip items={kpis} label="AI token usage and value" />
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

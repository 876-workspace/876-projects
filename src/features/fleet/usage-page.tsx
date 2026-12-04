'use client'

import { useMemo, useState } from 'react'
import type { FleetStatus } from '@876/projects/contracts'
import { AI_PROVIDERS } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import {
  buildCountRankedMetric,
  buildPercentRankedMetric,
  buildTrendMetric,
} from '@/features/reports/dashboard-metrics'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from '@/features/reports/components/dashboard-kpi-strip'
import { TabbedRankedListTile } from '@/features/reports/components/tabbed-ranked-list-tile'
import {
  TabbedTrendTile,
  type TrendSeriesTab,
} from '@/features/reports/components/tabbed-trend-tile'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { NativeSelect } from '@/design-system/forms/native-select'
import { AccountCard } from './account-card'
import { FLEET_REFRESH_MS } from './fleet-data'
import { fetchFleet } from './fleet-page'
import {
  freshnessOf,
  groupByProvider,
  type ProviderGroup,
  windowUsages,
} from './fleet-view-model'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Dashboard } from '@/design-system/data/dashboard'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

const USAGE_TILES = [
  defineTile({
    key: 'usage-history-trend',
    title: 'Usage change history',
    kind: 'chart',
    sizes: ['wide'],
    defaultSize: 'wide',
    zone: 'grid',
    metrics: ['fleet-usage-history'],
  }),
  defineTile({
    key: 'usage-accounts-ranked',
    title: 'Account usage',
    kind: 'list',
    sizes: ['card'],
    defaultSize: 'card',
    zone: 'grid',
    metrics: ['fleet-account-used-percent', 'fleet-accounts-by-provider'],
  }),
] as const

const USAGE_DASHBOARD = resolveDashboard(
  {
    key: 'fleet-usage',
    notices: [],
    actions: [],
    grid: [
      { tile: 'usage-history-trend', size: 'wide' },
      { tile: 'usage-accounts-ranked', size: 'card' },
    ],
  },
  USAGE_TILES,
  { permissions: [], modules: [] }
)

function providerIdentity(key: string) {
  return (
    AI_PROVIDERS.find((entry) => entry.key === key) ?? {
      name: key,
      iconKey: null,
    }
  )
}

const refreshInterval = () => FLEET_REFRESH_MS

function AccountGrid({
  accounts,
  machines,
  now,
}: {
  accounts: ProviderGroup['accounts']
  machines: FleetStatus['machines']
  now: number
}) {
  return (
    <ul className="grid gap-3 @min-[40rem]:grid-cols-2">
      {accounts.map((account) => (
        <li key={account.accountRef} className="min-w-0">
          <AccountCard account={account} machines={machines} now={now} />
        </li>
      ))}
    </ul>
  )
}

function ProviderSection({
  group,
  machines,
  now,
}: {
  group: ProviderGroup
  machines: FleetStatus['machines']
  now: number
}) {
  const provider = providerIdentity(group.provider)
  const active = group.accounts.filter((entry) => entry.status !== 'disabled')
  const paused = group.accounts.filter((entry) => entry.status === 'disabled')
  return (
    <section aria-label={`Provider ${provider.name}`} className="space-y-3">
      <h2 className="text-fg text-heading flex items-center gap-2 font-medium">
        <AiBrandIcon
          iconKey={provider.iconKey}
          name={provider.name}
          size={20}
        />
        {provider.name}
      </h2>
      {active.length > 0 ? (
        <AccountGrid accounts={active} machines={machines} now={now} />
      ) : null}
      {paused.length > 0 ? (
        <details data-testid="paused-accounts" className="space-y-3">
          <summary className="text-fg-muted text-small cursor-pointer py-1">
            Paused accounts ({paused.length})
          </summary>
          <AccountGrid accounts={paused} machines={machines} now={now} />
        </details>
      ) : null}
    </section>
  )
}

/** The accounts by provider, each once with its windows, status and where it is read. */
export function UsagePage({
  initialFleet,
  initialError = false,
  generatedAt,
}: {
  initialFleet: FleetStatus
  initialError?: boolean
  generatedAt: number
}) {
  const live = useLiveSnapshot(
    initialFleet,
    generatedAt,
    initialError ? 'error' : 'ok',
    true,
    fetchFleet,
    refreshInterval
  )
  const [providerFilter, setProviderFilter] = useState<string>('all')

  const allGroups = useMemo(
    () => groupByProvider(live.data.accounts),
    [live.data.accounts]
  )
  const visibleGroups = useMemo(
    () =>
      providerFilter === 'all'
        ? allGroups
        : allGroups.filter((group) => group.provider === providerFilter),
    [allGroups, providerFilter]
  )
  const visibleAccounts = useMemo(
    () => visibleGroups.flatMap((group) => group.accounts),
    [visibleGroups]
  )

  const kpis = useMemo<DashboardKpiItem[]>(() => {
    const total = visibleAccounts.length
    const exhausted = visibleAccounts.filter(
      (account) => account.status === 'exhausted'
    ).length
    const available = total - exhausted
    let fresh = 0
    let stale = 0
    for (const account of visibleAccounts) {
      const { freshness } = freshnessOf(account, live.now)
      if (freshness === 'fresh') fresh += 1
      if (freshness === 'stale') stale += 1
    }
    const collectors = visibleAccounts.filter((account) =>
      Boolean(account.collector)
    ).length

    return [
      { key: 'accounts', label: 'Accounts', value: total },
      {
        key: 'available',
        label: 'Available',
        value: available,
        valueTone: total > 0 && available === 0 ? 'bad' : undefined,
        hint: exhausted > 0 ? `${exhausted} out of quota` : undefined,
      },
      {
        key: 'fresh',
        label: 'Fresh readings',
        value: fresh,
        valueTone: stale > 0 ? 'warn' : undefined,
        hint: stale > 0 ? `${stale} stale` : undefined,
      },
      {
        key: 'collectors',
        label: 'Active collectors',
        value: collectors,
      },
    ]
  }, [visibleAccounts, live.now])

  const dashboardData = useMemo(() => {
    const trendTabs: TrendSeriesTab[] = []
    for (const account of visibleAccounts) {
      for (const series of account.history ?? []) {
        const points = series.points.filter(
          (point): point is [number, number] => point[1] !== null
        )
        if (points.length === 0) continue
        const kindLabel = series.windowKind
          .replace(/_/g, ' ')
          .replace(/^five hour$/, '5-hour')
        const tabLabel = [account.label, series.scopeModel, kindLabel]
          .filter(Boolean)
          .join(' · ')
        const sorted = [...points].sort((a, b) => a[0] - b[0])
        trendTabs.push({
          key: `${account.accountRef}-${series.harnessKey}-${series.bucket}-${series.windowKind}-${series.scopeModel ?? ''}`,
          label: tabLabel,
          periodLabel: '% used',
          result: buildTrendMetric({
            key: `fleet-usage-${account.accountRef}`,
            unit: 'percent',
            granularity: 'hour',
            buckets: sorted.map(([observedAt, usedPercent], index) => ({
              start: observedAt,
              end: sorted[index + 1]?.[0] ?? observedAt + 3600,
              value: Math.round(usedPercent * 100),
            })),
          }),
          emptyMessage: 'No usage change history recorded yet.',
        })
        if (trendTabs.length >= 4) break
      }
      if (trendTabs.length >= 4) break
    }
    if (trendTabs.length === 0) {
      trendTabs.push({
        key: 'empty',
        label: 'Usage history',
        result: buildTrendMetric({
          key: 'fleet-usage-history',
          unit: 'percent',
          granularity: 'hour',
          buckets: [],
        }),
        emptyMessage: 'No usage change history recorded yet.',
      })
    }

    const usedRows = visibleAccounts.flatMap((account) => {
      const windows = windowUsages(account, live.now)
      const percents = windows
        .map((w) =>
          w.remainingPercent === null
            ? null
            : Math.max(0, 100 - w.remainingPercent)
        )
        .filter((value): value is number => value !== null)
      if (percents.length === 0) return []
      return [
        {
          key: account.accountRef,
          label: account.label,
          value: Math.max(...percents),
        },
      ]
    })

    const usedMetric = buildPercentRankedMetric(
      'fleet-account-used-percent',
      usedRows
    )
    const providerMetric = buildCountRankedMetric(
      'fleet-accounts-by-provider',
      visibleGroups.map((group) => ({
        key: group.provider,
        label: providerIdentity(group.provider).name,
        value: group.accounts.length,
      }))
    )

    return { trendTabs, usedMetric, providerMetric }
  }, [visibleAccounts, visibleGroups, live.now])

  const activeChips: ActiveFilterChip[] =
    providerFilter !== 'all'
      ? [
          {
            id: 'provider',
            field: 'Provider',
            value: providerIdentity(providerFilter).name,
            onRemove: () => setProviderFilter('all'),
            removeLabel: 'Remove provider filter',
          },
        ]
      : []

  return (
    <div className="@container space-y-6">
      {live.failed || live.authRequired ? (
        <Callout
          tone="negative"
          role="alert"
          label="Usage could not be refreshed"
        >
          Showing the last available readings.
        </Callout>
      ) : null}

      {allGroups.length === 0 ? (
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No accounts reporting.</EmptyTitle>
                <EmptyDescription>
                  Accounts appear here once a machine reads their usage.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <>
          {allGroups.length > 1 ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-end">
                <ListFilterMenu
                  label="Filter"
                  activeCount={activeChips.length}
                  onClear={
                    activeChips.length > 0
                      ? () => setProviderFilter('all')
                      : undefined
                  }
                >
                  <FilterField
                    label="Provider"
                    htmlFor="fleet-usage-provider-filter"
                  >
                    <NativeSelect
                      id="fleet-usage-provider-filter"
                      value={providerFilter}
                      onChange={(event) =>
                        setProviderFilter(event.target.value)
                      }
                      className="w-full"
                    >
                      <option value="all">All providers</option>
                      {allGroups.map((group) => (
                        <option key={group.provider} value={group.provider}>
                          {providerIdentity(group.provider).name}
                        </option>
                      ))}
                    </NativeSelect>
                  </FilterField>
                </ListFilterMenu>
              </div>
              {activeChips.length > 0 ? (
                <ActiveFilterChips
                  chips={activeChips}
                  onClearAll={() => setProviderFilter('all')}
                />
              ) : null}
            </div>
          ) : null}

          <DashboardKpiStrip items={kpis} label="Fleet usage summary" />

          <Dashboard
            dashboard={USAGE_DASHBOARD}
            renderTile={(tile, size) => {
              if (tile.key === 'usage-history-trend') {
                return (
                  <TabbedTrendTile
                    title="Usage change history"
                    size={size}
                    tabs={dashboardData.trendTabs}
                  />
                )
              }
              return (
                <TabbedRankedListTile
                  title="Account usage"
                  size={size}
                  tabs={[
                    {
                      key: 'used',
                      label: 'Tightest usage',
                      metricLabel: '% used',
                      result: dashboardData.usedMetric,
                      emptyMessage: 'No percent readings reported yet.',
                    },
                    {
                      key: 'providers',
                      label: 'By provider',
                      metricLabel: 'Accounts',
                      result: dashboardData.providerMetric,
                      emptyMessage: 'No accounts reporting.',
                    },
                  ]}
                />
              )
            }}
          />

          {visibleGroups.map((group) => (
            <ProviderSection
              key={group.provider}
              group={group}
              machines={live.data.machines}
              now={live.now}
            />
          ))}
        </>
      )}
    </div>
  )
}

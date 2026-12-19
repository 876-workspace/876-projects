'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import type {
  CurrentDeployments,
  Deployment,
  ReleaseDetail,
} from '@876/projects/contracts'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import type { ReportPeriod } from '@/types/reporting'
import { Card, CardContent } from '@/design-system/data/card'
import { Dashboard } from '@/design-system/data/dashboard'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { ReleaseCompareDrawer } from '@/features/projects/releases/release-compare-drawer'
import {
  buildReleaseCompareData,
  formatFreezeBanner,
  formatReleaseDate,
  readApiJson,
  type DeployFreezeInfo,
  type ReleaseCompareData,
  type ShippedReportRow,
} from '@/features/projects/releases/release-helpers'
import { Callout } from '@/design-system/data/callout'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import {
  bucketTimestampsByPeriod,
  buildCountRankedMetric,
  buildTrendMetric,
} from '../dashboard-metrics'
import { DashboardKpiStrip, type DashboardKpiItem } from './dashboard-kpi-strip'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import { TabbedTrendTile } from './tabbed-trend-tile'

type DeploymentEdition = Deployment['edition']

export interface DeployedUnitSummary {
  key: string
  projectId: string
  projectName: string
  unitId: string
  unitName: string
  production: {
    version: string
    releaseId: string
    edition: DeploymentEdition
  } | null
  staging: {
    version: string
    releaseId: string
    edition: DeploymentEdition
  } | null
  latestRelease: {
    version: string
    releaseId: string
  } | null
  pendingChanges: number | null
}

const DEPLOYED_TILES = [
  defineTile({
    key: 'deployed-trend',
    title: 'Deployments over time',
    kind: 'chart',
    sizes: ['wide'],
    defaultSize: 'wide',
    zone: 'grid',
    metrics: ['deployments-timeline'],
  }),
  defineTile({
    key: 'deployed-breakdown',
    title: 'Deployment breakdown',
    kind: 'list',
    sizes: ['card'],
    defaultSize: 'card',
    zone: 'grid',
    metrics: [
      'deployments-by-project',
      'deployments-by-edition',
      'deployments-by-env',
    ],
  }),
] as const

const DEPLOYED_DASHBOARD = resolveDashboard(
  {
    key: 'reports-deployed',
    notices: [],
    actions: [],
    grid: [
      { tile: 'deployed-trend', size: 'wide' },
      { tile: 'deployed-breakdown', size: 'card' },
    ],
  },
  DEPLOYED_TILES,
  { permissions: [], modules: [] }
)

function aggregateDeployedRows(
  items: CurrentDeployments['items'],
  projectNames: Record<string, string>,
  latestByUnitId: Record<string, { version: string; releaseId: string }>,
  pendingByUnitId: Record<string, number>
): DeployedUnitSummary[] {
  const byUnit = new Map<string, DeployedUnitSummary>()
  for (const item of items) {
    const unitName = item.packageName ?? item.unit
    const existing = byUnit.get(item.releaseUnitId) ?? {
      key: item.releaseUnitId,
      projectId: item.projectId,
      projectName: recordDisplayName(projectNames[item.projectId], 'Project unavailable', item.projectId),
      unitId: item.releaseUnitId,
      unitName,
      production: null,
      staging: null,
      latestRelease: latestByUnitId[item.releaseUnitId] ?? null,
      pendingChanges: pendingByUnitId[item.releaseUnitId] ?? null,
    }
    if (item.deployment.environment === 'production') {
      existing.production = {
        version: item.version,
        releaseId: item.releaseId,
        edition: item.deployment.edition,
      }
    } else if (item.deployment.environment === 'staging') {
      existing.staging = {
        version: item.version,
        releaseId: item.releaseId,
        edition: item.deployment.edition,
      }
    }
    byUnit.set(item.releaseUnitId, existing)
  }
  return [...byUnit.values()].sort((a, b) =>
    a.unitName.localeCompare(b.unitName)
  )
}

function escapeCsv(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export function DeployedReportView({
  items,
  projectNames = {},
  latestByUnitId = {},
  pendingByUnitId = {},
  shippedRows,
  freeze = null,
  period,
  defaultFromDate = '',
  defaultToDate = '',
  preloadedDetailsById = {},
  title,
  description,
  periodNav,
}: {
  items: CurrentDeployments['items']
  projectNames?: Record<string, string>
  latestByUnitId?: Record<string, { version: string; releaseId: string }>
  pendingByUnitId?: Record<string, number>
  shippedRows?: ShippedReportRow[]
  freeze?: DeployFreezeInfo | null
  period?: ReportPeriod
  defaultFromDate?: string
  defaultToDate?: string
  preloadedDetailsById?: Record<string, ReleaseDetail>
  title?: string
  description?: string
  periodNav?: ReactNode
}) {
  const [tab, setTab] = useState<'current' | 'shipped'>('current')
  const [editionFilter, setEditionFilter] = useState<string>('all')
  const [fromDate, setFromDate] = useState(defaultFromDate)
  const [toDate, setToDate] = useState(defaultToDate)

  const [compareOpen, setCompareOpen] = useState(false)
  const [compareLoading, setCompareLoading] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [compareData, setCompareData] = useState<ReleaseCompareData | null>(
    null
  )

  const currentRows = useMemo(
    () =>
      aggregateDeployedRows(
        items,
        projectNames,
        latestByUnitId,
        pendingByUnitId
      ),
    [items, projectNames, latestByUnitId, pendingByUnitId]
  )

  const resolvedShippedRows = useMemo<ShippedReportRow[]>(() => {
    if (shippedRows) return shippedRows
    return items
      .filter(
        (item) =>
          item.deployment.environment === 'production' &&
          item.deployment.status === 'succeeded'
      )
      .map((item) => ({
        releaseId: item.releaseId,
        projectId: item.projectId,
        projectName: recordDisplayName(projectNames[item.projectId], 'Project unavailable', item.projectId),
        unitId: item.releaseUnitId,
        unitName: item.packageName ?? item.unit,
        version: item.version,
        edition: item.deployment.edition,
        shippedAt: item.deployment.finishedAt ?? item.deployment.startedAt,
        providerUrl: item.deployment.url,
      }))
  }, [shippedRows, items, projectNames])

  const filteredShipped = useMemo(() => {
    const fromSeconds = fromDate
      ? Math.floor(new Date(`${fromDate}T00:00:00Z`).getTime() / 1000)
      : null
    const toSeconds = toDate
      ? Math.floor(new Date(`${toDate}T23:59:59Z`).getTime() / 1000)
      : null

    return resolvedShippedRows.filter((row) => {
      if (editionFilter !== 'all' && row.edition !== editionFilter) return false
      if (fromSeconds !== null && row.shippedAt < fromSeconds) return false
      if (toSeconds !== null && row.shippedAt > toSeconds) return false
      return true
    })
  }, [resolvedShippedRows, editionFilter, fromDate, toDate])

  const dashboardMetrics = useMemo(() => {
    const timestamps = items.map(
      (item) => item.deployment.finishedAt ?? item.deployment.startedAt
    )
    const { granularity, buckets } = bucketTimestampsByPeriod(
      timestamps,
      period
    )
    const trend = buildTrendMetric({
      key: 'deployments-timeline',
      unit: 'count',
      granularity,
      period,
      buckets,
    })

    const byProjectCounts = new Map<string, { label: string; count: number }>()
    const byEditionCounts = new Map<string, number>()
    const byEnvCounts = new Map<string, number>()

    for (const row of currentRows) {
      const existing = byProjectCounts.get(row.projectId) ?? {
        label: row.projectName,
        count: 0,
      }
      existing.count += 1
      byProjectCounts.set(row.projectId, existing)
    }
    for (const item of items) {
      const edition = item.deployment.edition || 'none'
      byEditionCounts.set(edition, (byEditionCounts.get(edition) ?? 0) + 1)
      const env = item.deployment.environment
      byEnvCounts.set(env, (byEnvCounts.get(env) ?? 0) + 1)
    }

    return {
      trend,
      byProject: buildCountRankedMetric(
        'deployments-by-project',
        [...byProjectCounts.entries()].map(([key, entry]) => ({
          key,
          label: entry.label,
          value: entry.count,
        })),
        { period }
      ),
      byEdition: buildCountRankedMetric(
        'deployments-by-edition',
        [...byEditionCounts.entries()].map(([key, count]) => ({
          key,
          label: key,
          value: count,
        })),
        { period }
      ),
      byEnvironment: buildCountRankedMetric(
        'deployments-by-env',
        [...byEnvCounts.entries()].map(([key, count]) => ({
          key,
          label: key,
          value: count,
        })),
        { period }
      ),
    }
  }, [items, currentRows, period])

  const kpis = useMemo<DashboardKpiItem[]>(() => {
    const inProd = currentRows.filter((row) => row.production !== null).length
    const inStaging = currentRows.filter((row) => row.staging !== null).length
    const hasPending = currentRows.some((row) => row.pendingChanges !== null)
    const totalPending = currentRows.reduce(
      (sum, row) => sum + (row.pendingChanges ?? 0),
      0
    )
    return [
      { key: 'units', label: 'Release units', value: currentRows.length },
      { key: 'production', label: 'In production', value: inProd },
      { key: 'staging', label: 'In staging', value: inStaging },
      hasPending
        ? {
            key: 'pending',
            label: 'Pending changes',
            value: totalPending,
            valueTone: totalPending > 0 ? 'warn' : undefined,
          }
        : {
            key: 'shipped',
            label: 'Shipped releases',
            value: filteredShipped.length,
          },
    ]
  }, [currentRows, filteredShipped.length])

  async function handleCompareStagingToProd(row: DeployedUnitSummary) {
    if (!row.production || !row.staging) return
    setCompareOpen(true)
    setCompareLoading(true)
    setCompareError(null)
    try {
      const fetchDetail = async (id: string): Promise<ReleaseDetail | null> => {
        if (preloadedDetailsById[id]) return preloadedDetailsById[id]!
        const res = await fetch(
          `/api/projects/${encodeURIComponent(row.projectId)}/releases/${encodeURIComponent(id)}?detail=1`
        )
        const payload = await readApiJson<{ data?: ReleaseDetail }>(res)
        return res.ok && payload?.data ? payload.data : null
      }
      const [prod, staging] = await Promise.all([
        fetchDetail(row.production.releaseId),
        fetchDetail(row.staging.releaseId),
      ])
      if (!prod || !staging) {
        setCompareError('Could not load details to compare environments.')
        setCompareData(null)
        return
      }
      setCompareData(buildReleaseCompareData(row.unitName, prod, staging))
    } catch {
      setCompareError('Could not compare staging against production.')
      setCompareData(null)
    } finally {
      setCompareLoading(false)
    }
  }

  function handleExportShippedCsv() {
    const header = ['Unit', 'Project', 'Version', 'Edition', 'Shipped']
    const lines = [
      header.join(','),
      ...filteredShipped.map((row) =>
        [
          escapeCsv(row.unitName),
          escapeCsv(row.projectName),
          escapeCsv(row.version),
          escapeCsv(row.edition ?? ''),
          escapeCsv(formatReleaseDate(row.shippedAt)),
        ].join(',')
      ),
    ]
    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'shipped-releases.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const shippedChips: ActiveFilterChip[] = []
  if (fromDate && fromDate !== defaultFromDate) {
    shippedChips.push({
      id: 'from',
      field: 'From',
      value: fromDate,
      onRemove: () => setFromDate(defaultFromDate),
      removeLabel: 'Remove from date filter',
    })
  }
  if (toDate && toDate !== defaultToDate) {
    shippedChips.push({
      id: 'to',
      field: 'To',
      value: toDate,
      onRemove: () => setToDate(defaultToDate),
      removeLabel: 'Remove to date filter',
    })
  }
  if (editionFilter !== 'all') {
    shippedChips.push({
      id: 'edition',
      field: 'Edition',
      value: editionFilter,
      onRemove: () => setEditionFilter('all'),
      removeLabel: 'Remove edition filter',
    })
  }
  const clearShippedFilters = () => {
    setFromDate(defaultFromDate)
    setToDate(defaultToDate)
    setEditionFilter('all')
  }

  const viewSwitch = (
    <div role="tablist" aria-label="Deployment views" className="ds-segmented">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'current'}
        aria-current={tab === 'current' ? 'true' : undefined}
        onClick={() => setTab('current')}
        className="ds-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
      >
        Current
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'shipped'}
        aria-current={tab === 'shipped' ? 'true' : undefined}
        onClick={() => setTab('shipped')}
        className="ds-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
      >
        Shipped
      </button>
    </div>
  )

  const shippedControls =
    tab === 'shipped' ? (
      <>
        <ListFilterMenu
          label="Filter"
          activeCount={shippedChips.length}
          onClear={shippedChips.length > 0 ? clearShippedFilters : undefined}
        >
          <FilterField label="From" htmlFor="shipped-from-date">
            <Input
              id="shipped-from-date"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </FilterField>
          <FilterField label="To" htmlFor="shipped-to-date">
            <Input
              id="shipped-to-date"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </FilterField>
          <FilterField label="Edition" htmlFor="shipped-edition">
            <NativeSelect
              id="shipped-edition"
              value={editionFilter}
              onChange={(event) => setEditionFilter(event.target.value)}
              className="w-full"
            >
              <option value="all">All editions</option>
              <option value="cloud">cloud</option>
              <option value="community">community</option>
              <option value="none">none</option>
            </NativeSelect>
          </FilterField>
        </ListFilterMenu>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleExportShippedCsv}
        >
          Export
        </Button>
      </>
    ) : null

  const activeChipRow =
    tab === 'shipped' && shippedChips.length > 0 ? (
      <ActiveFilterChips
        chips={shippedChips}
        onClearAll={clearShippedFilters}
      />
    ) : undefined

  return (
    <div className="flex flex-col">
      {title ? (
        <PageHeader.Root>
          <PageHeader.Title>
            <PageTitle>{title}</PageTitle>
            <p className="sr-only">{description}</p>
          </PageHeader.Title>
          <PageHeader.Controls>
            {
            <>
              {viewSwitch}
              {shippedControls}
              {periodNav}
            </>
          }
            {activeChipRow}
          </PageHeader.Controls>
        </PageHeader.Root>
      ) : (
        <div className="mb-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {viewSwitch}
            <div className="flex flex-wrap items-center gap-2">
              {shippedControls}
              {periodNav}
            </div>
          </div>
          {activeChipRow}
        </div>
      )}

      <div className="space-y-5">
        {freeze ? (
          <Callout tone="warning" role="status">
            {formatFreezeBanner(freeze)}
          </Callout>
        ) : null}

        {currentRows.length > 0 ? (
          <>
            <DashboardKpiStrip items={kpis} label="Deployments summary" />
            <Dashboard
              dashboard={DEPLOYED_DASHBOARD}
              renderTile={(tile, size) => {
                if (tile.key === 'deployed-trend') {
                  return (
                    <TabbedTrendTile
                      title="Deployments over time"
                      size={size}
                      tabs={[
                        {
                          key: 'deployments',
                          label: 'Deployments',
                          result: dashboardMetrics.trend,
                          emptyMessage:
                            'No deployments recorded in this period.',
                        },
                      ]}
                    />
                  )
                }
                return (
                  <TabbedRankedListTile
                    title="Deployment breakdown"
                    size={size}
                    tabs={[
                      {
                        key: 'project',
                        label: 'Projects',
                        metricLabel: 'Units',
                        result: dashboardMetrics.byProject,
                        emptyMessage: 'No projects deployed.',
                      },
                      {
                        key: 'edition',
                        label: 'Editions',
                        metricLabel: 'Deploys',
                        result: dashboardMetrics.byEdition,
                        emptyMessage: 'No editions recorded.',
                      },
                      {
                        key: 'environment',
                        label: 'Environments',
                        metricLabel: 'Deploys',
                        result: dashboardMetrics.byEnvironment,
                        emptyMessage: 'No environments recorded.',
                      },
                    ]}
                  />
                )
              }}
            />
          </>
        ) : null}

        {tab === 'current' ? (
          <div role="tabpanel">
            <Card aria-label="What's deployed" className="py-2">
              <CardContent className="px-0">
                {currentRows.length === 0 ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>No deployments recorded yet</EmptyTitle>
                      <EmptyDescription>
                        Deployments across the organization appear here once a
                        unit has been deployed to an environment.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Unit</TableHead>
                        <TableHead>Project</TableHead>
                        <TableHead>Production</TableHead>
                        <TableHead>Staging</TableHead>
                        <TableHead>Latest release</TableHead>
                        <TableHead className="text-right tabular-nums">
                          Pending changes
                        </TableHead>
                        <TableHead aria-label="Actions" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {currentRows.map((row) => {
                        const canCompare =
                          Boolean(row.production && row.staging) &&
                          row.production?.releaseId !== row.staging?.releaseId
                        return (
                          <TableRow key={row.key}>
                            <TableCell>
                              <Link
                                href={`/projects/${encodeURIComponent(row.projectId)}/releases/units/${encodeURIComponent(row.unitId)}`}
                                className="text-fg font-medium hover:underline"
                              >
                                {row.unitName}
                              </Link>
                            </TableCell>
                            <TableCell>
                              <Link
                                href={`/projects/${encodeURIComponent(row.projectId)}/releases`}
                                className="text-fg-muted hover:underline"
                              >
                                {row.projectName}
                              </Link>
                            </TableCell>
                            <TableCell>
                              {row.production ? (
                                <div className="flex items-center gap-1.5">
                                  <Link
                                    href={`/projects/${encodeURIComponent(row.projectId)}/releases/${encodeURIComponent(row.production.releaseId)}`}
                                    className="font-mono text-xs font-medium hover:underline"
                                  >
                                    {row.production.version}
                                  </Link>
                                  {row.production.edition !== 'none' ? (
                                    <span className="text-fg-muted text-caption">
                                      {row.production.edition}
                                    </span>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-fg-muted">—</span>
                              )}
                            </TableCell>
                            <TableCell>
                              {row.staging ? (
                                <Link
                                  href={`/projects/${encodeURIComponent(row.projectId)}/releases/${encodeURIComponent(row.staging.releaseId)}`}
                                  className="font-mono text-xs font-medium hover:underline"
                                >
                                  {row.staging.version}
                                </Link>
                              ) : (
                                <span className="text-fg-muted">—</span>
                              )}
                            </TableCell>
                            <TableCell>
                              {row.latestRelease ? (
                                <Link
                                  href={`/projects/${encodeURIComponent(row.projectId)}/releases/${encodeURIComponent(row.latestRelease.releaseId)}`}
                                  className="font-mono text-xs hover:underline"
                                >
                                  {row.latestRelease.version}
                                </Link>
                              ) : (
                                <span className="text-fg-muted">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {row.pendingChanges !== null
                                ? row.pendingChanges
                                : '—'}
                            </TableCell>
                            <TableCell className="text-right">
                              {canCompare ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    handleCompareStagingToProd(row)
                                  }
                                >
                                  Compare
                                </Button>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        ) : (
          <div role="tabpanel">
            <Card aria-label="Shipped" className="py-2">
              <CardContent className="px-0">
                {filteredShipped.length === 0 ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>
                        Nothing reached production in this period.
                      </EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  (() => {
                    const uniqueEditions = new Set(
                      filteredShipped.map((r) => r.edition ?? 'none')
                    )
                    const foldEdition =
                      filteredShipped.length >= 2 && uniqueEditions.size === 1
                    return (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Unit</TableHead>
                            <TableHead>Project</TableHead>
                            <TableHead>Version</TableHead>
                            {!foldEdition ? (
                              <TableHead>Edition</TableHead>
                            ) : null}
                            <TableHead>Shipped</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredShipped.map((row) => (
                            <TableRow
                              key={`${row.releaseId}-${row.edition ?? 'none'}-${row.shippedAt}`}
                            >
                              <TableCell>
                                <Link
                                  href={`/projects/${encodeURIComponent(row.projectId)}/releases/units/${encodeURIComponent(row.unitId)}`}
                                  className="text-fg font-medium hover:underline"
                                >
                                  {row.unitName}
                                </Link>
                              </TableCell>
                              <TableCell className="text-fg-muted">
                                {row.projectName}
                              </TableCell>
                              <TableCell>
                                <Link
                                  href={`/projects/${encodeURIComponent(row.projectId)}/releases/${encodeURIComponent(row.releaseId)}`}
                                  className="font-mono text-xs font-medium hover:underline"
                                >
                                  {row.version}
                                </Link>
                              </TableCell>
                              {!foldEdition ? (
                                <TableCell className="text-fg-muted text-small">
                                  {row.edition && row.edition !== 'none'
                                    ? row.edition
                                    : '—'}
                                </TableCell>
                              ) : null}
                              <TableCell className="text-fg-muted">
                                {formatReleaseDate(row.shippedAt)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )
                  })()
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <ReleaseCompareDrawer
        open={compareOpen}
        onOpenChange={setCompareOpen}
        loading={compareLoading}
        error={compareError}
        data={compareData}
      />
    </div>
  )
}

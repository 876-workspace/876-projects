'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import type {
  CurrentDeployments,
  Deployment,
  ReleaseDetail,
} from '@876/projects/contracts'
import {
  Card,
  CardContent,
} from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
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
      projectName: projectNames[item.projectId] ?? item.projectId,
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
  defaultFromDate = '',
  defaultToDate = '',
  preloadedDetailsById = {},
  title,
  description,
  subnav,
}: {
  items: CurrentDeployments['items']
  projectNames?: Record<string, string>
  latestByUnitId?: Record<string, { version: string; releaseId: string }>
  pendingByUnitId?: Record<string, number>
  shippedRows?: ShippedReportRow[]
  freeze?: DeployFreezeInfo | null
  defaultFromDate?: string
  defaultToDate?: string
  preloadedDetailsById?: Record<string, ReleaseDetail>
  title?: string
  description?: string
  subnav?: ReactNode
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
        projectName: projectNames[item.projectId] ?? item.projectId,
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
        <ResourceToolbar
          title={title}
          description={description}
          controls={
            <>
              {viewSwitch}
              {shippedControls}
            </>
          }
          filters={activeChipRow}
        />
      ) : (
        <div className="mb-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {viewSwitch}
            {shippedControls ? (
              <div className="flex items-center gap-2">{shippedControls}</div>
            ) : null}
          </div>
          {activeChipRow}
        </div>
      )}

      <div className="space-y-5">
        {subnav}
        {freeze ? (
          <Callout tone="warning" role="status">
            {formatFreezeBanner(freeze)}
          </Callout>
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

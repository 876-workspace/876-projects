'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type {
  CurrentDeployments,
  Deployment,
  ReleaseDetail,
} from '@876/projects/contracts'
import { ProjectsTable } from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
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
}) {
  const [tab, setTab] = useState<'current' | 'shipped'>('current')
  const [editionFilter, setEditionFilter] = useState<string>('all')
  const [fromDate, setFromDate] = useState(defaultFromDate)
  const [toDate, setToDate] = useState(defaultToDate)

  const [compareOpen, setCompareOpen] = useState(false)
  const [compareLoading, setCompareLoading] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [compareData, setCompareData] = useState<ReleaseCompareData | null>(null)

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
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'shipped-releases.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      {freeze ? (
        <ProjectsNotice tone="warning" title={formatFreezeBanner(freeze)} />
      ) : null}

      <div>
        <div
          role="tablist"
          aria-label="Deployment views"
          className="projects-segmented"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'current'}
            aria-current={tab === 'current' ? 'true' : undefined}
            onClick={() => setTab('current')}
            className="projects-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            Current
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'shipped'}
            aria-current={tab === 'shipped' ? 'true' : undefined}
            onClick={() => setTab('shipped')}
            className="projects-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            Shipped
          </button>
        </div>

        {tab === 'current' ? (
          <div role="tabpanel" className="pt-3">
            <ProjectsTableCard ariaLabel="What's deployed">
              {currentRows.length === 0 ? (
                <ProjectsEmptyState
                  title="No deployments recorded yet"
                  description="Deployments across the organization appear here once a unit has been deployed to an environment."
                />
              ) : (
                <ProjectsTable
                  columns={[
                    { key: 'unit', header: 'Unit' },
                    { key: 'project', header: 'Project' },
                    { key: 'production', header: 'Production' },
                    { key: 'staging', header: 'Staging' },
                    { key: 'latest', header: 'Latest release' },
                    {
                      key: 'pending',
                      header: 'Pending changes',
                      className: 'text-right tabular-nums',
                    },
                    { key: 'compare', header: '' },
                  ]}
                >
                  {currentRows.map((row) => {
                    const canCompare =
                      Boolean(row.production && row.staging) &&
                      row.production?.releaseId !== row.staging?.releaseId
                    return (
                      <tr key={row.key}>
                        <td>
                          <Link
                            href={`/projects/${encodeURIComponent(row.projectId)}/releases/units/${encodeURIComponent(row.unitId)}`}
                            className="text-fg font-medium hover:underline"
                          >
                            {row.unitName}
                          </Link>
                        </td>
                        <td>
                          <Link
                            href={`/projects/${encodeURIComponent(row.projectId)}/releases`}
                            className="text-fg-muted hover:underline"
                          >
                            {row.projectName}
                          </Link>
                        </td>
                        <td>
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
                        </td>
                        <td>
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
                        </td>
                        <td>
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
                        </td>
                        <td className="text-right tabular-nums">
                          {row.pendingChanges !== null
                            ? row.pendingChanges
                            : '—'}
                        </td>
                        <td className="text-right">
                          {canCompare ? (
                            <ProjectsButton
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleCompareStagingToProd(row)}
                            >
                              Compare
                            </ProjectsButton>
                          ) : null}
                        </td>
                      </tr>
                    )
                  })}
                </ProjectsTable>
              )}
            </ProjectsTableCard>
          </div>
        ) : (
          <div role="tabpanel" className="pt-3">
            <ProjectsTableCard
              title="Shipped"
              toolbar={
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="space-y-1">
                      <ProjectsFieldLabel htmlFor="shipped-from-date">
                        From
                      </ProjectsFieldLabel>
                      <ProjectsInput
                        id="shipped-from-date"
                        type="date"
                        value={fromDate}
                        onChange={(event) => setFromDate(event.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <ProjectsFieldLabel htmlFor="shipped-to-date">
                        To
                      </ProjectsFieldLabel>
                      <ProjectsInput
                        id="shipped-to-date"
                        type="date"
                        value={toDate}
                        onChange={(event) => setToDate(event.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <ProjectsFieldLabel htmlFor="shipped-edition">
                        Edition
                      </ProjectsFieldLabel>
                      <ProjectsNativeSelect
                        id="shipped-edition"
                        value={editionFilter}
                        onChange={(event) =>
                          setEditionFilter(event.target.value)
                        }
                      >
                        <option value="all">All editions</option>
                        <option value="cloud">cloud</option>
                        <option value="community">community</option>
                        <option value="none">none</option>
                      </ProjectsNativeSelect>
                    </div>
                  </div>
                  <ProjectsButton
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExportShippedCsv}
                  >
                    Export
                  </ProjectsButton>
                </div>
              }
            >
              {filteredShipped.length === 0 ? (
                <ProjectsEmptyState title="Nothing reached production in this period." />
              ) : (
                (() => {
                  const uniqueEditions = new Set(
                    filteredShipped.map((r) => r.edition ?? 'none')
                  )
                  const foldEdition =
                    filteredShipped.length >= 2 && uniqueEditions.size === 1
                  return (
                    <ProjectsTable
                      columns={[
                        { key: 'unit', header: 'Unit' },
                        { key: 'project', header: 'Project' },
                        { key: 'version', header: 'Version' },
                        ...(!foldEdition
                          ? [{ key: 'edition', header: 'Edition' }]
                          : []),
                        { key: 'shipped', header: 'Shipped' },
                      ]}
                    >
                      {filteredShipped.map((row) => (
                        <tr
                          key={`${row.releaseId}-${row.edition ?? 'none'}-${row.shippedAt}`}
                        >
                          <td>
                            <Link
                              href={`/projects/${encodeURIComponent(row.projectId)}/releases/units/${encodeURIComponent(row.unitId)}`}
                              className="text-fg font-medium hover:underline"
                            >
                              {row.unitName}
                            </Link>
                          </td>
                          <td className="text-fg-muted">{row.projectName}</td>
                          <td>
                            <Link
                              href={`/projects/${encodeURIComponent(row.projectId)}/releases/${encodeURIComponent(row.releaseId)}`}
                              className="font-mono text-xs font-medium hover:underline"
                            >
                              {row.version}
                            </Link>
                          </td>
                          {!foldEdition ? (
                            <td className="text-fg-muted text-small">
                              {row.edition && row.edition !== 'none'
                                ? row.edition
                                : '—'}
                            </td>
                          ) : null}
                          <td className="text-fg-muted">
                            {formatReleaseDate(row.shippedAt)}
                          </td>
                        </tr>
                      ))}
                    </ProjectsTable>
                  )
                })()
              )}
            </ProjectsTableCard>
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

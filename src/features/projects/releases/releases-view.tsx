'use client'

import { useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type {
  ChangeEntry,
  Release,
  ReleaseDetail,
  ReleaseUnit,
  ReleaseUnitStatus,
} from '@876/projects/contracts'
import { ProjectsTable } from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { StatusChip } from '@/design-system/data/status-dot'
import { useTableDensity } from '@/design-system/data/table-density'
import { TableDensityToggle } from '@/design-system/data/table-density-toggle'
import {
  ProjectsDialog,
  ProjectsDialogClose,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
  ProjectsDialogTrigger,
} from '@/design-system/overlays/projects-dialog'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import { ReleaseCompareDrawer } from './release-compare-drawer.js'
import {
  READINESS_CHECK_LABELS,
  RELEASE_STATUS_LABELS,
  buildReleaseCompareData,
  deriveHotfixCommitsNotOnMain,
  formatFreezeBanner,
  formatReadinessSummary,
  formatReleaseDate,
  readApiJson,
  readinessTone,
  releaseStatusTone,
  unitDisplayName,
  type DeployFreezeInfo,
  type ReleaseCompareData,
  type ReleaseReadiness,
} from './release-helpers.js'

export interface ReleasesViewProps {
  projectId: string
  units: ReleaseUnit[]
  selectedUnitId: string | null
  unitStatus: ReleaseUnitStatus | null
  initialReleases: Release[]
  changeCountsByReleaseId?: Record<string, number>
  readinessByReleaseId?: Record<string, ReleaseReadiness>
  preloadedDetailsById?: Record<string, ReleaseDetail>
  freeze?: DeployFreezeInfo | null
  canManageReleases: boolean
  unitNamesBySoftwareEntityId?: Record<string, string>
}

export function ReleasesView({
  projectId,
  units,
  selectedUnitId,
  unitStatus,
  initialReleases,
  changeCountsByReleaseId = {},
  readinessByReleaseId = {},
  preloadedDetailsById = {},
  freeze = null,
  canManageReleases,
  unitNamesBySoftwareEntityId = {},
}: ReleasesViewProps) {
  const router = useRouter()
  const [releases, setReleases] = useState(initialReleases)
  const [activeUnitId, setActiveUnitId] = useState<string | null>(
    selectedUnitId ?? units[0]?.id ?? null
  )
  const [activeStatus, setActiveStatus] = useState<ReleaseUnitStatus | null>(
    unitStatus
  )
  const [loadingUnit, setLoadingUnit] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [prepareOpen, setPrepareOpen] = useState(false)
  const [prepareVersion, setPrepareVersion] = useState(
    unitStatus?.proposedVersion ?? ''
  )
  const [preparePre, setPreparePre] = useState<'none' | 'alpha' | 'beta'>('none')
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)

  const [expandedReadinessId, setExpandedReadinessId] = useState<string | null>(
    null
  )
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([])
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareLoading, setCompareLoading] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [compareData, setCompareData] = useState<ReleaseCompareData | null>(null)
  const [density, setDensity] = useTableDensity('project-releases')

  const unitById = useMemo(
    () => new Map(units.map((unit) => [unit.id, unit])),
    [units]
  )

  function resolveUnitLabel(unit: ReleaseUnit): string {
    return (
      unitNamesBySoftwareEntityId[unit.softwareEntityId] ?? unitDisplayName(unit)
    )
  }

  const activeUnit = activeUnitId ? unitById.get(activeUnitId) ?? null : null
  const activeUnitLabel = activeUnit ? resolveUnitLabel(activeUnit) : 'unit'

  const filteredReleases = useMemo(() => {
    if (!activeUnitId) return releases
    return releases.filter((release) => release.releaseUnitId === activeUnitId)
  }, [releases, activeUnitId])

  const latestReleasedVersion = useMemo(() => {
    const released = filteredReleases.find((r) => r.status === 'released')
    return released?.version ?? 'unreleased'
  }, [filteredReleases])

  const activeStatusCurrent = activeStatus?.current
  const productionReleaseIds = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const current of activeStatusCurrent ?? []) {
      if (current.environment !== 'production') continue
      const existing = map.get(current.releaseId) ?? []
      existing.push(current.edition === 'none' ? 'Production' : current.edition)
      map.set(current.releaseId, existing)
    }
    return map
  }, [activeStatusCurrent])

  async function handleSelectUnit(nextUnitId: string) {
    setActiveUnitId(nextUnitId)
    setSelectedForCompare([])
    setLoadError(null)
    setLoadingUnit(true)
    try {
      const [statusRes, listRes] = await Promise.all([
        fetch(
          `/api/projects/${encodeURIComponent(projectId)}/release-units/${encodeURIComponent(nextUnitId)}/status`
        ),
        fetch(
          `/api/projects/${encodeURIComponent(projectId)}/releases?unit=${encodeURIComponent(nextUnitId)}&limit=100`
        ),
      ])
      const statusPayload = await readApiJson<{
        data?: ReleaseUnitStatus
        error?: string
      }>(statusRes)
      const listPayload = await readApiJson<{
        data?: { data: Release[] }
        error?: string
      }>(listRes)
      if (!statusRes.ok) {
        setLoadError(statusPayload?.error ?? 'Could not load unit status.')
      } else if (statusPayload?.data) {
        setActiveStatus(statusPayload.data)
        setPrepareVersion(statusPayload.data.proposedVersion ?? '')
      }
      if (listRes.ok && listPayload?.data?.data) {
        setReleases(listPayload.data.data)
      }
    } catch {
      setLoadError('Could not load release unit status.')
    } finally {
      setLoadingUnit(false)
    }
  }

  async function handlePrepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeUnit) return
    setPreparing(true)
    setPrepareError(null)
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/release-units/${encodeURIComponent(activeUnit.id)}/releases/prepare`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...(preparePre !== 'none' ? { pre: preparePre } : {}),
            ...(prepareVersion.trim()
              ? { version: prepareVersion.trim() }
              : {}),
          }),
        }
      )
      const payload = await readApiJson<{ data?: Release; error?: string }>(
        response
      )
      if (!response.ok || !payload?.data) {
        setPrepareError(payload?.error ?? 'Could not prepare release.')
        return
      }
      setReleases((previous) => [payload.data!, ...previous])
      setPrepareOpen(false)
      router.refresh()
    } catch {
      setPrepareError('Could not prepare release.')
    } finally {
      setPreparing(false)
    }
  }

  function toggleCompareId(releaseId: string) {
    setSelectedForCompare((prev) => {
      if (prev.includes(releaseId)) {
        return prev.filter((id) => id !== releaseId)
      }
      if (prev.length >= 2) {
        return [prev[1]!, releaseId]
      }
      return [...prev, releaseId]
    })
  }

  async function openCompareDrawer() {
    if (selectedForCompare.length !== 2) return
    const [firstId, secondId] = selectedForCompare as [string, string]
    setCompareOpen(true)
    setCompareLoading(true)
    setCompareError(null)
    try {
      const loadDetail = async (id: string): Promise<ReleaseDetail | null> => {
        if (preloadedDetailsById[id]) return preloadedDetailsById[id]!
        const res = await fetch(
          `/api/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(id)}?detail=1`
        )
        const payload = await readApiJson<{ data?: ReleaseDetail }>(res)
        return res.ok && payload?.data ? payload.data : null
      }
      const [first, second] = await Promise.all([
        loadDetail(firstId),
        loadDetail(secondId),
      ])
      if (!first || !second) {
        setCompareError('Could not load details for the selected releases.')
        setCompareData(null)
        return
      }
      const ordered =
        first.createdAt <= second.createdAt ? [first, second] : [second, first]
      setCompareData(
        buildReleaseCompareData(activeUnitLabel, ordered[0]!, ordered[1]!)
      )
    } catch {
      setCompareError('Could not compare selected releases.')
      setCompareData(null)
    } finally {
      setCompareLoading(false)
    }
  }

  const pendingEntries: ChangeEntry[] = activeStatus?.pending ?? []
  const proposedVersion = activeStatus?.proposedVersion ?? '0.1.0'

  return (
    <div className="space-y-5">
      {freeze ? (
        <ProjectsNotice tone="warning" title={formatFreezeBanner(freeze)} />
      ) : null}

      {loadError ? <ProjectsNotice tone="error" title={loadError} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {units.length > 1 ? (
            <div className="flex items-center gap-2">
              <label
                htmlFor="release-unit-switcher"
                className="text-fg-muted text-caption font-medium"
              >
                Unit
              </label>
              <ProjectsNativeSelect
                id="release-unit-switcher"
                value={activeUnitId ?? ''}
                onChange={(event) => handleSelectUnit(event.target.value)}
                disabled={loadingUnit}
              >
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {resolveUnitLabel(unit)}
                  </option>
                ))}
              </ProjectsNativeSelect>
            </div>
          ) : activeUnit ? (
            <span className="text-fg-muted text-small">{activeUnitLabel}</span>
          ) : null}

          {activeUnit ? (
            <Link
              href={`/projects/${encodeURIComponent(projectId)}/releases/units/${encodeURIComponent(activeUnit.id)}`}
              className="text-small text-fg-body hover:text-fg underline underline-offset-4"
            >
              Unit overview
            </Link>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedForCompare.length === 2 ? (
            <ProjectsButton
              type="button"
              variant="outline"
              size="sm"
              onClick={openCompareDrawer}
            >
              Compare selected
            </ProjectsButton>
          ) : null}

          {canManageReleases && activeUnit ? (
            <ProjectsDialog
              open={prepareOpen}
              onOpenChange={(open) => {
                setPrepareOpen(open)
                if (open) {
                  setPrepareError(null)
                  setPrepareVersion(activeStatus?.proposedVersion ?? '')
                }
              }}
            >
              <ProjectsDialogTrigger
                render={<ProjectsButton size="sm" />}
              >
                Prepare release
              </ProjectsDialogTrigger>
              <ProjectsDialogContent>
                <form onSubmit={handlePrepare} className="space-y-4">
                  <ProjectsDialogHeader>
                    <ProjectsDialogTitle>
                      {`Prepare ${activeUnitLabel} ${proposedVersion}`}
                    </ProjectsDialogTitle>
                    <ProjectsDialogDescription>
                      {`${pendingEntries.length} changes since ${latestReleasedVersion}`}
                    </ProjectsDialogDescription>
                  </ProjectsDialogHeader>

                  {prepareError ? (
                    <ProjectsNotice tone="error" title={prepareError} />
                  ) : null}

                  <div className="space-y-2">
                    <ProjectsFieldLabel htmlFor="prepare-release-version">
                      Version
                    </ProjectsFieldLabel>
                    <ProjectsInput
                      id="prepare-release-version"
                      value={prepareVersion}
                      onChange={(event) => setPrepareVersion(event.target.value)}
                      placeholder="0.1.0"
                    />
                  </div>

                  <div className="space-y-2">
                    <ProjectsFieldLabel htmlFor="prepare-release-channel">
                      Channel
                    </ProjectsFieldLabel>
                    <ProjectsNativeSelect
                      id="prepare-release-channel"
                      value={preparePre}
                      onChange={(event) =>
                        setPreparePre(
                          event.target.value as 'none' | 'alpha' | 'beta'
                        )
                      }
                    >
                      <option value="none">stable</option>
                      <option value="alpha">alpha</option>
                      <option value="beta">beta</option>
                    </ProjectsNativeSelect>
                  </div>

                  <ProjectsDialogFooter>
                    <ProjectsDialogClose
                      render={
                        <ProjectsButton type="button" variant="secondary" />
                      }
                    >
                      Cancel
                    </ProjectsDialogClose>
                    <ProjectsButton type="submit" disabled={preparing}>
                      {preparing ? 'Preparing…' : 'Prepare release'}
                    </ProjectsButton>
                  </ProjectsDialogFooter>
                </form>
              </ProjectsDialogContent>
            </ProjectsDialog>
          ) : null}
        </div>
      </div>

      {activeUnit && pendingEntries.length > 0 ? (
        <ProjectsTableCard
          title="Not released yet"
          description={`${pendingEntries.length} changes merged since ${latestReleasedVersion}.`}
        >
          <ul className="divide-divider divide-y">
            {pendingEntries.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <span className="text-fg min-w-0">{entry.summary}</span>
                <div className="flex items-center gap-2">
                  {entry.breaking ? (
                    <StatusChip tone="negative">breaking</StatusChip>
                  ) : null}
                  <span className="text-fg-muted text-caption">
                    {entry.category}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </ProjectsTableCard>
      ) : null}

      {(() => {
        const uniqueChannels = new Set(filteredReleases.map((r) => r.channel))
        const foldChannel =
          filteredReleases.length >= 2 && uniqueChannels.size === 1
        return (
          <ProjectsTableCard
            ariaLabel="Releases"
            description={
              foldChannel && filteredReleases[0]
                ? `All ${filteredReleases[0].channel} channel`
                : undefined
            }
            action={
              filteredReleases.length > 0 ? (
                <TableDensityToggle value={density} onChange={setDensity} />
              ) : undefined
            }
          >
            {filteredReleases.length === 0 ? (
              <ProjectsEmptyState
                title="Nothing released yet"
                description={
                  <>
                    Nothing released yet. Releases appear here when a unit is
                    prepared with <code>eight76 release prepare</code> or from
                    this page.
                  </>
                }
              />
            ) : (
              <ProjectsTable
                density={density}
                columns={[
                  { key: 'version', header: 'Version' },
                  { key: 'status', header: 'Status' },
                  ...(!foldChannel
                    ? [{ key: 'channel', header: 'Channel' }]
                    : []),
                  { key: 'released', header: 'Released' },
                  { key: 'production', header: 'In production' },
                  {
                    key: 'changes',
                    header: 'Changes',
                    className: 'text-right tabular-nums',
                  },
                ]}
              >
                {filteredReleases.map((release) => {
                  const hotfixCount = deriveHotfixCommitsNotOnMain(release)
                  const readiness = readinessByReleaseId[release.id]
                  const readinessExpanded = expandedReadinessId === release.id
                  const inProd = productionReleaseIds.get(release.id)
                  const changeCount = changeCountsByReleaseId[release.id]
                  const selected = selectedForCompare.includes(release.id)
                  const rTone = readiness ? readinessTone(readiness) : 'neutral'
                  return (
                    <tr key={release.id}>
                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleCompareId(release.id)}
                            aria-label={`Select ${release.version} to compare`}
                            className="border-line-strong size-3.5 rounded"
                          />
                          <Link
                            href={`/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(release.id)}`}
                            className="text-fg font-mono text-sm font-medium hover:underline"
                          >
                            {release.version}
                          </Link>
                          {hotfixCount !== null ? (
                            <span className="text-amber-fg text-caption font-medium">
                              {`Hotfix: ${hotfixCount} commits not on main`}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusChip
                              hideNormalOnPhone
                              tone={releaseStatusTone(release.status)}
                            >
                              {RELEASE_STATUS_LABELS[release.status]}
                            </StatusChip>
                            {release.status === 'candidate' && readiness ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedReadinessId(
                                    readinessExpanded ? null : release.id
                                  )
                                }
                                aria-expanded={readinessExpanded}
                                className={`text-caption cursor-pointer font-medium hover:underline ${
                                  rTone === 'negative'
                                    ? 'text-bad-fg'
                                    : rTone === 'warning'
                                      ? 'text-amber-fg'
                                      : 'text-fg-muted'
                                }`}
                              >
                                {formatReadinessSummary(readiness)}
                              </button>
                            ) : null}
                          </div>
                          {readinessExpanded && readiness ? (
                            <ul className="border-line bg-surface-2 space-y-1 rounded-md border p-2 text-xs">
                              {readiness.items.map((item) => (
                                <li
                                  key={item.key}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <span>
                                    {READINESS_CHECK_LABELS[item.key] ??
                                      item.key}
                                  </span>
                                  <span className="text-fg-muted">
                                    {item.detail ?? item.status}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      </td>
                      {!foldChannel ? (
                        <td className="text-fg-body">{release.channel}</td>
                      ) : null}
                      <td className="text-fg-muted">
                        {formatReleaseDate(release.releasedAt)}
                      </td>
                      <td>
                        {inProd && inProd.length > 0 ? (
                          <span className="text-good-fg text-small font-medium">
                            {inProd.join(', ')}
                          </span>
                        ) : (
                          <span className="text-fg-muted">—</span>
                        )}
                      </td>
                      <td className="text-right tabular-nums">
                        {typeof changeCount === 'number' ? changeCount : '—'}
                      </td>
                    </tr>
                  )
                })}
              </ProjectsTable>
            )}
          </ProjectsTableCard>
        )
      })()}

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

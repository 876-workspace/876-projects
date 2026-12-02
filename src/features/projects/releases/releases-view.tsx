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
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Badge } from '@/design-system/primitives/badge'
import {
  DensityControl,
  useListDensity,
} from '@/components/patterns/density-control'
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
import { Callout } from '@/design-system/data/callout'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/design-system/overlays/dialog'
import { Label } from '@/design-system/forms/label'
import { Input } from '@/design-system/forms/input'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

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
  const [preparePre, setPreparePre] = useState<'none' | 'alpha' | 'beta'>(
    'none'
  )
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)

  const [expandedReadinessId, setExpandedReadinessId] = useState<string | null>(
    null
  )
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([])
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareLoading, setCompareLoading] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [compareData, setCompareData] = useState<ReleaseCompareData | null>(
    null
  )
  const [density, setDensity] = useListDensity('project-releases')

  const unitById = useMemo(
    () => new Map(units.map((unit) => [unit.id, unit])),
    [units]
  )

  function resolveUnitLabel(unit: ReleaseUnit): string {
    return (
      unitNamesBySoftwareEntityId[unit.softwareEntityId] ??
      unitDisplayName(unit)
    )
  }

  const activeUnit = activeUnitId ? (unitById.get(activeUnitId) ?? null) : null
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
        <Callout tone="warning" role="status">
          {formatFreezeBanner(freeze)}
        </Callout>
      ) : null}

      {loadError ? (
        <Callout tone="negative" role="alert">
          {loadError}
        </Callout>
      ) : null}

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
              <NativeSelect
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
              </NativeSelect>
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openCompareDrawer}
            >
              Compare selected
            </Button>
          ) : null}

          {canManageReleases && activeUnit ? (
            <Dialog
              open={prepareOpen}
              onOpenChange={(open) => {
                setPrepareOpen(open)
                if (open) {
                  setPrepareError(null)
                  setPrepareVersion(activeStatus?.proposedVersion ?? '')
                }
              }}
            >
              <DialogTrigger render={<Button size="sm" />}>
                Prepare release
              </DialogTrigger>
              <DialogContent>
                <form onSubmit={handlePrepare} className="space-y-4">
                  <DialogHeader>
                    <DialogTitle>
                      {`Prepare ${activeUnitLabel} ${proposedVersion}`}
                    </DialogTitle>
                    <DialogDescription>
                      {`${pendingEntries.length} changes since ${latestReleasedVersion}`}
                    </DialogDescription>
                  </DialogHeader>

                  {prepareError ? (
                    <Callout tone="negative" role="alert">
                      {prepareError}
                    </Callout>
                  ) : null}

                  <div className="space-y-2">
                    <Label htmlFor="prepare-release-version">Version</Label>
                    <Input
                      id="prepare-release-version"
                      value={prepareVersion}
                      onChange={(event) =>
                        setPrepareVersion(event.target.value)
                      }
                      placeholder="0.1.0"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="prepare-release-channel">Channel</Label>
                    <NativeSelect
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
                    </NativeSelect>
                  </div>

                  <DialogFooter>
                    <DialogClose
                      render={<Button type="button" variant="secondary" />}
                    >
                      Cancel
                    </DialogClose>
                    <Button type="submit" disabled={preparing}>
                      {preparing ? 'Preparing…' : 'Prepare release'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          ) : null}
        </div>
      </div>

      {activeUnit && pendingEntries.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Not released yet</CardTitle>
            <CardDescription>
              {`${pendingEntries.length} changes merged since ${latestReleasedVersion}.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <ul className="divide-divider divide-y">
              {pendingEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                >
                  <span className="text-fg min-w-0">{entry.summary}</span>
                  <div className="flex items-center gap-2">
                    {entry.breaking ? (
                      <Badge tone="negative">breaking</Badge>
                    ) : null}
                    <span className="text-fg-muted text-caption">
                      {entry.category}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {(() => {
        const uniqueChannels = new Set(filteredReleases.map((r) => r.channel))
        const foldChannel =
          filteredReleases.length >= 2 && uniqueChannels.size === 1
        return (
          <Card aria-label="Releases">
            {(foldChannel && filteredReleases[0]) ||
            filteredReleases.length > 0 ? (
              <CardHeader>
                {foldChannel && filteredReleases[0] ? (
                  <CardDescription>
                    {`All ${filteredReleases[0].channel} channel`}
                  </CardDescription>
                ) : (
                  <span />
                )}
                {filteredReleases.length > 0 ? (
                  <CardAction>
                    <DensityControl value={density} onChange={setDensity} />
                  </CardAction>
                ) : null}
              </CardHeader>
            ) : null}
            <CardContent className="px-0">
              {filteredReleases.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>Nothing released yet</EmptyTitle>
                    <EmptyDescription>
                      {
                        <>
                          Nothing released yet. Releases appear here when a unit
                          is prepared with <code>eight76 release prepare</code>{' '}
                          or from this page.
                        </>
                      }
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Table density={density}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Version</TableHead>
                      <TableHead>Status</TableHead>
                      {!foldChannel ? <TableHead>Channel</TableHead> : null}
                      <TableHead>Released</TableHead>
                      <TableHead>In production</TableHead>
                      <TableHead className="text-right tabular-nums">
                        Changes
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredReleases.map((release) => {
                      const hotfixCount = deriveHotfixCommitsNotOnMain(release)
                      const readiness = readinessByReleaseId[release.id]
                      const readinessExpanded =
                        expandedReadinessId === release.id
                      const inProd = productionReleaseIds.get(release.id)
                      const changeCount = changeCountsByReleaseId[release.id]
                      const selected = selectedForCompare.includes(release.id)
                      const rTone = readiness
                        ? readinessTone(readiness)
                        : 'neutral'
                      const statusTone = releaseStatusTone(release.status)
                      return (
                        <TableRow key={release.id}>
                          <TableCell className="whitespace-normal">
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
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  className={
                                    statusTone === 'positive'
                                      ? 'max-md:hidden'
                                      : undefined
                                  }
                                  tone={statusTone}
                                >
                                  {RELEASE_STATUS_LABELS[release.status]}
                                </Badge>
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
                                <ul className="border-line bg-filled space-y-1 rounded-md border p-2 text-xs">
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
                          </TableCell>
                          {!foldChannel ? (
                            <TableCell className="text-fg-body">
                              {release.channel}
                            </TableCell>
                          ) : null}
                          <TableCell className="text-fg-muted">
                            {formatReleaseDate(release.releasedAt)}
                          </TableCell>
                          <TableCell>
                            {inProd && inProd.length > 0 ? (
                              <span className="text-good-fg text-small font-medium">
                                {inProd.join(', ')}
                              </span>
                            ) : (
                              <span className="text-fg-muted">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {typeof changeCount === 'number'
                              ? changeCount
                              : '—'}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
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

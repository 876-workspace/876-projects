'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import type {
  ChangeEntry,
  Release,
  ReleaseUnit,
  ReleaseUnitStatus,
} from '@876/projects/contracts'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { ArchiveBoxIcon } from '@/components/ui/icons'
import {
  Card,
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
import { IconTile } from '@/design-system/primitives/icon-tile'
import { ReleaseImpactDrawer } from './release-impact-drawer.js'
import {
  RELEASE_STATUS_LABELS,
  formatReleaseDate,
  releaseStatusTone,
  unitDisplayName,
  type UnitConsumerImpactRow,
} from './release-helpers.js'
import { Button } from '@/design-system/primitives/button'

export interface UnitDependencyRow {
  id: string
  projectId: string
  projectName: string
  unitId: string | null
  unitName: string
  relationType: string
  note?: string | null
}

function consumerStatusLabel(consumer: UnitConsumerImpactRow): string {
  if (consumer.breakingAvailable) return 'Breaking update available'
  if (consumer.behind !== null && consumer.behind > 0) {
    return `${consumer.behind} behind`
  }
  return 'Current'
}

function extractChangelogText(release: Release): string {
  const notes = release.notes
  if (!notes) return ''
  for (const key of ['public', 'changelog', 'internal'] as const) {
    const raw = notes[key]
    if (typeof raw === 'string' && raw.trim()) return raw
    if (raw && typeof raw === 'object') {
      const text = (raw as Record<string, unknown>).text
      if (typeof text === 'string' && text.trim()) return text
    }
  }
  return ''
}

export function ReleaseUnitView({
  projectId,
  unit,
  unitName,
  status,
  releases,
  uses = [],
  consumers: initialConsumers,
  entriesByReleaseId = {},
  canCreateGoal = false,
}: {
  projectId: string
  unit: ReleaseUnit
  unitName?: string
  status: ReleaseUnitStatus
  releases: Release[]
  uses?: UnitDependencyRow[]
  consumers?: UnitConsumerImpactRow[]
  entriesByReleaseId?: Record<string, ChangeEntry[]>
  canCreateGoal?: boolean
}) {
  const [impactOpen, setImpactOpen] = useState(false)
  const [tab, setTab] = useState<'overview' | 'changelog'>('overview')

  const displayName = unitName ?? unitDisplayName(unit)
  const consumers: UnitConsumerImpactRow[] =
    initialConsumers ?? status.consumers

  const releasedHistory = useMemo(
    () => releases.filter((r) => r.status === 'released'),
    [releases]
  )
  const latestVersion = releasedHistory[0]?.version ?? 'nothing'
  const prodCurrent = status.current.find((c) => c.environment === 'production')
  const prodLabel = prodCurrent ? prodCurrent.version : 'nothing'

  return (
    <div className="space-y-6">
      <>
        <RecordDetail.Header
          media={
            <IconTile tone="blue" variant="solid" size="xl">
              <ArchiveBoxIcon aria-hidden="true" />
            </IconTile>
          }
          title={`${displayName} · ${latestVersion} · in production ${prodLabel}`}
          meta={[
            `Distribution: ${unit.distribution}`,
            `Policy: ${unit.releasePolicy}`,
            unit.sourcePath ? `Path: ${unit.sourcePath}` : null,
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          {
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImpactOpen(true)}
            >
              Who this affects
            </Button>
          }
        </div>
      </>

      <div>
        <div role="tablist" aria-label="Unit views" className="ds-segmented">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            aria-current={tab === 'overview' ? 'true' : undefined}
            onClick={() => setTab('overview')}
            className="ds-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'changelog'}
            aria-current={tab === 'changelog' ? 'true' : undefined}
            onClick={() => setTab('changelog')}
            className="ds-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            Changelog
          </button>
        </div>

        {tab === 'overview' ? (
          <div role="tabpanel" className="space-y-6 pt-4">
            <Card>
              <CardHeader>
                <CardTitle>Used by</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                {consumers.length === 0 ? (
                  <p className="text-fg-muted px-card py-6 text-sm">
                    No downstream units consume this package yet.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Project</TableHead>
                        <TableHead>Unit</TableHead>
                        <TableHead>Runs</TableHead>
                        <TableHead>Latest available</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {consumers.map((consumer) => {
                        const statusText = consumerStatusLabel(consumer)
                        return (
                          <TableRow key={consumer.unit.id}>
                            <TableCell className="text-fg-muted">
                              {recordDisplayName(
                                consumer.projectName,
                                'Project unavailable',
                                consumer.unit.projectId
                              )}
                            </TableCell>
                            <TableCell>
                              <Link
                                href={`/projects/${encodeURIComponent(consumer.unit.projectId)}/releases/units/${encodeURIComponent(consumer.unit.id)}`}
                                className="text-fg font-medium hover:underline"
                              >
                                {unitDisplayName(consumer.unit)}
                              </Link>
                            </TableCell>
                            <TableCell className="font-mono text-xs tabular-nums">
                              {consumer.installedVersion ?? '—'}
                            </TableCell>
                            <TableCell className="font-mono text-xs tabular-nums">
                              {latestVersion === 'nothing'
                                ? '—'
                                : latestVersion}
                            </TableCell>
                            <TableCell>
                              {consumer.breakingAvailable ? (
                                <Badge tone="negative">{statusText}</Badge>
                              ) : consumer.behind && consumer.behind > 0 ? (
                                <Badge tone="warning">{statusText}</Badge>
                              ) : (
                                <span className="text-fg-muted text-small">
                                  {statusText}
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Uses</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                {uses.length === 0 ? (
                  <p className="text-fg-muted px-card py-6 text-sm">
                    No upstream release units linked.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Project</TableHead>
                        <TableHead>Unit</TableHead>
                        <TableHead>Relation</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {uses.map((dep) => (
                        <TableRow key={dep.id}>
                          <TableCell className="text-fg-muted">
                            {dep.projectName}
                          </TableCell>
                          <TableCell>
                            {dep.unitId ? (
                              <Link
                                href={`/projects/${encodeURIComponent(dep.projectId)}/releases/units/${encodeURIComponent(dep.unitId)}`}
                                className="text-fg font-medium hover:underline"
                              >
                                {dep.unitName}
                              </Link>
                            ) : (
                              dep.unitName
                            )}
                          </TableCell>
                          <TableCell className="text-fg-muted text-small">
                            {dep.relationType}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            {(() => {
              const recent = releases.slice(0, 10)
              const uniqueChannels = new Set(recent.map((r) => r.channel))
              const foldChannel =
                recent.length >= 2 && uniqueChannels.size === 1
              return (
                <Card>
                  <CardHeader>
                    <CardTitle>Latest releases</CardTitle>
                    {foldChannel && recent[0] ? (
                      <CardDescription>
                        {`All ${recent[0].channel} channel`}
                      </CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent className="px-0">
                    {recent.length === 0 ? (
                      <p className="text-fg-muted px-card py-6 text-sm">
                        No releases yet for this unit.
                      </p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Version</TableHead>
                            <TableHead>Status</TableHead>
                            {!foldChannel ? (
                              <TableHead>Channel</TableHead>
                            ) : null}
                            <TableHead>Released</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {recent.map((release) => {
                            const statusTone = releaseStatusTone(release.status)
                            return (
                              <TableRow key={release.id}>
                                <TableCell>
                                  <Link
                                    href={`/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(release.id)}`}
                                    className="text-fg font-mono text-sm font-medium hover:underline"
                                  >
                                    {release.version}
                                  </Link>
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    tone={statusTone}
                                    className={
                                      statusTone === 'positive'
                                        ? 'max-md:hidden'
                                        : undefined
                                    }
                                  >
                                    {RELEASE_STATUS_LABELS[release.status]}
                                  </Badge>
                                </TableCell>
                                {!foldChannel ? (
                                  <TableCell className="text-fg-body">
                                    {release.channel}
                                  </TableCell>
                                ) : null}
                                <TableCell className="text-fg-muted">
                                  {formatReleaseDate(release.releasedAt)}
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
          </div>
        ) : (
          <div role="tabpanel" className="pt-4">
            <Card>
              <CardHeader>
                <CardTitle>Changelog</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                {releasedHistory.length === 0 ? (
                  <p className="text-fg-muted px-card py-6 text-sm">
                    Nothing released yet.
                  </p>
                ) : (
                  <ul className="divide-line divide-y">
                    {releasedHistory.map((release) => {
                      const noteText = extractChangelogText(release)
                      const entries = entriesByReleaseId[release.id] ?? []
                      return (
                        <li key={release.id} className="px-card space-y-2 py-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Link
                              href={`/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(release.id)}`}
                              className="text-fg font-mono text-sm font-semibold hover:underline"
                            >
                              {release.version}
                            </Link>
                            <span className="text-fg-muted text-caption">
                              {formatReleaseDate(release.releasedAt)}
                            </span>
                          </div>
                          {noteText ? (
                            <p className="text-fg-body text-sm whitespace-pre-wrap">
                              {noteText}
                            </p>
                          ) : entries.length > 0 ? (
                            <ul className="list-disc space-y-1 pl-5 text-sm">
                              {entries.map((entry) => (
                                <li key={entry.id}>
                                  {entry.breaking ? (
                                    <strong className="mr-1">Breaking:</strong>
                                  ) : null}
                                  {entry.summary}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-fg-muted text-caption">
                              No notes recorded.
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <ReleaseImpactDrawer
        open={impactOpen}
        onOpenChange={setImpactOpen}
        projectId={projectId}
        unitId={unit.id}
        unitName={displayName}
        consumers={consumers}
        canCreateGoal={canCreateGoal}
      />
    </div>
  )
}

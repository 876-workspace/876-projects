'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import type {
  ChangeEntry,
  Release,
  ReleaseUnit,
  ReleaseUnitStatus,
} from '@876/projects/contracts'
import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { ArchiveBoxIcon } from '@/components/ui/icons'
import { ProjectsTable } from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { StatusChip } from '@/design-system/data/status-dot'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ReleaseImpactDrawer } from './release-impact-drawer.js'
import {
  RELEASE_STATUS_LABELS,
  formatReleaseDate,
  releaseStatusTone,
  unitDisplayName,
  type UnitConsumerImpactRow,
} from './release-helpers.js'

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
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="blue" variant="solid" size="xl">
            <ArchiveBoxIcon aria-hidden="true" />
          </IconTile>
        }
        title={`${displayName} · ${latestVersion} · in production ${prodLabel}`}
        facts={[
          `Distribution: ${unit.distribution}`,
          `Policy: ${unit.releasePolicy}`,
          unit.sourcePath ? `Path: ${unit.sourcePath}` : null,
        ]}
        actions={
          <ProjectsButton
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setImpactOpen(true)}
          >
            Who this affects
          </ProjectsButton>
        }
      />

      <div>
        <div role="tablist" aria-label="Unit views" className="projects-segmented">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            aria-current={tab === 'overview' ? 'true' : undefined}
            onClick={() => setTab('overview')}
            className="projects-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'changelog'}
            aria-current={tab === 'changelog' ? 'true' : undefined}
            onClick={() => setTab('changelog')}
            className="projects-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            Changelog
          </button>
        </div>

        {tab === 'overview' ? (
          <div role="tabpanel" className="space-y-6 pt-4">
            <ProjectsTableCard title="Used by">
              {consumers.length === 0 ? (
                <p className="text-fg-muted px-4 py-6 text-sm">
                  No downstream units consume this package yet.
                </p>
              ) : (
                <ProjectsTable
                  columns={[
                    { key: 'project', header: 'Project' },
                    { key: 'unit', header: 'Unit' },
                    { key: 'runs', header: 'Runs' },
                    { key: 'latest', header: 'Latest available' },
                    { key: 'status', header: 'Status' },
                  ]}
                >
                  {consumers.map((consumer) => {
                    const statusText = consumerStatusLabel(consumer)
                    return (
                      <tr key={consumer.unit.id}>
                        <td className="text-fg-muted">
                          {consumer.projectName ?? consumer.unit.projectId}
                        </td>
                        <td>
                          <Link
                            href={`/projects/${encodeURIComponent(consumer.unit.projectId)}/releases/units/${encodeURIComponent(consumer.unit.id)}`}
                            className="text-fg font-medium hover:underline"
                          >
                            {unitDisplayName(consumer.unit)}
                          </Link>
                        </td>
                        <td className="font-mono text-xs tabular-nums">
                          {consumer.installedVersion ?? '—'}
                        </td>
                        <td className="font-mono text-xs tabular-nums">
                          {latestVersion === 'nothing' ? '—' : latestVersion}
                        </td>
                        <td>
                          {consumer.breakingAvailable ? (
                            <StatusChip tone="negative">
                              {statusText}
                            </StatusChip>
                          ) : consumer.behind && consumer.behind > 0 ? (
                            <StatusChip tone="warning">{statusText}</StatusChip>
                          ) : (
                            <span className="text-fg-muted text-small">
                              {statusText}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </ProjectsTable>
              )}
            </ProjectsTableCard>

            <ProjectsTableCard title="Uses">
              {uses.length === 0 ? (
                <p className="text-fg-muted px-4 py-6 text-sm">
                  No upstream release units linked.
                </p>
              ) : (
                <ProjectsTable
                  columns={[
                    { key: 'project', header: 'Project' },
                    { key: 'unit', header: 'Unit' },
                    { key: 'relation', header: 'Relation' },
                  ]}
                >
                  {uses.map((dep) => (
                    <tr key={dep.id}>
                      <td className="text-fg-muted">{dep.projectName}</td>
                      <td>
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
                      </td>
                      <td className="text-fg-muted text-small">
                        {dep.relationType}
                      </td>
                    </tr>
                  ))}
                </ProjectsTable>
              )}
            </ProjectsTableCard>

            {(() => {
              const recent = releases.slice(0, 10)
              const uniqueChannels = new Set(recent.map((r) => r.channel))
              const foldChannel = recent.length >= 2 && uniqueChannels.size === 1
              return (
                <ProjectsTableCard
                  title="Latest releases"
                  description={
                    foldChannel && recent[0]
                      ? `All ${recent[0].channel} channel`
                      : undefined
                  }
                >
                  {recent.length === 0 ? (
                    <p className="text-fg-muted px-4 py-6 text-sm">
                      No releases yet for this unit.
                    </p>
                  ) : (
                    <ProjectsTable
                      columns={[
                        { key: 'version', header: 'Version' },
                        { key: 'status', header: 'Status' },
                        ...(!foldChannel
                          ? [{ key: 'channel', header: 'Channel' }]
                          : []),
                        { key: 'released', header: 'Released' },
                      ]}
                    >
                      {recent.map((release) => (
                        <tr key={release.id}>
                          <td>
                            <Link
                              href={`/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(release.id)}`}
                              className="text-fg font-mono text-sm font-medium hover:underline"
                            >
                              {release.version}
                            </Link>
                          </td>
                          <td>
                            <StatusChip
                              hideNormalOnPhone
                              tone={releaseStatusTone(release.status)}
                            >
                              {RELEASE_STATUS_LABELS[release.status]}
                            </StatusChip>
                          </td>
                          {!foldChannel ? (
                            <td className="text-fg-body">{release.channel}</td>
                          ) : null}
                          <td className="text-fg-muted">
                            {formatReleaseDate(release.releasedAt)}
                          </td>
                        </tr>
                      ))}
                    </ProjectsTable>
                  )}
                </ProjectsTableCard>
              )
            })()}
          </div>
        ) : (
          <div role="tabpanel" className="pt-4">
            <ProjectsTableCard title="Changelog">
              {releasedHistory.length === 0 ? (
                <p className="text-fg-muted px-4 py-6 text-sm">
                  Nothing released yet.
                </p>
              ) : (
                <ul className="divide-line divide-y">
                  {releasedHistory.map((release) => {
                    const noteText = extractChangelogText(release)
                    const entries = entriesByReleaseId[release.id] ?? []
                    return (
                      <li key={release.id} className="space-y-2 px-4 py-4">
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
            </ProjectsTableCard>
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

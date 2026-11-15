'use client'

import { useState } from 'react'
import Link from 'next/link'
import { StatusChip } from '@/design-system/data/status-dot'
import {
  ProjectsSheet,
  ProjectsSheetContent,
  ProjectsSheetTitle,
} from '@/design-system/overlays/projects-sheet'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import {
  readApiJson,
  unitDisplayName,
  type UnitConsumerImpactRow,
} from './release-helpers.js'

function goalKeyForUnit(unitName: string): string {
  const slug = unitName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28)
  const suffix = Math.floor(Date.now() / 1000)
    .toString(36)
    .slice(-4)
  return `${slug ? `upgrade-${slug}` : 'upgrade-unit'}-${suffix}`
}

export function ReleaseImpactDrawer({
  open,
  onOpenChange,
  projectId,
  unitId,
  unitName,
  consumers,
  canCreateGoal = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  unitId: string
  unitName: string
  consumers: UnitConsumerImpactRow[]
  canCreateGoal?: boolean
}) {
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createdGoal, setCreatedGoal] = useState<{
    id: string
    name: string
  } | null>(null)

  async function handleCreateGoal() {
    setCreating(true)
    setError(null)
    try {
      const affected = consumers
        .map((c) => `${unitDisplayName(c.unit)} (${c.installedVersion ?? '—'})`)
        .join(', ')
      const response = await fetch('/api/goals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          projectId,
          key: goalKeyForUnit(unitName),
          name: `Upgrade consumers of ${unitName}`,
          description: affected
            ? `Coordinated upgrade for ${unitName} (${unitId}). Affected units: ${affected}.`
            : `Coordinated upgrade for ${unitName} (${unitId}).`,
        }),
      })
      const payload = await readApiJson<{
        data?: { id: string; name: string }
        error?: string
      }>(response)
      if (!response.ok || !payload?.data) {
        setError(payload?.error ?? 'Could not create coordinated Goal.')
        return
      }
      setCreatedGoal(payload.data)
    } catch {
      setError('Could not reach the server to create the coordinated Goal.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <ProjectsSheet open={open} onOpenChange={onOpenChange}>
      <ProjectsSheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <div className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
            <ProjectsSheetTitle>Who this affects</ProjectsSheetTitle>
            {canCreateGoal ? (
              <ProjectsButton
                type="button"
                size="sm"
                onClick={handleCreateGoal}
                disabled={creating}
              >
                {creating ? 'Creating…' : 'Create coordinated Goal'}
              </ProjectsButton>
            ) : null}
          </div>

          {error ? <ProjectsNotice tone="error" title={error} /> : null}
          {createdGoal ? (
            <ProjectsNotice
              tone="info"
              title={`Created Goal: ${createdGoal.name}`}
              description={
                <Link
                  href={`/goals/${encodeURIComponent(createdGoal.id)}`}
                  className="underline underline-offset-4"
                >
                  Open Goal
                </Link>
              }
            />
          ) : null}

          {consumers.length === 0 ? (
            <p className="text-fg-muted text-small">
              No downstream release units depend on {unitName}.
            </p>
          ) : (
            <ul className="divide-line border-line divide-y border-y">
              {consumers.map((consumer) => {
                const name = unitDisplayName(consumer.unit)
                const behindLabel = consumer.breakingAvailable
                  ? 'Breaking update available'
                  : consumer.behind !== null && consumer.behind > 0
                    ? `${consumer.behind} behind`
                    : 'Current'
                return (
                  <li
                    key={consumer.unit.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/projects/${encodeURIComponent(consumer.unit.projectId)}/releases/units/${encodeURIComponent(consumer.unit.id)}`}
                        className="text-fg font-medium hover:underline"
                      >
                        {name}
                      </Link>
                      <p className="text-fg-muted text-caption tabular-nums">
                        {consumer.projectName ? `${consumer.projectName} · ` : ''}
                        Runs {consumer.installedVersion ?? '—'}
                      </p>
                    </div>
                    <StatusChip
                      tone={
                        consumer.breakingAvailable
                          ? 'negative'
                          : consumer.behind && consumer.behind > 0
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {behindLabel}
                    </StatusChip>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </ProjectsSheetContent>
    </ProjectsSheet>
  )
}

import Link from 'next/link'
import { Suspense } from 'react'

import { StatusChip } from '@/design-system/data/status-dot'
import { projects } from '@/lib/clients/projects'

import { HEALTH_LABEL, initiativeHealthTone } from './initiative-display'

/**
 * The Initiatives a Project belongs to, from the overview payload. A Project
 * with none renders nothing at all.
 */
export function ProjectInitiativeChips(props: {
  orgId: string
  projectId: string
}) {
  return (
    <Suspense fallback={null}>
      <ProjectInitiativeChipsData {...props} />
    </Suspense>
  )
}

async function ProjectInitiativeChipsData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const overview = await projects.projects.overview(orgId, projectId)
  const initiatives = overview.data?.initiatives ?? []
  if (initiatives.length === 0) return null
  const total = overview.data?.totals.initiatives ?? initiatives.length
  return (
    <ProjectInitiativeChipList
      initiatives={initiatives}
      more={Math.max(0, total - initiatives.length)}
    />
  )
}

export function ProjectInitiativeChipList({
  initiatives,
  more = 0,
}: {
  initiatives: ReadonlyArray<{
    id: string
    name: string
    health: keyof typeof HEALTH_LABEL
  }>
  more?: number
}) {
  if (initiatives.length === 0) return null
  return (
    <nav aria-label="Initiatives" className="flex flex-wrap items-center gap-2">
      <span className="text-fg-muted text-caption">Initiatives</span>
      {initiatives.map((initiative) => (
        <Link
          key={initiative.id}
          href={`/initiatives/${initiative.id}`}
          className="border-line focus-visible:outline-info inline-flex min-h-11 items-center gap-2 rounded-full border px-3 focus-visible:outline-2"
        >
          <span className="text-small">{initiative.name}</span>
          <StatusChip tone={initiativeHealthTone(initiative.health)}>
            {HEALTH_LABEL[initiative.health]}
          </StatusChip>
        </Link>
      ))}
      {more > 0 ? (
        <span className="text-fg-muted text-caption">+{more} more</span>
      ) : null}
    </nav>
  )
}

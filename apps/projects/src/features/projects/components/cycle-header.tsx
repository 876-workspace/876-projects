'use client'

import type { Cycle } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { formatDate } from '@876/projects-ui/format-date'
import { cyclesClient } from '@/lib/client/cycles'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { StatusDot } from '@/design-system/data/status-dot'

export function CycleHeader({
  cycle,
  projectName,
  canEdit,
  onError,
}: {
  cycle: Cycle
  projectName: string | null
  canEdit: boolean
  onError: (error: { code: string; message: string }) => void
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function removeCycle() {
    if (pending) return
    setPending(true)
    const result = await cyclesClient.delete(cycle.id)
    setPending(false)
    if (result.error) {
      onError(result.error)
      return
    }
    router.push('/cycles')
  }

  return (
    <ProjectsCard>
      <div className="flex flex-col gap-3">
        <p className="projects-eyebrow">
          <Link href="/cycles" className="hover:text-fg">
            Cycles
          </Link>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="projects-page-title">{cycle.name}</h1>
          <StatusDot
            tone={
              cycle.status === 'completed'
                ? 'positive'
                : cycle.status === 'active'
                  ? 'info'
                  : 'neutral'
            }
          >
            {cycle.status}
          </StatusDot>
          {canEdit ? (
            <div className="ml-auto flex gap-2">
              <ProjectsButton
                variant="secondary"
                onClick={() =>
                  router.push(`/cycles/${encodeURIComponent(cycle.id)}/edit`)
                }
              >
                Edit
              </ProjectsButton>
              <ProjectsButton
                variant="secondary"
                onClick={removeCycle}
                disabled={pending}
              >
                Delete
              </ProjectsButton>
            </div>
          ) : null}
        </div>
        <dl className="grid gap-4 text-[12.5px] sm:grid-cols-2">
          <div>
            <dt className="text-fg-muted text-[11.5px]">Goal</dt>
            <dd className="text-fg">{cycle.goal ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-fg-muted text-[11.5px]">Project</dt>
            <dd>{projectName ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-fg-muted text-[11.5px]">Dates</dt>
            <dd>
              {formatDate(cycle.startsAt)} → {formatDate(cycle.endsAt)}
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted text-[11.5px]">Progress</dt>
            <dd>
              {cycle.progress.completed}/{cycle.progress.total} ·{' '}
              {cycle.progress.completedEstimatePoints}/
              {cycle.progress.estimatePoints} points
            </dd>
          </div>
          <div>
            <dt className="text-fg-muted text-[11.5px]">Throughput</dt>
            <dd>{cycle.throughput.completedInWindow} completed in window</dd>
          </div>
        </dl>
        {cycle.description ? (
          <div className="text-fg-muted text-[12.5px]">{cycle.description}</div>
        ) : null}
      </div>
    </ProjectsCard>
  )
}

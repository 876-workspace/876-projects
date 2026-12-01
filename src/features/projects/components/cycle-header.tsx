'use client'

import type { Cycle } from '@876/projects/contracts'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { RefreshCw } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'
import { cyclesClient } from '@/lib/client/cycles'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { StatusChip } from '@/design-system/data/status-dot'
import { Button } from '@/design-system/primitives/button'
import { Card, CardContent } from '@/design-system/data/card'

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
    <div className="flex flex-col gap-3">
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="violet" variant="solid" size="xl">
            <RefreshCw aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <Link href="/cycles" className="hover:text-fg">
            Cycles
          </Link>
        }
        title={cycle.name}
        status={
          <StatusChip
            tone={
              cycle.status === 'completed'
                ? 'positive'
                : cycle.status === 'active'
                  ? 'info'
                  : 'neutral'
            }
          >
            <span className="capitalize">{cycle.status}</span>
          </StatusChip>
        }
        description={cycle.focus ?? undefined}
        facts={[
          projectName,
          `${formatDate(cycle.startsAt)} → ${formatDate(cycle.endsAt)}`,
          `${cycle.progress.completed}/${cycle.progress.total}`,
        ]}
        actions={
          canEdit ? (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  router.push(`/cycles/${encodeURIComponent(cycle.id)}/edit`)
                }
              >
                Edit
              </Button>
              <Button
                variant="secondary"
                onClick={removeCycle}
                disabled={pending}
              >
                Delete
              </Button>
            </>
          ) : undefined
        }
      />
      <Card>
        <CardContent>
          <dl className="text-small grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-fg-muted text-caption">Focus</dt>
              <dd className="text-fg">{cycle.focus ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Project</dt>
              <dd>{projectName ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Dates</dt>
              <dd>
                {formatDate(cycle.startsAt)} → {formatDate(cycle.endsAt)}
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Progress</dt>
              <dd>
                {cycle.progress.completed}/{cycle.progress.total} ·{' '}
                {cycle.progress.completedEstimatePoints}/
                {cycle.progress.estimatePoints} points
              </dd>
            </div>
            <div>
              <dt className="text-fg-muted text-caption">Throughput</dt>
              <dd>{cycle.throughput.completedInWindow} completed in window</dd>
            </div>
          </dl>
          {cycle.description ? (
            <div className="text-fg-muted text-small mt-4">
              {cycle.description}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}

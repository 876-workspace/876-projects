'use client'

import type { Cycle } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { createElement, useState } from 'react'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Pencil, RefreshCw, Trash } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'
import { cyclesClient } from '@/lib/client/cycles'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { Card, CardContent } from '@/design-system/data/card'

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })
const DELETE_ICON = createElement(Trash, { 'aria-hidden': true })

/**
 * The cycle record's header actions (D05), for viewers who may edit: Edit as
 * the primary and Delete, which opens `cycle.delete`, in its own group.
 */
export function cycleRecordActions(cycle: {
  id: string
  canEdit: boolean
}): PageAction[] {
  if (!cycle.canEdit) return []
  return [
    {
      id: 'cycle.edit',
      kind: 'link',
      href: `/cycles/${encodeURIComponent(cycle.id)}/edit`,
      label: 'Edit',
      icon: EDIT_ICON,
      placement: 'primary',
    },
    {
      id: 'cycle.delete',
      kind: 'overlay',
      overlay: 'cycle.delete',
      label: 'Delete',
      icon: DELETE_ICON,
      tone: 'destructive',
      placement: 'overflow',
      group: 'danger',
    },
  ]
}

export function CycleHeader({
  cycle,
  projectName,
  canEdit,
}: {
  cycle: Cycle
  projectName: string | null
  canEdit: boolean
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function removeCycle() {
    if (pending) return
    setPending(true)
    setDeleteError(null)
    try {
      const result = await cyclesClient.delete(cycle.id)
      if (result.error) {
        setDeleteError(result.error.message)
        return
      }
      setDeleteOpen(false)
      router.replace('/cycles')
      router.refresh()
    } catch {
      setDeleteError('Could not reach 876 Projects. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <RecordDetail.Header
        media={
          <IconTile tone="violet" variant="solid" size="xl">
            <RefreshCw aria-hidden="true" />
          </IconTile>
        }
        title={cycle.name}
        status={{
          label: cycle.status.charAt(0).toUpperCase() + cycle.status.slice(1),
          tone:
            cycle.status === 'completed'
              ? 'positive'
              : cycle.status === 'active'
                ? 'info'
                : 'neutral',
        }}
        meta={[
          projectName,
          `${formatDate(cycle.startsAt)} → ${formatDate(cycle.endsAt)}`,
          `${cycle.progress.completed}/${cycle.progress.total}`,
        ]}
        actions={cycleRecordActions({ id: cycle.id, canEdit })}
      />
      {canEdit ? (
        <Overlay
          id="cycle.delete"
          intent="confirm"
          open={deleteOpen}
          onOpenChange={(open) => {
            if (pending) return
            setDeleteError(null)
            setDeleteOpen(open)
          }}
          title={`Delete ${cycle.name}?`}
          description="Move or unassign all Issues before deleting this cycle. Deleting a cycle does not delete any Issues."
          submit={{
            label: 'Delete cycle',
            destructive: true,
            pending,
            onSelect: () => void removeCycle(),
          }}
        >
          {deleteError ? (
            <p role="alert" className="text-bad-fg">
              {deleteError}
            </p>
          ) : null}
        </Overlay>
      ) : null}
    </div>
  )
}

/** The cycle's dates and counts, under its header. */
export function CycleFacts({
  cycle,
  projectName,
}: {
  cycle: Cycle
  projectName: string | null
}) {
  return (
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
  )
}

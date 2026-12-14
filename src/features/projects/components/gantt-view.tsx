'use client'

import type { Gantt, GanttZoom } from '@876/projects/contracts'
import {
  ProjectGantt,
  type GanttReschedule,
} from '@/features/projects/project-gantt'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { issuesClient } from '@/lib/client'
import { Callout } from '@/design-system/data/callout'

type Props = {
  gantt: Gantt
  issuesBaseHref: string
  canEdit: boolean
}

/**
 * Owns the presentation zoom and persists a drag or key press as a planned-date
 * update on that single work item. Scheduling stays advisory: nothing else is
 * rescheduled, and the server read model is refetched to confirm the write.
 */
export function GanttView({ gantt, issuesBaseHref, canEdit }: Props) {
  const router = useRouter()
  const [zoom, setZoom] = useState<GanttZoom>('day')
  const [summaryOnly, setSummaryOnly] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function reschedule(change: GanttReschedule) {
    setError(null)
    const result = await issuesClient.update(change.issueId, {
      plannedStartDate: change.plannedStart,
      plannedFinishDate: change.plannedFinish,
    })

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/schedule-write-failed',
          message: 'The new planned dates could not be saved.',
        }
      )
      return
    }

    router.refresh()
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The new dates could not be saved"
        >
          {error.message}
        </Callout>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          aria-pressed={summaryOnly}
          className="border-border text-foreground hover:bg-muted rounded-md border px-3 py-1 text-sm focus-visible:ring-2 focus-visible:outline-none"
          onClick={() => setSummaryOnly((current) => !current)}
        >
          Summary only
        </button>
      </div>
      {summaryOnly &&
      !gantt.rows.some(
        (row) => row.kind === 'goal' || row.kind === 'task-list'
      ) ? (
        <p className="text-muted-foreground p-3 text-sm">
          No Goals or task lists to summarize.
        </p>
      ) : (
        <ProjectGantt
          key={summaryOnly ? 'summary' : 'all'}
          gantt={
            summaryOnly
              ? {
                  ...gantt,
                  rows: gantt.rows.filter(
                    (row) => row.kind === 'goal' || row.kind === 'task-list'
                  ),
                  edges: [],
                }
              : gantt
          }
          issuesBaseHref={issuesBaseHref}
          zoom={zoom}
          onZoomChange={setZoom}
          onReschedule={reschedule}
          canEdit={canEdit && !summaryOnly}
        />
      )}
    </div>
  )
}

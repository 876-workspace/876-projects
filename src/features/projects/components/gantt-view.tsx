'use client'

import type { Gantt, GanttZoom } from '@876/projects/contracts'
import {
  ProjectGantt,
  type GanttReschedule,
} from '@/features/projects/project-gantt'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { showScheduleWarning } from './schedule-warning.js'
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

    showScheduleWarning(result.data)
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
      <ProjectGantt
        gantt={gantt}
        issuesBaseHref={issuesBaseHref}
        zoom={zoom}
        onZoomChange={setZoom}
        onReschedule={reschedule}
        canEdit={canEdit}
      />
    </div>
  )
}

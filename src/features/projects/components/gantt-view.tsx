'use client'

import type { Gantt, GanttZoom } from '@876/projects/contracts'
import {
  ProjectGantt,
  type GanttReschedule,
  type GanttDependencyDraft,
} from '@/features/projects/project-gantt'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'

import { showScheduleWarning } from './schedule-warning.js'
import { issuesClient } from '@/lib/client'
import { issueLinksClient } from '@/lib/client/issue-links'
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
  const [error, setError] = useState<{ title: string; message: string } | null>(
    null
  )
  const [savingLink, setSavingLink] = useState(false)
  const [refreshingLink, refreshAfterLink] = useTransition()
  const linkLock = useRef(false)

  async function reschedule(change: GanttReschedule) {
    setError(null)
    const result = await issuesClient.update(change.issueId, {
      plannedStartDate: change.plannedStart,
      plannedFinishDate: change.plannedFinish,
    })

    if (result.error || !result.data) {
      setError({
        title: 'The new dates could not be saved',
        message:
          result.error?.message ?? 'The new planned dates could not be saved.',
      })
      return
    }

    showScheduleWarning(result.data)
    router.refresh()
  }

  async function linkDependency(change: GanttDependencyDraft) {
    if (!canEdit || linkLock.current || refreshingLink) return
    linkLock.current = true
    setSavingLink(true)
    setError(null)
    try {
      const result = await issueLinksClient.dependencies.create(
        change.predecessorIssueId,
        {
          ...change,
          type: 'finish-to-start',
          lagMinutes: 0,
        }
      )
      if (result.error || !result.data) {
        setError({
          title: 'The dependency could not be created',
          message:
            result.error?.message ?? 'Try again from the latest timeline.',
        })
        return
      }
      // Keep schedule edits advisory. Refresh the server's authoritative edges
      // and critical path only after a verified write.
      refreshAfterLink(() => router.refresh())
    } catch {
      setError({
        title: 'The dependency could not be created',
        message: 'Check your connection and try again.',
      })
    } finally {
      linkLock.current = false
      setSavingLink(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <Callout tone="negative" role="alert" label={error.title}>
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
          onLinkDependency={linkDependency}
          linking={savingLink || refreshingLink}
          canEdit={canEdit && !summaryOnly}
        />
      )}
    </div>
  )
}

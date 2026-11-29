'use client'

import type { TimeEntry } from '@876/projects/shared/time/index'
import { TimeEntryTable } from '@/features/time/ui/time-entry-table'
import { WorkerTimesheet } from '@/features/time/ui/worker-timesheet'

export type ProjectsTimeRow = TimeEntry & {
  contextLabel: string
  workerLabel: string
  locked?: boolean
}

export type MyTimeWorkspaceProps = {
  weekLabel: string
  prevWeekHref: string
  nextWeekHref: string
  totalMinutes: number
  days: readonly {
    date: string
    minutes: number
    entries: readonly { id: string; label: string; minutes: number; href: string }[]
  }[]
  rejectionReason: string | null
  logTimeHref: string
  weeklyEntryHref: string
  canSubmit: boolean
  onSubmit: () => void
  entries: readonly ProjectsTimeRow[]
  entriesDetailBaseHref: string
  onEditEntry: (id: string) => void
  onDeleteEntry: (id: string) => void
  onCloneEntry?: (id: string) => void
}

export function MyTimeWorkspace({
  weekLabel,
  prevWeekHref,
  nextWeekHref,
  totalMinutes,
  days,
  rejectionReason,
  logTimeHref,
  weeklyEntryHref,
  canSubmit,
  onSubmit,
  entries,
  entriesDetailBaseHref,
  onEditEntry,
  onDeleteEntry,
  onCloneEntry,
}: MyTimeWorkspaceProps) {
  return (
    <div className="space-y-6">
      <WorkerTimesheet
        weekLabel={weekLabel}
        prevWeekHref={prevWeekHref}
        nextWeekHref={nextWeekHref}
        totalMinutes={totalMinutes}
        days={days}
        rejectionReason={rejectionReason}
        logTimeHref={logTimeHref}
        weeklyEntryHref={weeklyEntryHref}
        canSubmit={canSubmit}
        onSubmit={onSubmit}
      />
      <section aria-label="Time entries" className="space-y-3">
        <TimeEntryTable
          entries={entries}
          detailBaseHref={entriesDetailBaseHref}
          actions={{ edit: true, clone: true, remove: true }}
          onEdit={onEditEntry}
          onClone={onCloneEntry}
          onDelete={onDeleteEntry}
        />
      </section>
    </div>
  )
}

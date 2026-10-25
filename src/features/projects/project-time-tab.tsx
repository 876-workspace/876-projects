'use client'

import { useState } from 'react'

import type { TimeEntry } from '@876/projects/shared/time/index'
import { TimeCalendar, type TimeCalendarDay } from '@/features/time/ui/time-calendar'
import { TimeEntryTable } from '@/features/time/ui/time-entry-table'

export type ProjectsTimeRow = TimeEntry & {
  contextLabel: string
  workerLabel: string
  locked?: boolean
}

export type ProjectTimeTabProps = {
  projectName: string
  entries: readonly ProjectsTimeRow[]
  entriesDetailBaseHref: string
  days: readonly TimeCalendarDay[]
  monthLabel: string
  monthStart: string
  prevMonthHref: string
  nextMonthHref: string
  logTimeBaseHref: string
  onEditEntry: (id: string) => void
  onDeleteEntry: (id: string) => void
  onCloneEntry?: (id: string) => void
}

export function ProjectTimeTab({
  projectName,
  entries,
  entriesDetailBaseHref,
  days,
  monthLabel,
  monthStart,
  prevMonthHref,
  nextMonthHref,
  logTimeBaseHref,
  onEditEntry,
  onDeleteEntry,
  onCloneEntry,
}: ProjectTimeTabProps) {
  const [view, setView] = useState<'list' | 'calendar'>('list')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{projectName}</h2>
        <div role="tablist" aria-label="Time view" className="flex gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'list'}
            onClick={() => setView('list')}
            className="rounded px-3 py-1 text-sm font-medium"
          >
            List
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'calendar'}
            onClick={() => setView('calendar')}
            className="rounded px-3 py-1 text-sm font-medium"
          >
            Calendar
          </button>
        </div>
      </div>
      {view === 'list' ? (
        <TimeEntryTable
          entries={entries}
          detailBaseHref={entriesDetailBaseHref}
          actions={{ edit: true, clone: true, remove: true }}
          onEdit={onEditEntry}
          onClone={onCloneEntry}
          onDelete={onDeleteEntry}
        />
      ) : (
        <TimeCalendar
          monthLabel={monthLabel}
          monthStart={monthStart}
          days={days}
          prevMonthHref={prevMonthHref}
          nextMonthHref={nextMonthHref}
          logTimeBaseHref={logTimeBaseHref}
        />
      )}
    </div>
  )
}

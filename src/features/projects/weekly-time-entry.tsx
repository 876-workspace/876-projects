'use client'

import type { TimeEntry } from '@876/projects/shared/time/index'
import { WeeklyTimeGrid, type WeeklyGridRow } from '@/features/time/ui/weekly-time-grid'

export type ProjectsTimeRow = TimeEntry & {
  contextLabel: string
  workerLabel: string
  locked?: boolean
}

export type WeeklyTimeEntryProps = {
  weekLabel: string
  weekStartsOn?: number
  rows: readonly WeeklyGridRow[]
  contextOptions: readonly { value: string; label: string; group?: string }[]
  onChange: (rows: WeeklyGridRow[]) => void
  onSaveWeek: (rows: WeeklyGridRow[]) => void
}

export function WeeklyTimeEntry({
  weekLabel,
  weekStartsOn = 1,
  rows,
  contextOptions,
  onChange,
  onSaveWeek,
}: WeeklyTimeEntryProps) {
  return (
    <div className="space-y-3">
      <WeeklyTimeGrid
        weekLabel={weekLabel}
        weekStartsOn={weekStartsOn}
        rows={rows}
        contextOptions={contextOptions}
        onChange={onChange}
      />
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => onSaveWeek([...rows])}
          className="rounded bg-info px-3 py-1.5 text-sm font-medium text-white"
        >
          Save week
        </button>
      </div>
    </div>
  )
}

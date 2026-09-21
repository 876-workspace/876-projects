import type { TimeEntry, Timesheet } from '@876/time'
import type { DataTableSkeletonColumn } from '@876/ui/data-table-skeleton'

import { unixSecondsToDateOnly } from '@/lib/clients/time'
import type { TimePeriod } from '@/types/time'

import { timeEntryProjectId } from './time-entry-rows'

export type TimesheetSummaryEntry = {
  id: string
  startedAt: number | null
  durationMinutes: number
  projectId: string
  projectName: string
}

export function toTimesheetSummaryEntries(
  entries: readonly TimeEntry[],
  projectNames: ReadonlyMap<string, string>
): TimesheetSummaryEntry[] {
  return entries.map((entry) => {
    const projectId = timeEntryProjectId(entry)
    return {
      id: entry.id,
      startedAt: entry.startedAt,
      durationMinutes: entry.durationMinutes ?? 0,
      projectId,
      projectName: projectNames.get(projectId) ?? projectId,
    }
  })
}

function groupEntriesByTimesheet(
  entries: readonly TimeEntry[]
): ReadonlyMap<string, TimeEntry[]> {
  const groups = new Map<string, TimeEntry[]>()
  for (const entry of entries) {
    if (!entry.timesheetId) continue
    const group = groups.get(entry.timesheetId) ?? []
    group.push(entry)
    groups.set(entry.timesheetId, group)
  }
  return groups
}

export function toEntriesByTimesheet(
  entries: readonly TimeEntry[],
  projectNames: ReadonlyMap<string, string>
): Record<string, TimesheetSummaryEntry[]> {
  const byTimesheet: Record<string, TimesheetSummaryEntry[]> = {}
  for (const [timesheetId, group] of groupEntriesByTimesheet(entries))
    byTimesheet[timesheetId] = toTimesheetSummaryEntries(group, projectNames)
  return byTimesheet
}

export function entriesInPeriod(
  entries: readonly TimeEntry[],
  period: TimePeriod
): TimeEntry[] {
  return entries.filter((entry) => {
    if (entry.startedAt !== null)
      return entry.startedAt >= period.from && entry.startedAt <= period.to
    return entry.workDate >= unixSecondsToDateOnly(period.from) && entry.workDate <= unixSecondsToDateOnly(period.to)
  })
}

export function timesheetForPeriod(
  timesheets: readonly Timesheet[],
  period: TimePeriod
): Timesheet | null {
  const from = unixSecondsToDateOnly(period.from)
  const to = unixSecondsToDateOnly(period.to)
  return timesheets.find((sheet) => sheet.periodStart === from && sheet.periodEnd === to) ?? null
}

export function newestTimesheetFirst(timesheets: readonly Timesheet[]): Timesheet[] {
  return [...timesheets].sort((left, right) =>
    right.periodStart.localeCompare(left.periodStart)
  )
}

export const TIMESHEET_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Project' },
  { label: 'Total', width: '100px' },
]

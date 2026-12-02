import type { CalendarEntry, CalendarEntryKind } from '@876/projects/contracts'

import type { ToneName } from '@/design-system/primitives/tone'
import { startOfDayUtc } from './calendar-range.js'
import { DAY_SECONDS } from '@/types/calendar'

export const CALENDAR_KIND_LABELS: Record<CalendarEntryKind, string> = {
  project: 'Project',
  goal: 'Goal',
  'work-item': 'Work item',
  event: 'Event',
  meeting: 'Meeting',
}

export const CALENDAR_KIND_TONES: Record<CalendarEntryKind, ToneName> = {
  project: 'violet',
  goal: 'teal',
  'work-item': 'amber',
  event: 'blue',
  meeting: 'green',
}

export const CALENDAR_KIND_STYLES: Record<
  CalendarEntryKind,
  { chip: string; dot: string }
> = {
  project: {
    chip: 'border-violet-line border-l-2 border-l-violet bg-violet-soft text-violet-fg',
    dot: 'bg-violet',
  },
  goal: {
    chip: 'border-teal-line border-l-2 border-l-teal bg-teal-soft text-teal-fg',
    dot: 'bg-teal',
  },
  'work-item': {
    chip: 'border-amber-line border-l-2 border-l-amber bg-amber-soft text-amber-fg',
    dot: 'bg-amber',
  },
  event: {
    chip: 'border-blue-line border-l-2 border-l-blue bg-blue-soft text-blue-fg',
    dot: 'bg-blue',
  },
  meeting: {
    chip: 'border-green-line border-l-2 border-l-green bg-green-soft text-green-fg',
    dot: 'bg-green',
  },
}

export const CALENDAR_LEGEND: readonly CalendarEntryKind[] = [
  'project',
  'goal',
  'work-item',
  'event',
  'meeting',
]

/** A work item is the only kind whose record key is not its own id. */
export function calendarEntryHref(entry: CalendarEntry): string {
  switch (entry.kind) {
    case 'project':
      return `/projects/${encodeURIComponent(entry.id)}`
    case 'goal':
      return `/goals/${encodeURIComponent(entry.id)}`
    case 'work-item':
      return `/issues/${encodeURIComponent(entry.issueIdentifier ?? entry.id)}`
    case 'event':
    case 'meeting':
      return `/calendar/events/${encodeURIComponent(entry.id)}`
  }
}

/**
 * Every day the entry covers. A multi-day entry (a project, goal or event with
 * an end) repeats in each day it spans so the grid never drops the tail. The
 * cap keeps a data error — an end decades away — from filling the grid.
 */
export function calendarEntryDays(
  entry: CalendarEntry,
  limitDays = 62
): number[] {
  const start = startOfDayUtc(entry.occurrenceStart)
  const end =
    entry.occurrenceEnd === null
      ? start
      : startOfDayUtc(Math.max(entry.occurrenceEnd, entry.occurrenceStart))

  const days: number[] = []
  for (
    let day = start;
    day <= end && days.length < limitDays;
    day += DAY_SECONDS
  )
    days.push(day)
  return days
}

/** All-day entries first, then by start, so a day column reads top-down. */
export function sortCalendarEntries<T extends CalendarEntry>(
  entries: readonly T[]
): T[] {
  return [...entries].sort((left, right) => {
    if (left.allDay !== right.allDay) return left.allDay ? -1 : 1
    if (left.occurrenceStart !== right.occurrenceStart)
      return left.occurrenceStart - right.occurrenceStart
    return (
      left.title.localeCompare(right.title) || left.id.localeCompare(right.id)
    )
  })
}

export function calendarEntriesByDay(
  entries: readonly CalendarEntry[],
  days: readonly number[]
): Map<number, CalendarEntry[]> {
  const byDay = new Map<number, CalendarEntry[]>(days.map((day) => [day, []]))

  for (const entry of sortCalendarEntries(entries)) {
    for (const day of calendarEntryDays(entry)) {
      const bucket = byDay.get(day)
      if (bucket) bucket.push(entry)
    }
  }

  return byDay
}

import type { CalendarPreferences } from '@876/projects/preferences'
import { calendarClockText, calendarOccurrenceKey } from './calendar-presentation.js'
import type { CalendarEntry } from '@876/projects/contracts'

import { DAY_SECONDS } from '@/types/calendar'
import {
  startOfDayUtc,
} from './calendar-range.js'
import { sortCalendarEntries } from './calendar-entries.js'

const MINUTES_PER_DAY = 1_440
const DEFAULT_TIMED_BLOCK_MINUTES = 45
const MIN_BLOCK_MINUTES = 25

export type AllDaySegment = {
  key: string
  entry: CalendarEntry
  /** 0-based column index within `days`. */
  startCol: number
  /** Number of day columns spanned (>= 1). */
  spanCols: number
  continuesBefore: boolean
  continuesAfter: boolean
  /** 0-based vertical row index inside the all-day band. */
  row: number
}

export type PositionedTimedEntry = {
  key: string
  entry: CalendarEntry
  day: number
  startMinutes: number
  endMinutes: number
  topPercent: number
  heightPercent: number
  columnIndex: number
  columnCount: number
  timeRangeLabel: string
  hasRealEnd: boolean
}

export type NowIndicator = {
  dayIndex: number
  day: number
  topPercent: number
  label: string
}

export type CalendarTimeGridLayout = {
  days: number[]
  allDaySegments: AllDaySegment[]
  allDayRowCount: number
  timedByDay: Map<number, PositionedTimedEntry[]>
  defaultScrollHour: number
  nowIndicator: NowIndicator | null
}

/** True when an entry belongs in the top all-day / multi-day band. */
export function isAllDayBandEntry(entry: CalendarEntry): boolean {
  if (entry.allDay) return true
  if (entry.occurrenceEnd === null || entry.occurrenceEnd <= entry.occurrenceStart)
    return false
  return (
    startOfDayUtc(entry.occurrenceEnd) > startOfDayUtc(entry.occurrenceStart)
  )
}

export function formatEntryTimeRange(entry: CalendarEntry, settings?: CalendarPreferences): string {
  if (entry.allDay) return 'All day'
  const start = calendarClockText(entry.occurrenceStart, settings)
  if (
    entry.occurrenceEnd === null ||
    entry.occurrenceEnd <= entry.occurrenceStart
  ) {
    return start
  }
  return `${start} – ${calendarClockText(entry.occurrenceEnd, settings)}`
}

function layoutDayTimedEntries(
  day: number,
  entries: readonly CalendarEntry[],
  settings?: CalendarPreferences,
): PositionedTimedEntry[] {
  type Draft = {
    key: string
    entry: CalendarEntry
    startMinutes: number
    visualEndMinutes: number
    hasRealEnd: boolean
    timeRangeLabel: string
  }

  const drafts: Draft[] = entries
    .map((entry) => {
      const startSeconds = Math.max(0, entry.occurrenceStart - day)
      const startMinutes = Math.min(
        MINUTES_PER_DAY - MIN_BLOCK_MINUTES,
        Math.floor(startSeconds / 60)
      )
      const hasRealEnd =
        entry.occurrenceEnd !== null &&
        entry.occurrenceEnd > entry.occurrenceStart
      const rawEndMinutes = hasRealEnd
        ? Math.ceil((entry.occurrenceEnd! - day) / 60)
        : startMinutes + DEFAULT_TIMED_BLOCK_MINUTES
      const visualEndMinutes = Math.min(
        MINUTES_PER_DAY,
        Math.max(startMinutes + MIN_BLOCK_MINUTES, rawEndMinutes)
      )
      return {
        key: calendarOccurrenceKey(entry),
        entry,
        startMinutes,
        visualEndMinutes,
        hasRealEnd,
        timeRangeLabel: formatEntryTimeRange(entry, settings),
      }
    })
    .sort(
      (a, b) =>
        a.startMinutes - b.startMinutes ||
        b.visualEndMinutes - a.visualEndMinutes ||
        a.entry.title.localeCompare(b.entry.title)
    )

  // Group into connected overlap clusters so concurrent blocks split width cleanly.
  const positioned: PositionedTimedEntry[] = []
  let cluster: Draft[] = []
  let clusterEnd = -1

  const flushCluster = () => {
    if (cluster.length === 0) return
    const colEnds: number[] = []
    const assignments: { draft: Draft; columnIndex: number }[] = []

    for (const draft of cluster) {
      let col = colEnds.findIndex((end) => end <= draft.startMinutes)
      if (col === -1) {
        col = colEnds.length
        colEnds.push(draft.visualEndMinutes)
      } else {
        colEnds[col] = draft.visualEndMinutes
      }
      assignments.push({ draft, columnIndex: col })
    }

    const columnCount = Math.max(1, colEnds.length)
    for (const { draft, columnIndex } of assignments) {
      const durationMinutes = Math.max(
        MIN_BLOCK_MINUTES,
        draft.visualEndMinutes - draft.startMinutes
      )
      positioned.push({
        key: draft.key,
        entry: draft.entry,
        day,
        startMinutes: draft.startMinutes,
        endMinutes: draft.visualEndMinutes,
        topPercent: (draft.startMinutes / MINUTES_PER_DAY) * 100,
        heightPercent: (durationMinutes / MINUTES_PER_DAY) * 100,
        columnIndex,
        columnCount,
        timeRangeLabel: draft.timeRangeLabel,
        hasRealEnd: draft.hasRealEnd,
      })
    }
    cluster = []
    clusterEnd = -1
  }

  for (const draft of drafts) {
    if (cluster.length > 0 && draft.startMinutes >= clusterEnd) {
      flushCluster()
    }
    cluster.push(draft)
    clusterEnd = Math.max(clusterEnd, draft.visualEndMinutes)
  }
  flushCluster()

  return positioned
}

/**
 * Pure layout model for Week and Day time-grid calendars (`f03.png`).
 * Packs multi-day and all-day entries into horizontal band rows, places timed
 * entries vertically with side-by-side overlap columns, and computes the
 * current-time indicator in UTC.
 */
export function buildCalendarTimeGridLayout(input: {
  entries: readonly CalendarEntry[]
  days: readonly number[]
  nowSeconds: number
  settings?: CalendarPreferences
}): CalendarTimeGridLayout {
  const days = [...input.days]
  const dayIndexByTs = new Map<number, number>(
    days.map((day, index) => [day, index])
  )
  const firstDay = days[0] ?? 0
  const lastDay = days[days.length - 1] ?? 0
  const sorted = sortCalendarEntries(input.entries)

  // 1. All-day & multi-day band segments
  const rawSegments: Omit<AllDaySegment, 'row'>[] = []
  const timedBuckets = new Map<number, CalendarEntry[]>(
    days.map((day) => [day, []])
  )

  for (const entry of sorted) {
    const entryStartDay = startOfDayUtc(entry.occurrenceStart)
    const entryEndDay =
      entry.occurrenceEnd !== null && entry.occurrenceEnd > entry.occurrenceStart
        ? startOfDayUtc(entry.occurrenceEnd)
        : entryStartDay

    if (days.length === 0 || entryEndDay < firstDay || entryStartDay > lastDay)
      continue

    if (isAllDayBandEntry(entry)) {
      const clampedStart = Math.max(firstDay, entryStartDay)
      const clampedEnd = Math.min(lastDay, entryEndDay)
      const startCol = dayIndexByTs.get(clampedStart)
      const endCol = dayIndexByTs.get(clampedEnd)
      if (startCol === undefined || endCol === undefined) continue
      rawSegments.push({
        key: calendarOccurrenceKey(entry),
        entry,
        startCol,
        spanCols: Math.max(1, endCol - startCol + 1),
        continuesBefore: entryStartDay < firstDay,
        continuesAfter: entryEndDay > lastDay,
      })
    } else {
      const bucket = timedBuckets.get(entryStartDay)
      if (bucket) bucket.push(entry)
    }
  }

  // Pack all-day segments into rows without column collisions
  rawSegments.sort(
    (a, b) =>
      a.startCol - b.startCol ||
      b.spanCols - a.spanCols ||
      a.entry.title.localeCompare(b.entry.title)
  )

  const rowOccupied: boolean[][] = []
  const allDaySegments: AllDaySegment[] = []

  for (const seg of rawSegments) {
    let assignedRow = -1
    for (let r = 0; r < rowOccupied.length; r++) {
      const occupied = rowOccupied[r]!
      let free = true
      for (let c = seg.startCol; c < seg.startCol + seg.spanCols; c++) {
        if (occupied[c]) {
          free = false
          break
        }
      }
      if (free) {
        assignedRow = r
        break
      }
    }
    if (assignedRow === -1) {
      assignedRow = rowOccupied.length
      rowOccupied.push(Array.from({ length: days.length }, () => false))
    }
    for (let c = seg.startCol; c < seg.startCol + seg.spanCols; c++) {
      rowOccupied[assignedRow]![c] = true
    }
    allDaySegments.push({ ...seg, row: assignedRow })
  }

  // 2. Timed entries per day
  const timedByDay = new Map<number, PositionedTimedEntry[]>()
  let earliestMinute = MINUTES_PER_DAY
  for (const day of days) {
    const positioned = layoutDayTimedEntries(day, timedBuckets.get(day) ?? [], input.settings)
    timedByDay.set(day, positioned)
    for (const item of positioned) {
      earliestMinute = Math.min(earliestMinute, item.startMinutes)
    }
  }

  const defaultScrollHour =
    earliestMinute < MINUTES_PER_DAY
      ? Math.max(0, Math.min(8, Math.floor(earliestMinute / 60) - 1))
      : 8

  // 3. Current-time indicator
  const todayStart = startOfDayUtc(input.nowSeconds)
  const todayIndex = dayIndexByTs.get(todayStart)
  const nowIndicator: NowIndicator | null =
    todayIndex !== undefined
      ? {
          dayIndex: todayIndex,
          day: todayStart,
          topPercent: Math.min(
            100,
            Math.max(
              0,
              ((input.nowSeconds - todayStart) / DAY_SECONDS) * 100
            )
          ),
          label: calendarClockText(input.nowSeconds, input.settings),
        }
      : null

  return {
    days,
    allDaySegments,
    allDayRowCount: rowOccupied.length,
    timedByDay,
    defaultScrollHour,
    nowIndicator,
  }
}

import type { CalendarEntry } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import { DAY_SECONDS } from '@/types/calendar'
import {
  calendarDays,
  calendarIsoWeek,
  calendarNavHref,
  calendarWindowLabel,
  parseCalendarView,
  resolveCalendarWindow,
} from './calendar-range.js'
import {
  buildCalendarTimeGridLayout,
  formatEntryTimeRange,
  isAllDayBandEntry,
} from './calendar-week-layout.js'

const MONDAY = Date.UTC(2026, 10, 23) / 1000 // Mon Nov 23, 2026 (Week 48)
const TUESDAY = MONDAY + DAY_SECONDS

function entry(overrides: Partial<CalendarEntry> = {}): CalendarEntry {
  return {
    object: 'calendar-entry',
    kind: 'meeting',
    id: 'evt_1',
    occurrenceStart: TUESDAY + 14 * 3_600,
    occurrenceEnd: TUESDAY + 15.5 * 3_600,
    allDay: false,
    title: 'Customer call',
    projectId: 'prj_1',
    ...overrides,
  }
}

describe('calendar-week-layout & day view range', () => {
  it('supports day view resolution, stepping, labels, and ISO week numbers', () => {
    expect(parseCalendarView('day')).toBe('day')
    const dayWindow = resolveCalendarWindow({ view: 'day', from: TUESDAY })
    expect(dayWindow.from).toBe(TUESDAY)
    expect(dayWindow.to).toBe(TUESDAY + DAY_SECONDS - 1)
    expect(calendarDays(dayWindow)).toEqual([TUESDAY])
    expect(calendarWindowLabel('day', dayWindow)).toBe('Tue, Nov 24, 2026')
    expect(
      calendarNavHref({
        view: 'day',
        anchor: TUESDAY,
        direction: 'next',
      })
    ).toContain(`from=${TUESDAY + DAY_SECONDS}`)
    expect(calendarIsoWeek(MONDAY)).toBe(48)
  })

  it('separates all-day and multi-day entries into non-overlapping spanning rows', () => {
    const weekWindow = resolveCalendarWindow({ view: 'week', from: MONDAY })
    const days = calendarDays(weekWindow)

    const layout = buildCalendarTimeGridLayout({
      days,
      nowSeconds: TUESDAY + 13 * 3_600 + 20 * 60,
      entries: [
        entry({
          id: 'evt_launch',
          kind: 'project',
          allDay: true,
          occurrenceStart: MONDAY,
          occurrenceEnd: MONDAY + 4 * DAY_SECONDS,
          title: 'Launch week',
        }),
        entry({
          id: 'evt_goal',
          kind: 'goal',
          allDay: true,
          occurrenceStart: MONDAY + 5 * DAY_SECONDS,
          occurrenceEnd: MONDAY + 6 * DAY_SECONDS,
          title: 'Weekend goal',
        }),
        entry({
          id: 'evt_overlap',
          kind: 'event',
          allDay: false,
          occurrenceStart: MONDAY + 10 * 3_600,
          occurrenceEnd: TUESDAY + 12 * 3_600,
          title: 'Offsite',
        }),
      ],
    })

    expect(layout.allDaySegments).toHaveLength(3)
    expect(layout.allDayRowCount).toBe(2)
    // Launch week (cols 0..4) and Weekend goal (cols 5..6) pack into row 0
    const launch = layout.allDaySegments.find((s) => s.entry.id === 'evt_launch')
    const goal = layout.allDaySegments.find((s) => s.entry.id === 'evt_goal')
    const offsite = layout.allDaySegments.find(
      (s) => s.entry.id === 'evt_overlap'
    )
    expect(launch?.spanCols).toBe(5)
    expect(launch?.row).toBe(0)
    expect(goal?.startCol).toBe(5)
    expect(goal?.row).toBe(0)
    expect(offsite?.row).toBe(1)
    expect(layout.nowIndicator?.dayIndex).toBe(1)
    expect(layout.nowIndicator?.label).toBe('13:20')
  })

  it('packs overlapping timed events side-by-side without fabricating missing end times', () => {
    const layout = buildCalendarTimeGridLayout({
      days: [TUESDAY],
      nowSeconds: TUESDAY + 13 * 3_600,
      entries: [
        entry({
          id: 'a',
          occurrenceStart: TUESDAY + 10 * 3_600,
          occurrenceEnd: TUESDAY + 11.5 * 3_600,
          title: 'Roadmap review',
        }),
        entry({
          id: 'b',
          occurrenceStart: TUESDAY + 10.5 * 3_600,
          occurrenceEnd: null,
          title: 'Due item',
          kind: 'work-item',
        }),
        entry({
          id: 'c',
          occurrenceStart: TUESDAY + 14 * 3_600,
          occurrenceEnd: TUESDAY + 15 * 3_600,
          title: 'Later call',
        }),
      ],
    })

    const timed = layout.timedByDay.get(TUESDAY) ?? []
    expect(timed).toHaveLength(3)
    const a = timed.find((t) => t.entry.id === 'a')!
    const b = timed.find((t) => t.entry.id === 'b')!
    const c = timed.find((t) => t.entry.id === 'c')!

    expect(a.columnCount).toBe(2)
    expect(b.columnCount).toBe(2)
    expect(a.columnIndex).not.toBe(b.columnIndex)
    expect(b.hasRealEnd).toBe(false)
    expect(b.timeRangeLabel).toBe('10:30')
    expect(a.timeRangeLabel).toBe('10:00 – 11:30')
    expect(c.columnCount).toBe(1)
    expect(isAllDayBandEntry(b.entry)).toBe(false)
    expect(formatEntryTimeRange(a.entry)).toBe('10:00 – 11:30')
  })
})

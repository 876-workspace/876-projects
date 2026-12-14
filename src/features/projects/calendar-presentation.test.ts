import { describe, expect, it } from 'vitest'
import type { CalendarEntry } from '@876/projects/contracts'
import {
  calendarPreferencesSchema,
  DEFAULT_CALENDAR_PREFERENCES,
} from '@876/projects/preferences'
import {
  calendarClockText,
  calendarDateText,
  calendarOccurrenceKey,
  calendarWallSeconds,
  occurrenceForDisplay,
  projectCalendarEntry,
} from './calendar-presentation.js'
import { calendarDays, resolveCalendarWindow } from './calendar-range.js'

const seconds = (value: string) => Date.parse(value) / 1_000
const jam = {
  ...DEFAULT_CALENDAR_PREFERENCES,
  timeZone: 'America/Jamaica',
  weekStart: 0,
}
const entry = {
  id: 'event_1',
  kind: 'event',
  allDay: false,
  occurrenceStart: seconds('2026-12-14T02:00:00Z'),
  occurrenceEnd: seconds('2026-12-14T03:30:00Z'),
} as CalendarEntry

describe('personal calendar display', () => {
  it('starts week and month columns on the chosen weekday', () => {
    const position = seconds('2026-12-14T00:00:00Z')
    expect(
      calendarDays(
        resolveCalendarWindow({ view: 'week', from: position, weekStart: 0 })
      )
    ).toEqual(
      Array.from(
        { length: 7 },
        (_, day) => seconds('2026-12-13T00:00:00Z') + day * 86_400
      )
    )
    expect(
      new Date(
        calendarDays(
          resolveCalendarWindow({ view: 'month', from: position, weekStart: 6 })
        )[0]! * 1000
      ).getUTCDay()
    ).toBe(6)
  })

  it('moves a timed UTC arrival to the selected local day without changing its instant', () => {
    const projected = projectCalendarEntry(entry, jam.timeZone)
    expect(projected.occurrenceStart).toBe(seconds('2026-12-13T21:00:00Z'))
    expect(projected.occurrenceEnd).toBe(seconds('2026-12-13T22:30:00Z'))
    expect(occurrenceForDisplay(projected)).toEqual({
      allDay: false,
      startsAt: entry.occurrenceStart,
      endsAt: entry.occurrenceEnd,
    })
    expect(
      projectCalendarEntry({ ...entry, allDay: true }, jam.timeZone)
        .occurrenceStart
    ).toBe(entry.occurrenceStart)
  })

  it('uses each instant’s zone offset across both DST changes and keeps fold keys distinct', () => {
    const zone = 'America/New_York'
    expect(calendarWallSeconds(seconds('2026-03-08T06:45:00Z'), zone)).toBe(
      seconds('2026-03-08T01:45:00Z')
    )
    expect(calendarWallSeconds(seconds('2026-03-08T07:15:00Z'), zone)).toBe(
      seconds('2026-03-08T03:15:00Z')
    )
    const first = projectCalendarEntry(
      {
        ...entry,
        occurrenceStart: seconds('2026-11-01T05:30:00Z'),
        occurrenceEnd: null,
      },
      zone
    )
    const second = projectCalendarEntry(
      {
        ...entry,
        occurrenceStart: seconds('2026-11-01T06:30:00Z'),
        occurrenceEnd: null,
      },
      zone
    )
    expect(first.occurrenceStart).toEqual(second.occurrenceStart)
    expect(calendarOccurrenceKey(first)).not.toBe(calendarOccurrenceKey(second))
  })

  it('accepts IANA zones, rejects raw offsets, and applies date/time formats', () => {
    expect(calendarPreferencesSchema.safeParse(jam).success).toBe(true)
    expect(
      calendarPreferencesSchema.safeParse({ ...jam, timeZone: '+05:00' })
        .success
    ).toBe(false)
    expect(
      calendarPreferencesSchema.safeParse({ ...jam, weekStart: 8 }).success
    ).toBe(false)
    expect(
      calendarDateText(entry.occurrenceStart, { ...jam, dateStyle: 'iso' })
    ).toBe('2026-12-14')
    expect(
      calendarClockText(seconds('2026-12-14T21:00:00Z'), {
        ...jam,
        hourCycle: '12',
      })
    ).toMatch(/09:00\s*PM/)
    expect(
      calendarDateText(entry.occurrenceStart, {
        ...jam,
        locale: 'es',
        dateStyle: 'long',
      })
    ).toContain('diciembre')
  })
})

import type { CalendarEntry } from '@876/projects/contracts'
import {
  DEFAULT_CALENDAR_PREFERENCES,
  type CalendarPreferences,
} from '@876/projects/preferences'

const zoneFormatters = new Map<string, Intl.DateTimeFormat>()

/** Represent a local calendar wall clock on the grid's existing UTC arithmetic.
 * Only display coordinates are shifted. Stored events and reminders keep their instants. */
export function calendarWallSeconds(seconds: number, timeZone: string): number {
  if (timeZone === 'UTC') return seconds
  let formatter = zoneFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    zoneFormatters.set(timeZone, formatter)
  }
  const parts = Object.fromEntries(
    formatter
      .formatToParts(seconds * 1000)
      .filter((part) => part.type !== 'literal')
      .map(({ type, value }) => [type, Number(value)])
  )
  return (
    Date.UTC(
      parts.year!,
      parts.month! - 1,
      parts.day!,
      parts.hour!,
      parts.minute!,
      parts.second!
    ) / 1000
  )
}

type ProjectedEntry = CalendarEntry & {
  actualOccurrenceStart?: number
  actualOccurrenceEnd?: number | null
}

export function projectCalendarEntry(
  entry: CalendarEntry,
  timeZone: string
): ProjectedEntry {
  if (entry.allDay || timeZone === 'UTC') return entry
  const occurrenceStart = calendarWallSeconds(entry.occurrenceStart, timeZone)
  let occurrenceEnd =
    entry.occurrenceEnd === null
      ? null
      : calendarWallSeconds(entry.occurrenceEnd, timeZone)
  // A timed event crossing the repeated hour still needs a visible duration.
  if (
    entry.occurrenceEnd !== null &&
    occurrenceEnd !== null &&
    entry.occurrenceEnd > entry.occurrenceStart &&
    occurrenceEnd <= occurrenceStart
  )
    occurrenceEnd =
      occurrenceStart + entry.occurrenceEnd - entry.occurrenceStart
  return {
    ...entry,
    occurrenceStart,
    occurrenceEnd,
    actualOccurrenceStart: entry.occurrenceStart,
    actualOccurrenceEnd: entry.occurrenceEnd,
  }
}

export function occurrenceForDisplay(entry: ProjectedEntry) {
  return {
    startsAt: entry.actualOccurrenceStart ?? entry.occurrenceStart,
    endsAt:
      entry.actualOccurrenceStart === undefined
        ? entry.occurrenceEnd
        : (entry.actualOccurrenceEnd ?? null),
    allDay: entry.allDay,
  }
}

export function calendarOccurrenceKey(entry: ProjectedEntry): string {
  return `${entry.kind}:${entry.id}:${occurrenceForDisplay(entry).startsAt}`
}

export function calendarDateText(
  wallSeconds: number,
  settings: CalendarPreferences = DEFAULT_CALENDAR_PREFERENCES,
  defaultOptions: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
  }
): string {
  if (settings.dateStyle === 'iso')
    return new Date(wallSeconds * 1000).toISOString().slice(0, 10)
  return new Intl.DateTimeFormat(settings.locale, {
    calendar: 'gregory',
    timeZone: 'UTC',
    ...(settings.dateStyle === 'default'
      ? defaultOptions
      : { dateStyle: settings.dateStyle }),
  }).format(wallSeconds * 1000)
}

export function calendarClockText(
  wallSeconds: number,
  settings: CalendarPreferences = DEFAULT_CALENDAR_PREFERENCES
): string {
  return new Intl.DateTimeFormat(settings.locale, {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: settings.hourCycle === '24' ? 'h23' : 'h12',
  }).format(wallSeconds * 1000)
}

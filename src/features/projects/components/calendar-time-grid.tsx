'use client'

import type {
  CalendarEntry,
  ProjectEvent,
  Reminder,
} from '@876/projects/contracts'
import Link from 'next/link'
import { DEFAULT_CALENDAR_PREFERENCES, type CalendarPreferences } from '@876/projects/preferences'
import { calendarClockText, calendarOccurrenceKey, calendarWallSeconds } from '@/features/projects/calendar-presentation'
import { useEffect, useMemo, useRef, useState } from 'react'

import { ExternalLink, Users } from '@/components/ui/icons'
import { Card } from '@/design-system/data/card'
import { Popover, PopoverTrigger } from '@/design-system/overlays/popover'
import {
  CALENDAR_KIND_LABELS,
  CALENDAR_KIND_STYLES,
  CALENDAR_KIND_TONES,
  calendarEntriesByDay,
  calendarEntryHref,
} from '@/features/projects/calendar-entries'
import {
  calendarDayIsToday,
  calendarDayNumber,
  calendarWeekdayShort,
  startOfDayUtc,
} from '@/features/projects/calendar-range'
import {
  buildCalendarTimeGridLayout,
  type AllDaySegment,
  type PositionedTimedEntry,
} from '@/features/projects/calendar-week-layout'
import { cn } from '@/lib/utils'
import { CalendarEventPopoverContent } from './calendar-event-popover'

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const HOUR_HEIGHT_PX = 56
const GRID_HEIGHT_PX = HOURS.length * HOUR_HEIGHT_PX
const WEEK_LENGTH = 7

type SharedPopoverContext = {
  eventsById: Readonly<Record<string, ProjectEvent>>
  remindersByEventId: Readonly<Record<string, readonly Reminder[]>>
  projectNames: Readonly<Record<string, string>>
  goalNames: Readonly<Record<string, string>>
  issueLabels: Readonly<Record<string, string>>
  memberNames: Readonly<Record<string, string>>
  currentUserId: string
  nowSeconds: number
  settings: CalendarPreferences
}

function isEventEntry(entry: CalendarEntry): boolean {
  return entry.kind === 'event' || entry.kind === 'meeting'
}

function weeksOf(days: readonly number[]): number[][] {
  const weeks: number[][] = []
  for (let index = 0; index < days.length; index += WEEK_LENGTH) {
    weeks.push(days.slice(index, index + WEEK_LENGTH))
  }
  return weeks
}

function AllDayBlock({
  segment,
  ctx,
}: {
  segment: AllDaySegment
  ctx: SharedPopoverContext
}) {
  const { entry } = segment
  const tone = CALENDAR_KIND_TONES[entry.kind]
  const style = {
    gridColumn: `${segment.startCol + 1} / span ${segment.spanCols}`,
    gridRow: segment.row + 1,
  }
  const blockClasses = cn(
    'text-caption flex h-6 min-w-0 items-center gap-1.5 truncate rounded-r-md rounded-l-xs border border-[var(--tone-line)] border-l-[3px] border-l-[var(--tone)] bg-[var(--tone-soft)] px-2 text-left font-medium text-[var(--tone-fg)] transition-shadow outline-none hover:shadow-control focus-visible:ring-2 focus-visible:ring-(--console-focus)',
    segment.continuesBefore && 'rounded-l-none border-l',
    segment.continuesAfter && 'rounded-r-none'
  )

  if (isEventEntry(entry)) {
    return (
      <div style={style} className="min-w-0 px-0.5">
        <Popover>
          <PopoverTrigger
            data-testid="calendar-allday-block"
            data-tone={tone}
            className={cn(blockClasses, 'w-full cursor-pointer')}
            title={`${CALENDAR_KIND_LABELS[entry.kind]}: ${entry.title}`}
          >
            <span className="text-fg truncate">{entry.title}</span>
          </PopoverTrigger>
          <CalendarEventPopoverContent
            entry={entry}
            event={ctx.eventsById[entry.id] ?? null}
            reminders={ctx.remindersByEventId[entry.id] ?? []}
            projectNames={ctx.projectNames}
            goalNames={ctx.goalNames}
            issueLabels={ctx.issueLabels}
            memberNames={ctx.memberNames}
            currentUserId={ctx.currentUserId}
            nowSeconds={ctx.nowSeconds}
            settings={ctx.settings}
          />
        </Popover>
      </div>
    )
  }

  return (
    <div style={style} className="min-w-0 px-0.5">
      <Link
        href={calendarEntryHref(entry)}
        data-testid="calendar-allday-block"
        data-tone={tone}
        className={blockClasses}
        title={`${CALENDAR_KIND_LABELS[entry.kind]}: ${entry.title}`}
      >
        <span className="text-fg truncate">{entry.title}</span>
      </Link>
    </div>
  )
}

function TimedBlock({
  item,
  ctx,
}: {
  item: PositionedTimedEntry
  ctx: SharedPopoverContext
}) {
  const { entry } = item
  const tone = CALENDAR_KIND_TONES[entry.kind]
  const eventDetail = isEventEntry(entry)
    ? (ctx.eventsById[entry.id] ?? null)
    : null
  const isCompact = item.endMinutes - item.startMinutes < 45
  const positionStyle = {
    top: `${item.topPercent}%`,
    height: `${item.heightPercent}%`,
    left: `${(item.columnIndex / item.columnCount) * 100}%`,
    width: `${100 / item.columnCount}%`,
  }

  const blockClasses =
    'group flex h-full w-full min-w-0 flex-col overflow-hidden rounded-r-md rounded-l-xs border border-[var(--tone-line)] border-l-[3px] border-l-[var(--tone)] bg-[var(--tone-soft)] px-2 py-1 text-left transition-shadow outline-none hover:shadow-control focus-visible:ring-2 focus-visible:ring-(--console-focus)'

  const innerContent = (
    <>
      <div className="flex min-w-0 items-baseline justify-between gap-1">
        <span className="text-caption text-fg truncate leading-tight font-medium">
          {entry.title}
        </span>
      </div>
      {!isCompact ? (
        <span className="text-[11px] leading-tight text-[var(--tone-fg)] tabular-nums">
          {item.timeRangeLabel}
        </span>
      ) : null}
      {!isCompact && eventDetail && (eventDetail.meetingUrl || eventDetail.attendees.length > 0) ? (
        <div className="text-fg-muted mt-auto flex items-center gap-2 pt-0.5 text-[11px]">
          {eventDetail.meetingUrl ? (
            <span className="inline-flex items-center gap-1 truncate text-[var(--tone-fg)]">
              <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
              <span className="truncate">Meeting link</span>
            </span>
          ) : null}
          {eventDetail.attendees.length > 0 ? (
            <span className="inline-flex items-center gap-0.5 tabular-nums">
              <Users aria-hidden="true" className="size-3 shrink-0" />
              {eventDetail.attendees.length}
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  )

  if (isEventEntry(entry)) {
    return (
      <div style={positionStyle} className="absolute z-10 px-0.5 py-px">
        <Popover>
          <PopoverTrigger
            data-testid="calendar-timed-block"
            data-tone={tone}
            className={cn(blockClasses, 'cursor-pointer')}
            aria-label={`${entry.title}, ${item.timeRangeLabel}`}
          >
            {innerContent}
          </PopoverTrigger>
          <CalendarEventPopoverContent
            entry={entry}
            event={eventDetail}
            reminders={ctx.remindersByEventId[entry.id] ?? []}
            projectNames={ctx.projectNames}
            goalNames={ctx.goalNames}
            issueLabels={ctx.issueLabels}
            memberNames={ctx.memberNames}
            currentUserId={ctx.currentUserId}
            nowSeconds={ctx.nowSeconds}
            settings={ctx.settings}
          />
        </Popover>
      </div>
    )
  }

  return (
    <div style={positionStyle} className="absolute z-10 px-0.5 py-px">
      <Link
        href={calendarEntryHref(entry)}
        data-testid="calendar-timed-block"
        data-tone={tone}
        className={blockClasses}
        title={`${CALENDAR_KIND_LABELS[entry.kind]}: ${entry.title} (${item.timeRangeLabel})`}
      >
        {innerContent}
      </Link>
    </div>
  )
}

function TimeGridSurface({
  days,
  entries,
  today,
  ctx,
  testId,
}: {
  days: readonly number[]
  entries: readonly CalendarEntry[]
  today: number
  ctx: SharedPopoverContext
  testId: string
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const layout = useMemo(
    () =>
      buildCalendarTimeGridLayout({
        entries,
        days,
        nowSeconds: calendarWallSeconds(ctx.nowSeconds, ctx.settings.timeZone),
        settings: ctx.settings,
      }),
    [entries, days, ctx.nowSeconds, ctx.settings]
  )

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    node.scrollTop = layout.defaultScrollHour * HOUR_HEIGHT_PX
  }, [layout.defaultScrollHour])

  const colTemplate = `3.5rem repeat(${days.length}, minmax(0, 1fr))`

  return (
    <Card
      data-testid={testId}
      className="gap-0 overflow-hidden py-0"
    >
      {/* Day column header row */}
      <div
        className="border-line bg-panel grid border-b"
        style={{ gridTemplateColumns: colTemplate }}
      >
        <div className="border-divider text-fg-faint flex items-center justify-end border-r pr-2 text-[11px] font-medium">
          UTC
        </div>
        {days.map((day, index) => {
          const isToday = calendarDayIsToday(day, today)
          return (
            <div
              key={day}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-2.5',
                index > 0 && 'border-divider border-l'
              )}
            >
              <span
                className={cn(
                  'text-small tabular-nums',
                  isToday
                    ? 'bg-action text-action-fg inline-flex min-w-6 items-center justify-center rounded-sm px-1.5 py-0.5 font-medium'
                    : 'text-fg font-medium'
                )}
              >
                {calendarDayNumber(day)}
              </span>
              <span
                className={cn(
                  'text-caption',
                  isToday ? 'text-fg font-medium' : 'text-fg-muted'
                )}
              >
                {calendarWeekdayShort(day, ctx.settings.locale)}
              </span>
            </div>
          )
        })}
      </div>

      {/* All-day / multi-day band */}
      <div
        data-testid="calendar-allday-band"
        className="border-line bg-panel grid border-b"
        style={{ gridTemplateColumns: colTemplate }}
      >
        <div className="border-divider text-fg-faint flex items-start justify-end border-r pt-2 pr-2 text-[11px]">
          All day
        </div>
        <div
          className="grid gap-y-1 py-1.5"
          style={{
            gridColumn: `2 / span ${days.length}`,
            gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
            minHeight: '2.25rem',
          }}
        >
          {layout.allDaySegments.map((segment) => (
            <AllDayBlock key={segment.key} segment={segment} ctx={ctx} />
          ))}
        </div>
      </div>

      {/* 24-hour scrollable time grid */}
      <div
        ref={scrollRef}
        className="max-h-[42rem] overflow-y-auto"
      >
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: colTemplate,
            height: `${GRID_HEIGHT_PX}px`,
          }}
        >
          {/* Left hour gutter */}
          <div className="border-divider relative border-r select-none">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className="text-fg-faint absolute right-2 -translate-y-1/2 text-[11px] tabular-nums"
                style={{ top: `${hour * HOUR_HEIGHT_PX}px` }}
              >
                {hour === 0 ? '' : calendarClockText(hour * 3_600, ctx.settings)}
              </div>
            ))}

            {layout.nowIndicator ? (
              <span
                data-testid="calendar-now-pill"
                className="bg-pink text-on-tone absolute right-1 z-30 -translate-y-1/2 rounded-sm px-1 py-0.5 text-[10px] leading-none font-medium tabular-nums"
                style={{ top: `${layout.nowIndicator.topPercent}%` }}
              >
                {layout.nowIndicator.label}
              </span>
            ) : null}
          </div>

          {/* Day columns */}
          {days.map((day, dayIndex) => {
            const timedItems = layout.timedByDay.get(day) ?? []
            const isNowDay = layout.nowIndicator?.dayIndex === dayIndex
            return (
              <div
                key={day}
                data-testid="calendar-day-column"
                data-day={day}
                className={cn(
                  'relative',
                  dayIndex > 0 && 'border-divider border-l'
                )}
              >
                {/* Hour grid hairlines */}
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    aria-hidden="true"
                    className={cn(
                      'border-divider pointer-events-none absolute inset-x-0',
                      hour > 0 && 'border-t'
                    )}
                    style={{
                      top: `${hour * HOUR_HEIGHT_PX}px`,
                      height: `${HOUR_HEIGHT_PX}px`,
                    }}
                  />
                ))}

                {/* Current-time line */}
                {layout.nowIndicator ? (
                  isNowDay ? (
                    <div
                      data-testid="calendar-now-line"
                      aria-hidden="true"
                      className="bg-pink pointer-events-none absolute inset-x-0 z-20 h-[2px]"
                      style={{ top: `${layout.nowIndicator.topPercent}%` }}
                    >
                      <span className="bg-pink absolute -top-[3px] -left-1 size-2 rounded-full" />
                    </div>
                  ) : (
                    <div
                      aria-hidden="true"
                      className="bg-pink/25 pointer-events-none absolute inset-x-0 z-10 h-px"
                      style={{ top: `${layout.nowIndicator.topPercent}%` }}
                    />
                  )
                ) : null}

                {/* Positioned timed event blocks */}
                {timedItems.map((item) => (
                  <TimedBlock key={item.key} item={item} ctx={ctx} />
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

function PhoneDayCalendar({
  days,
  entries,
  today,
  ctx,
}: {
  days: readonly number[]
  entries: readonly CalendarEntry[]
  today: number
  ctx: SharedPopoverContext
}) {
  const defaultDay = useMemo(() => {
    const todayMatch = days.find((day) => calendarDayIsToday(day, today))
    return todayMatch ?? days[0] ?? today
  }, [days, today])

  const [selectedDay, setSelectedDay] = useState<number>(defaultDay)
  const activeDay = days.includes(selectedDay) ? selectedDay : defaultDay
  const byDay = useMemo(
    () => calendarEntriesByDay(entries, days),
    [entries, days]
  )

  return (
    <div data-testid="calendar-phone-day-view" className="space-y-3 md:hidden">
      <div
        role="tablist"
        aria-label="Select day"
        className="border-line bg-panel rounded-panel flex gap-1 overflow-x-auto border p-1.5"
      >
        {days.map((day) => {
          const selected = day === activeDay
          const isToday = calendarDayIsToday(day, today)
          const hasEntries = (byDay.get(day)?.length ?? 0) > 0
          return (
            <button
              key={day}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSelectedDay(day)}
              className={cn(
                'rounded-control flex min-w-12 shrink-0 cursor-pointer flex-col items-center gap-0.5 px-2 py-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                selected
                  ? 'bg-action text-action-fg shadow-control'
                  : 'text-fg hover:bg-hover'
              )}
            >
              <span
                className={cn(
                  'text-[11px]',
                  selected ? 'text-action-fg/80' : 'text-fg-muted'
                )}
              >
                {calendarWeekdayShort(day, ctx.settings.locale)}
              </span>
              <span className="text-small font-medium tabular-nums">
                {calendarDayNumber(day)}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 rounded-full',
                  hasEntries
                    ? selected
                      ? 'bg-action-fg'
                      : isToday
                        ? 'bg-accent-solid'
                        : 'bg-fg-faint'
                    : 'bg-transparent'
                )}
              />
            </button>
          )
        })}
      </div>

      <TimeGridSurface
        days={[activeDay]}
        entries={entries}
        today={today}
        ctx={ctx}
        testId="calendar-phone-day-grid"
      />
    </div>
  )
}

function MonthGridDesktop({
  entries,
  days,
  today,
  anchorMonth,
  ctx,
}: {
  entries: readonly CalendarEntry[]
  days: readonly number[]
  today: number
  anchorMonth: number
  ctx: SharedPopoverContext
}) {
  const byDay = useMemo(
    () => calendarEntriesByDay(entries, days),
    [entries, days]
  )
  const targetMonth = new Date(anchorMonth * 1000).getUTCMonth()

  return (
    <Card className="hidden gap-0 overflow-hidden py-0 md:block">
      <div className="text-fg-muted border-line bg-panel text-caption grid grid-cols-7 border-b font-medium">
        {days.slice(0, 7).map((day) => (
          <div key={day} className="px-3 py-2">
            {calendarWeekdayShort(day, ctx.settings.locale)}
          </div>
        ))}
      </div>
      {weeksOf(days).map((week) => (
        <div
          key={week[0]}
          className="border-divider grid grid-cols-7 border-b last:border-b-0"
        >
          {week.map((day) => {
            const isToday = calendarDayIsToday(day, today)
            const inMonth = new Date(day * 1000).getUTCMonth() === targetMonth
            const dayEntries = byDay.get(day) ?? []
            return (
              <div
                key={day}
                className="border-divider min-h-28 border-r p-2 last:border-r-0"
              >
                <p
                  className={cn(
                    'text-caption font-medium tabular-nums',
                    isToday
                      ? 'bg-action text-action-fg inline-flex size-6 items-center justify-center rounded-sm'
                      : inMonth
                        ? 'text-fg'
                        : 'text-fg-faint'
                  )}
                >
                  {calendarDayNumber(day)}
                </p>
                <ul className="mt-1.5 space-y-1">
                  {dayEntries.map((entry) => {
                    const style = CALENDAR_KIND_STYLES[entry.kind]
                    const time = entry.allDay
                      ? null
                      : calendarClockText(entry.occurrenceStart, ctx.settings)
                    if (isEventEntry(entry)) {
                      return (
                        <li key={calendarOccurrenceKey(entry)}>
                          <Popover>
                            <PopoverTrigger
                              className={`block w-full cursor-pointer truncate rounded-r-md rounded-l-xs border px-1.5 py-0.5 text-left text-xs ${style.chip}`}
                              title={`${CALENDAR_KIND_LABELS[entry.kind]}: ${entry.title}`}
                            >
                              {time ? (
                                <span className="mr-1 font-medium tabular-nums">
                                  {time}
                                </span>
                              ) : null}
                              {entry.title}
                            </PopoverTrigger>
                            <CalendarEventPopoverContent
                              entry={entry}
                              event={ctx.eventsById[entry.id] ?? null}
                              reminders={ctx.remindersByEventId[entry.id] ?? []}
                              projectNames={ctx.projectNames}
                              goalNames={ctx.goalNames}
                              issueLabels={ctx.issueLabels}
                              memberNames={ctx.memberNames}
                              currentUserId={ctx.currentUserId}
                              nowSeconds={ctx.nowSeconds}
                              settings={ctx.settings}
                            />
                          </Popover>
                        </li>
                      )
                    }
                    return (
                      <li key={calendarOccurrenceKey(entry)}>
                        <Link
                          href={calendarEntryHref(entry)}
                          className={`block truncate rounded-r-md rounded-l-xs border px-1.5 py-0.5 text-xs ${style.chip}`}
                          title={`${CALENDAR_KIND_LABELS[entry.kind]}: ${entry.title}`}
                        >
                          {time ? (
                            <span className="mr-1 font-medium tabular-nums">
                              {time}
                            </span>
                          ) : null}
                          {entry.title}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      ))}
    </Card>
  )
}

/**
 * Interactive Calendar grid surface:
 * - `week`: Desktop 7-day timed grid (`f03.png`) + Phone single-day selector & day grid.
 * - `day`: Single-day timed grid on both desktop and phone.
 * - `month`: Desktop month grid with event popovers + Phone single-day selector & day grid.
 */
export function CalendarTimeGrid({
  view,
  days,
  entries,
  eventsById,
  remindersByEventId,
  projectNames,
  goalNames,
  issueLabels,
  memberNames,
  currentUserId,
  today,
  nowSeconds: initialNowSeconds,
  anchorMonth,
  settings = DEFAULT_CALENDAR_PREFERENCES,
}: {
  view: 'week' | 'day' | 'month'
  days: number[]
  entries: readonly CalendarEntry[]
  eventsById: Readonly<Record<string, ProjectEvent>>
  remindersByEventId: Readonly<Record<string, readonly Reminder[]>>
  projectNames: Readonly<Record<string, string>>
  goalNames: Readonly<Record<string, string>>
  issueLabels: Readonly<Record<string, string>>
  memberNames: Readonly<Record<string, string>>
  currentUserId: string
  today: number
  nowSeconds: number
  anchorMonth: number
  settings?: CalendarPreferences
}) {
  const [tick, setTick] = useState<{ base: number; elapsed: number }>({
    base: initialNowSeconds,
    elapsed: 0,
  })

  // Keep the current-time hairline accurate on long-lived tabs without drift.
  useEffect(() => {
    const interval = setInterval(() => {
      setTick((prev) => ({
        base: initialNowSeconds,
        elapsed: prev.base === initialNowSeconds ? prev.elapsed + 60 : 60,
      }))
    }, 60_000)
    return () => clearInterval(interval)
  }, [initialNowSeconds])

  const nowSeconds =
    initialNowSeconds + (tick.base === initialNowSeconds ? tick.elapsed : 0)

  const ctx: SharedPopoverContext = {
    eventsById,
    remindersByEventId,
    projectNames,
    goalNames,
    issueLabels,
    memberNames,
    currentUserId,
    nowSeconds,
    settings,
  }

  if (view === 'day') {
    const singleDay = days.length > 0 ? [days[0]!] : [startOfDayUtc(today)]
    return (
      <TimeGridSurface
        days={singleDay}
        entries={entries}
        today={today}
        ctx={ctx}
        testId="calendar-day-grid"
      />
    )
  }

  if (view === 'week') {
    return (
      <>
        <div className="hidden md:block">
          <TimeGridSurface
            days={days}
            entries={entries}
            today={today}
            ctx={ctx}
            testId="calendar-week-grid"
          />
        </div>
        <PhoneDayCalendar
          days={days}
          entries={entries}
          today={today}
          ctx={ctx}
        />
      </>
    )
  }

  return (
    <>
      <MonthGridDesktop
        entries={entries}
        days={days}
        today={today}
        anchorMonth={anchorMonth}
        ctx={ctx}
      />
      <PhoneDayCalendar
        days={days}
        entries={entries}
        today={today}
        ctx={ctx}
      />
    </>
  )
}

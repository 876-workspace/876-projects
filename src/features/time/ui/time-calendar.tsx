'use client'

import { useMemo, useRef, useState } from 'react'

import { cn } from '../../../lib/utils.js'
import { Skeleton } from '@/components/ui/components/skeleton'

import { formatMinutesToHMM } from './duration.js'

export type TimeCalendarEntry = {
  id: string
  label: string
  minutes: number
  href: string
}

export type TimeCalendarDay = {
  date: string
  minutes: number
  entries: readonly TimeCalendarEntry[]
}

export type TimeCalendarProps = {
  /** Month label the host formats, e.g. "September 2026". */
  monthLabel: string
  /** First day of the month, `YYYY-MM-DD`. */
  monthStart: string
  days: readonly TimeCalendarDay[]
  weekStartsOn?: number
  prevMonthHref: string
  nextMonthHref: string
  /** Per-day destinations are `${logTimeBaseHref}?date=${day}`. */
  logTimeBaseHref: string
  className?: string
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function parseDay(date: string): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number)
  return { year, month, day }
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * Month grid of per-day totals. Day cells use roving tabindex so arrow keys
 * move across the grid; "+ Log time" reveals on hover/focus but stays in the
 * DOM for keyboard and test access.
 */
export function TimeCalendar({
  monthLabel,
  monthStart,
  days,
  weekStartsOn = 1,
  prevMonthHref,
  nextMonthHref,
  logTimeBaseHref,
  className,
}: TimeCalendarProps) {
  const { year, month } = parseDay(monthStart)
  const byDate = useMemo(() => {
    const map = new Map<string, TimeCalendarDay>()
    for (const day of days) map.set(day.date, day)
    return map
  }, [days])

  const totalDays = daysInMonth(year, month)
  const leading = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() - weekStartsOn + 7) % 7
  const cellCount = Math.ceil((leading + totalDays) / 7) * 7
  const cells: (string | null)[] = Array.from({ length: cellCount }, (_, index) => {
    const day = index - leading + 1
    if (day < 1 || day > totalDays) return null
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  })

  const weekdays = useMemo(
    () =>
      Array.from(
        { length: 7 },
        (_, index) => WEEKDAY_NAMES[(weekStartsOn + index) % 7]
      ),
    [weekStartsOn]
  )

  const monthTotal = days.reduce((sum, day) => sum + day.minutes, 0)
  const dayRefs = useRef<(HTMLDivElement | null)[]>([])
  const [focusIndex, setFocusIndex] = useState<number | null>(null)

  const dayIndexes = useMemo(
    () =>
      cells
        .map((date, index) => (date === null ? -1 : index))
        .filter((index) => index >= 0),
    [cells]
  )

  function focusDay(index: number) {
    const cell = cells[index]
    if (cell === null) return
    setFocusIndex(index)
    dayRefs.current[index]?.focus()
  }

  function moveFrom(index: number, delta: number) {
    const position = dayIndexes.indexOf(index)
    if (position < 0) return
    const next = dayIndexes[(position + delta + dayIndexes.length) % dayIndexes.length]
    focusDay(next)
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <a
            href={prevMonthHref}
            aria-label="Previous month"
            className="text-muted-foreground rounded px-2 py-1 text-sm hover:underline"
          >
            ←
          </a>
          <h2 className="text-sm font-semibold">{monthLabel}</h2>
          <a
            href={nextMonthHref}
            aria-label="Next month"
            className="text-muted-foreground rounded px-2 py-1 text-sm hover:underline"
          >
            →
          </a>
        </div>
        <span className="text-muted-foreground text-sm tabular-nums">
          Month total {formatMinutesToHMM(monthTotal)}
        </span>
      </div>

      <div role="grid" aria-label={monthLabel} className="grid grid-cols-7 gap-px">
        {weekdays.map((name) => (
          <div
            key={name}
            className="text-muted-foreground px-1 py-1 text-center text-xs"
          >
            {name}
          </div>
        ))}
        {cells.map((date, index) => {
          if (date === null) return <div key={`blank-${index}`} />
          const info = byDate.get(date)
          const dayNumber = Number(date.slice(8, 10))
          return (
            <div
              key={date}
              ref={(node) => {
                dayRefs.current[index] = node
              }}
              role="gridcell"
              tabIndex={focusIndex === null ? (index === dayIndexes[0] ? 0 : -1) : focusIndex === index ? 0 : -1}
              aria-label={`${date}${info ? `, ${formatMinutesToHMM(info.minutes)}` : ''}`}
              className="group flex min-h-20 flex-col gap-1 rounded border p-1 focus-visible:outline-2"
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight') {
                  event.preventDefault()
                  moveFrom(index, 1)
                } else if (event.key === 'ArrowLeft') {
                  event.preventDefault()
                  moveFrom(index, -1)
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  moveFrom(index, 7)
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  moveFrom(index, -7)
                } else if (event.key === 'Home') {
                  event.preventDefault()
                  focusDay(dayIndexes[0])
                } else if (event.key === 'End') {
                  event.preventDefault()
                  focusDay(dayIndexes[dayIndexes.length - 1])
                }
              }}
            >
              <span className="text-xs font-medium">{dayNumber}</span>
              {info ? (
                <>
                  <span className="text-xs tabular-nums">
                    {formatMinutesToHMM(info.minutes)}
                  </span>
                  <ul className="flex flex-col gap-0.5">
                    {info.entries.slice(0, 2).map((entry) => (
                      <li key={entry.id} className="truncate text-xs">
                        <a href={entry.href} className="hover:underline">
                          {entry.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              <a
                href={`${logTimeBaseHref}?date=${date}`}
                className="text-info mt-auto text-xs opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 hover:underline"
              >
                + Log time
              </a>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Calendar-shaped skeleton: header bar plus a 5-row day grid. */
export function TimeCalendarSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)} aria-hidden>
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="grid grid-cols-7 gap-px">
        {Array.from({ length: 42 }, (_, index) => (
          <Skeleton key={index} className="min-h-20 rounded" />
        ))}
      </div>
    </div>
  )
}

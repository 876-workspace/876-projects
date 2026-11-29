'use client'

import { Button } from '@/components/ui/components/button'

import { formatMinutesToHMM } from './duration.js'

export type WorkerTimesheetDay = {
  date: string
  minutes: number
  entries: readonly {
    id: string
    label: string
    minutes: number
    href: string
  }[]
}

export type WorkerTimesheetProps = {
  weekLabel: string
  prevWeekHref: string
  nextWeekHref: string
  totalMinutes: number
  days: readonly WorkerTimesheetDay[]
  rejectionReason: string | null
  logTimeHref: string
  weeklyEntryHref: string
  canSubmit?: boolean
  onSubmit: () => void
  className?: string
}

/**
 * "My time" week view. Week steps and entry destinations are host href
 * strings; submitting notifies the host through `onSubmit`. A rejection
 * reason renders as a banner until the worker resubmits.
 */
export function WorkerTimesheet({
  weekLabel,
  prevWeekHref,
  nextWeekHref,
  totalMinutes,
  days,
  rejectionReason,
  logTimeHref,
  weeklyEntryHref,
  canSubmit = true,
  onSubmit,
  className,
}: WorkerTimesheetProps) {
  return (
    <div className={className}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <a
              href={prevWeekHref}
              aria-label="Previous week"
              className="text-muted-foreground rounded px-2 py-1 text-sm hover:underline"
            >
              ←
            </a>
            <h2 className="text-sm font-semibold">{weekLabel}</h2>
            <a
              href={nextWeekHref}
              aria-label="Next week"
              className="text-muted-foreground rounded px-2 py-1 text-sm hover:underline"
            >
              →
            </a>
          </div>
          <span className="text-muted-foreground text-sm tabular-nums">
            Week total {formatMinutesToHMM(totalMinutes)}
          </span>
        </div>

        {rejectionReason ? (
          <p role="alert" className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
            Rejected: {rejectionReason}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" render={<a href={logTimeHref} />}>
            Log time
          </Button>
          <Button
            type="button"
            variant="outline"
            render={<a href={weeklyEntryHref} />}
          >
            Weekly entry
          </Button>
          <Button type="button" disabled={!canSubmit} onClick={onSubmit}>
            Submit
          </Button>
        </div>

        <ol className="divide-y">
          {days.map((day) => (
            <li key={day.date} className="py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{day.date}</span>
                <span className="text-muted-foreground text-sm tabular-nums">
                  {formatMinutesToHMM(day.minutes)}
                </span>
              </div>
              {day.entries.length === 0 ? (
                <p className="text-muted-foreground mt-1 text-xs">No entries.</p>
              ) : (
                <ul className="mt-1 flex flex-col gap-1">
                  {day.entries.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <a href={entry.href} className="truncate hover:underline">
                        {entry.label}
                      </a>
                      <span className="shrink-0 tabular-nums">
                        {formatMinutesToHMM(entry.minutes)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

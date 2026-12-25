'use client'

import Link from 'next/link'
import type { ProjectListRow } from '@876/projects/contracts'

import { Card } from '@/design-system/data/card'
import { formatDate } from '@/features/projects/format-date'

import { useRecordLink } from './record-link'

const DAY = 86_400

type Span = { start: number; end: number }

/** A Project's dates; one date alone is a day. */
function spanOf({ startDate, targetDate }: ProjectListRow): Span | null {
  const start = startDate ?? targetDate
  const end = targetDate ?? startDate
  if (start === null || end === null) return null
  return { start: Math.min(start, end), end: Math.max(start, end) + DAY }
}

const monthStart = (seconds: number, offset = 0) => {
  const date = new Date(seconds * 1000)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1) / 1000
}

const monthName = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  year: 'numeric',
})

/** At most this many month names, or they would run into each other. */
const MAX_TICKS = 8

/** The page's Projects on one calendar, from start to target date. */
export function ProjectsTimeline({ rows }: { rows: ProjectListRow[] }) {
  const linkTo = useRecordLink()
  const spans = rows.map((project) => ({ project, span: spanOf(project) }))
  const dated = spans.flatMap(({ span }) => span ?? [])
  if (!dated.length)
    return (
      <p role="status" className="text-fg-muted py-8 text-center">
        None of these projects has dates yet.
      </p>
    )
  const from = monthStart(Math.min(...dated.map(({ start }) => start)))
  const to = monthStart(Math.max(...dated.map(({ end }) => end)), 1)
  const at = (seconds: number) => ((seconds - from) / (to - from)) * 100

  const months: number[] = []
  for (let month = from; month < to; month = monthStart(month, 1))
    months.push(month)
  const step = Math.ceil(months.length / MAX_TICKS)

  return (
    <Card className="px-card overflow-x-auto">
      <div className="min-w-160">
        <div
          aria-hidden="true"
          className="text-caption text-fg-muted border-line ml-56 flex border-b pb-2"
        >
          <div className="relative h-4 flex-1">
            {months
              .filter((_, index) => index % step === 0)
              .map((month) => (
                <span
                  key={month}
                  className="absolute whitespace-nowrap"
                  style={{ left: `${at(month)}%` }}
                >
                  {monthName.format(month * 1000)}
                </span>
              ))}
          </div>
        </div>
        <ul>
          {spans.map(({ project, span }) => (
            <li
              key={project.id}
              className="border-line flex min-h-11 items-center border-b last:border-b-0"
            >
              <Link
                href={linkTo(`/projects/${encodeURIComponent(project.id)}`)}
                className="text-fg w-56 shrink-0 truncate rounded-sm pr-3 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus)"
              >
                {project.name}
              </Link>
              <div className="relative h-5 flex-1">
                {span ? (
                  <span
                    className="bg-info/25 border-info/50 absolute inset-y-0 min-w-1.5 rounded-md border"
                    style={{
                      left: `${at(span.start)}%`,
                      width: `${at(span.end) - at(span.start)}%`,
                    }}
                  >
                    <span className="sr-only">
                      {project.startDate === null
                        ? `Due ${formatDate(project.targetDate)}`
                        : project.targetDate === null
                          ? `Starts ${formatDate(project.startDate)}`
                          : `${formatDate(project.startDate)} to ${formatDate(project.targetDate)}`}
                    </span>
                  </span>
                ) : (
                  <span className="text-caption text-fg-muted">No dates</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}

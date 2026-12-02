'use client'

import Link from 'next/link'

import { Calendar } from '@/components/ui/icons'
import { formatDay } from '@/features/finance/format-money'

export type ReportPeriodNavProps = {
  basePath: string
  from: number
  to: number
}

const LINK_CLASS =
  'text-fg-muted hover:text-fg hover:bg-hover focus-visible:outline-info rounded-sm px-2 py-1 text-small font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2'

function periodHref(basePath: string, from: number, to: number): string {
  const separator = basePath.includes('?') ? '&' : '?'
  return `${basePath}${separator}from=${from}&to=${to}`
}

function monthStart(now: Date): number {
  return Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000)
}

function nextMonthStart(now: Date): number {
  return Math.floor(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) / 1000
  )
}

export function ReportPeriodNav({ basePath, from, to }: ReportPeriodNavProps) {
  const span = to - from
  const previous = { from: from - span, to: from }
  const next = { from: to, to: to + span }
  const now = new Date()
  const thisMonth = { from: monthStart(now), to: nextMonthStart(now) }

  return (
    <nav
      aria-label="Report period"
      className="bg-raised border-line rounded-control inline-flex max-w-full flex-wrap items-center gap-1 border px-2 py-0.5 shadow-(--console-shadow-control)"
    >
      <p className="text-fg text-small inline-flex items-center gap-1.5 px-1.5 font-medium whitespace-nowrap tabular-nums">
        <Calendar
          aria-hidden="true"
          className="text-fg-muted size-3.5 shrink-0"
        />
        <span>
          {formatDay(from)} – {formatDay(to - 1)}
        </span>
      </p>
      <span
        aria-hidden="true"
        className="bg-divider hidden h-4 w-px sm:inline-block"
      />
      <div className="flex items-center gap-0.5">
        <Link
          className={LINK_CLASS}
          href={periodHref(basePath, previous.from, previous.to)}
        >
          Previous
        </Link>
        <Link
          className={LINK_CLASS}
          href={periodHref(basePath, thisMonth.from, thisMonth.to)}
        >
          This month
        </Link>
        <Link
          className={LINK_CLASS}
          href={periodHref(basePath, next.from, next.to)}
        >
          Next
        </Link>
      </div>
    </nav>
  )
}

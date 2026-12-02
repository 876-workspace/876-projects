import Link from 'next/link'
import { timePeriodHref } from './time-links.js'
import { formatTimePeriod, shiftTimePeriod } from './time-period.js'
import type { TimePeriod } from '@/types/time'
import { buttonVariants } from '@/design-system/primitives/button'

/** Weekly stepping over the period the entries below are read for. */
export function TimePeriodNav({
  period,
  current,
}: {
  period: TimePeriod
  current: TimePeriod
}) {
  const onCurrentPeriod =
    period.from === current.from && period.to === current.to

  return (
    <nav aria-label="Time period" className="flex flex-wrap items-center gap-3">
      <Link
        href={timePeriodHref(shiftTimePeriod(period, -1))}
        className={buttonVariants({ variant: 'secondary' })}
      >
        Previous
      </Link>
      <span
        className="text-fg text-small font-medium tabular-nums"
        data-period-range
      >
        {formatTimePeriod(period)}
      </span>
      <Link
        href={timePeriodHref(shiftTimePeriod(period, 1))}
        className={buttonVariants({ variant: 'secondary' })}
      >
        Next
      </Link>
      {onCurrentPeriod ? null : (
        <Link
          href={timePeriodHref(current)}
          className="focus-visible:outline-info text-small rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          This week
        </Link>
      )}
    </nav>
  )
}

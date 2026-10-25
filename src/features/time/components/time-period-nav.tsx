import Link from 'next/link'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { timePeriodHref } from './time-links.js'
import { formatTimePeriod, shiftTimePeriod } from './time-period.js'
import type { TimePeriod } from '@/types/time'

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
      <ProjectsButton
        variant="secondary"
        href={timePeriodHref(shiftTimePeriod(period, -1))}
      >
        Previous
      </ProjectsButton>
      <span
        className="text-fg text-small font-medium tabular-nums"
        data-period-range
      >
        {formatTimePeriod(period)}
      </span>
      <ProjectsButton
        variant="secondary"
        href={timePeriodHref(shiftTimePeriod(period, 1))}
      >
        Next
      </ProjectsButton>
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

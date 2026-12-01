import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import {
  calendarHref,
  calendarNavHref,
  calendarTodayUtc,
  calendarWindowLabel,
  parseCalendarTimestamp,
  parseCalendarView,
  resolveCalendarWindow,
} from '@/features/projects/calendar-range'
import type { CalendarSearchParams, CalendarView } from '@/types/calendar'
import {
  CalendarData,
  CalendarGridSkeleton,
  CalendarLegend,
} from '@/features/projects/components/calendar-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { CALENDAR_VIEWS } from '@/types/calendar'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { buttonVariants } from '@/design-system/primitives/button'
import { SegmentedLinks } from '@/components/patterns/segmented-links'

export const metadata: Metadata = { title: 'Calendar' }

const VIEW_LABELS: Record<CalendarView, string> = {
  month: 'Month',
  week: 'Week',
  list: 'List',
}

/**
 * The window is resolved here, from the search params, so the period label and
 * the view switch are part of the first paint; only the entries stream in.
 */
export default async function CalendarPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'calendar', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()

  const params = await searchParams
  const view = parseCalendarView(params.view)
  const anchor = parseCalendarTimestamp(params.from)
  const project = params.project?.trim() || null
  const window = resolveCalendarWindow({
    view,
    from: anchor,
    to: parseCalendarTimestamp(params.to),
  })

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Calendar"
        actions={
          <Link href={'/calendar/events/new'} className={buttonVariants()}>
            Add event
          </Link>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Link
            href={calendarNavHref({
              view,
              anchor: window.anchor,
              project,
              direction: 'previous',
            })}
            aria-label="Previous period"
            className={buttonVariants({ variant: 'secondary', size: 'icon' })}
          >
            <span aria-hidden="true">‹</span>
          </Link>
          <Link
            href={calendarNavHref({
              view,
              anchor: window.anchor,
              project,
              direction: 'next',
            })}
            aria-label="Next period"
            className={buttonVariants({ variant: 'secondary', size: 'icon' })}
          >
            <span aria-hidden="true">›</span>
          </Link>
          <Link
            href={calendarNavHref({
              view,
              anchor: window.anchor,
              project,
              direction: 'today',
            })}
            className={buttonVariants({ variant: 'secondary' })}
          >
            Today
          </Link>
          <h2 className="text-fg text-heading ml-2 font-medium tracking-tight">
            {calendarWindowLabel(view, window)}
          </h2>
        </div>

        <SegmentedLinks
          ariaLabel="View"
          value={view}
          options={CALENDAR_VIEWS.map((option) => ({
            value: option,
            label: VIEW_LABELS[option],
            href: calendarHref({
              view: option,
              from: window.anchor,
              project,
            }),
          }))}
        />
      </div>

      <CalendarLegend />

      <Suspense fallback={<CalendarGridSkeleton />}>
        <CalendarData
          orgId={orgId}
          view={view}
          window={window}
          project={project}
          today={calendarTodayUtc()}
        />
      </Suspense>
    </div>
  )
}

type Props = { searchParams: Promise<CalendarSearchParams> }

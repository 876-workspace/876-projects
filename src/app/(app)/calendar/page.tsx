import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import {
  ActiveFilterChips,
  UrlFilterMenu,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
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
import { projects } from '@/lib/clients/projects'
import { CALENDAR_VIEWS } from '@/types/calendar'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'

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

  const [params, projectsResult] = await Promise.all([
    searchParams,
    projects.projects.list(orgId, { limit: 100 }),
  ])
  const projectList = projectsResult.data?.data ?? []
  const view = parseCalendarView(params.view)
  const anchor = parseCalendarTimestamp(params.from)
  const project = params.project?.trim() || null
  const window = resolveCalendarWindow({
    view,
    from: anchor,
    to: parseCalendarTimestamp(params.to),
  })

  const filterFields: UrlFilterField[] = [
    {
      kind: 'select',
      paramKey: 'project',
      label: 'Project',
      defaultValue: '',
      options: [
        { value: '', label: 'All projects' },
        ...projectList.map((entry) => ({ value: entry.id, label: entry.name })),
      ],
    },
  ]
  const { chips, clearHref } = buildActiveFilterChips(
    '/calendar',
    params,
    filterFields,
    { project: project ?? '' }
  )

  return (
    <Page>
      <ResourceToolbar
        titleView={
          <ViewHeading
            label="Calendar"
            paramKey="view"
            basePath="/calendar"
            defaultValue="month"
            value={view}
            views={CALENDAR_VIEWS.map((option) => ({
              value: option,
              label: VIEW_LABELS[option],
              href: calendarHref({
                view: option,
                from: window.anchor,
                project,
              }),
            }))}
          />
        }
        controls={
          <UrlFilterMenu
            basePath="/calendar"
            fields={filterFields}
            values={{ project: project ?? '' }}
          />
        }
        primaryLabel="Add event"
        primaryHref="/calendar/events/new"
        filters={
          chips.length > 0 ? (
            <ActiveFilterChips chips={chips} clearHref={clearHref} />
          ) : undefined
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

        <CalendarLegend />
      </div>

      <Suspense fallback={<CalendarGridSkeleton />}>
        <CalendarData
          orgId={orgId}
          view={view}
          window={window}
          project={project}
          today={calendarTodayUtc()}
          projectList={projectList}
          projectsError={projectsResult.error?.message}
        />
      </Suspense>
    </Page>
  )
}

type Props = { searchParams: Promise<CalendarSearchParams> }

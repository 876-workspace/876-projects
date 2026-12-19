import { DEFAULT_CALENDAR_PREFERENCES } from '@876/projects/preferences'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import {
  ActiveFilterChips,
  UrlFilterMenu,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import { ChevronLeft, ChevronRight } from '@/components/ui/icons'
import {
  calendarHref,
  calendarIsoWeek,
  calendarNavHref,
  calendarNowUtcSeconds,
  startOfDayUtc,
  calendarWindowLabel,
  parseCalendarTimestamp,
  parseCalendarView,
  resolveCalendarWindow,
} from '@/features/projects/calendar-range'
import { calendarWallSeconds } from '@/features/projects/calendar-presentation'
import { readCalendarPreferences } from '@/lib/personalization/calendar-preferences'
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
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'

export const metadata: Metadata = { title: 'Calendar' }

const VIEW_LABELS: Record<CalendarView, string> = {
  week: 'Week',
  day: 'Day',
  month: 'Month',
  list: 'List',
}

/**
 * The window is resolved here, from the search params, so the period label and
 * the view switch are part of the first paint; only the entries stream in.
 */
export default async function CalendarPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'calendar', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()

  const [params, projectsResult, personal] = await Promise.all([
    searchParams,
    projects.projects.list(orgId, { limit: 100 }),
    readCalendarPreferences(orgId, userId).catch(() => null),
  ])
  const projectList = projectsResult.data?.data ?? []
  const view = parseCalendarView(params.view)
  const anchor = parseCalendarTimestamp(params.from)
  const project = params.project?.trim() || null
  const settings = personal?.data?.settings ?? DEFAULT_CALENDAR_PREFERENCES
  const nowSeconds = calendarNowUtcSeconds()
  const today = startOfDayUtc(
    calendarWallSeconds(nowSeconds, settings.timeZone)
  )
  const window = resolveCalendarWindow({
    view,
    from: anchor,
    to: parseCalendarTimestamp(params.to),
    now: today,
    weekStart: settings.weekStart,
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
      <PageHeader.Root>
        <PageHeader.Title>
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
        </PageHeader.Title>
        <PageHeader.Actions
          actions={[newAction('calendar', '/calendar/events/new', 'Add event')]}
        />
        <PageHeader.Controls>
          {
            <>
              <div
                role="group"
                aria-label="Calendar navigation"
                className="flex items-center gap-1"
              >
                <Link
                  href={calendarNavHref({
                    view,
                    anchor: window.anchor,
                    project,
                    direction: 'today',
                    weekStart: settings.weekStart,
                  })}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  Today
                </Link>
                <Link
                  href={calendarNavHref({
                    view,
                    anchor: window.anchor,
                    project,
                    direction: 'previous',
                    weekStart: settings.weekStart,
                  })}
                  aria-label="Previous period"
                  className={buttonVariants({
                    variant: 'outline',
                    size: 'icon-sm',
                  })}
                >
                  <ChevronLeft aria-hidden="true" />
                </Link>
                <Link
                  href={calendarNavHref({
                    view,
                    anchor: window.anchor,
                    project,
                    direction: 'next',
                    weekStart: settings.weekStart,
                  })}
                  aria-label="Next period"
                  className={buttonVariants({
                    variant: 'outline',
                    size: 'icon-sm',
                  })}
                >
                  <ChevronRight aria-hidden="true" />
                </Link>
              </div>

              <nav
                aria-label="Calendar view"
                className="ds-segmented hidden sm:inline-flex"
              >
                {CALENDAR_VIEWS.map((option) => (
                  <Link
                    key={option}
                    href={calendarHref({
                      view: option,
                      from: window.anchor,
                      project,
                    })}
                    data-active={option === view}
                    aria-current={option === view ? 'page' : undefined}
                    className="ds-segment"
                  >
                    {VIEW_LABELS[option]}
                  </Link>
                ))}
              </nav>

              <UrlFilterMenu
                basePath="/calendar"
                fields={filterFields}
                values={{ project: project ?? '' }}
              />
            </>
          }
          {chips.length > 0 ? (
            <ActiveFilterChips chips={chips} clearHref={clearHref} />
          ) : undefined}
        </PageHeader.Controls>
      </PageHeader.Root>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="text-fg text-heading font-medium tracking-tight">
            {calendarWindowLabel(view, window, settings)}
          </h2>
          {view === 'week' ? (
            <span className="text-caption text-fg-muted tabular-nums">
              {settings.weekStart === 1
                ? `Week ${calendarIsoWeek(window.anchor)} · `
                : null}
              {settings.timeZone}
            </span>
          ) : (
            <span className="text-caption text-fg-muted">
              {settings.timeZone}
            </span>
          )}
          <Link
            href="/settings/calendar"
            className="text-caption text-fg-muted underline"
          >
            Calendar preferences
          </Link>
        </div>

        <CalendarLegend />
      </div>

      <Suspense fallback={<CalendarGridSkeleton />}>
        <CalendarData
          orgId={orgId}
          userId={userId}
          view={view}
          window={window}
          project={project}
          today={today}
          nowSeconds={nowSeconds}
          settings={settings}
          projectList={projectList}
          projectsError={projectsResult.error?.message}
        />
      </Suspense>
    </Page>
  )
}

type Props = { searchParams: Promise<CalendarSearchParams> }

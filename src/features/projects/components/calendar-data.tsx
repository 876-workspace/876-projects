import type {
  CalendarEntry,
  Project,
  ProjectEvent,
  Reminder,
} from '@876/projects/contracts'
import Link from 'next/link'
import { DEFAULT_CALENDAR_PREFERENCES, type CalendarPreferences } from '@876/projects/preferences'
import { calendarClockText, calendarDateText, calendarOccurrenceKey, projectCalendarEntry } from '@/features/projects/calendar-presentation'
import { DAY_SECONDS } from '@/types/calendar'

import {
  CALENDAR_KIND_LABELS,
  CALENDAR_KIND_STYLES,
  CALENDAR_LEGEND,
  calendarEntriesByDay,
  calendarEntryHref,
  sortCalendarEntries,
} from '@/features/projects/calendar-entries'
import {
  calendarDays,
  calendarNowUtcSeconds,
} from '@/features/projects/calendar-range'
import { loadMemberLabels } from '@/features/projects/member-labels'
import type { CalendarView, ResolvedCalendarWindow } from '@/types/calendar'
import { projects } from '@/lib/clients/projects'
import { Card } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import { Callout } from '@/design-system/data/callout'
import { CalendarTimeGrid } from './calendar-time-grid'

/** Colours are the only key a reader gets for free, so the key is always shown. */
export function CalendarLegend() {
  return (
    <ul
      aria-label="Calendar entry kinds"
      className="flex flex-wrap items-center gap-3"
    >
      {CALENDAR_LEGEND.map((kind) => (
        <li
          key={kind}
          className="text-fg-muted text-caption flex items-center gap-1.5"
        >
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${CALENDAR_KIND_STYLES[kind].dot}`}
          />
          {CALENDAR_KIND_LABELS[kind]}
        </li>
      ))}
    </ul>
  )
}

/** Neutral filler: the toolbar, view switch and label above it stay put. */
export function CalendarGridSkeleton() {
  return (
    <Card className="gap-0 py-0">
      <div className="grid grid-cols-7 gap-2 p-4">
        {Array.from({ length: 35 }, (_, index) => (
          <Skeleton key={index} className="h-16" />
        ))}
      </div>
    </Card>
  )
}

function EntryLink({
  entry,
  projectNames,
  showProject = false,
  settings,
}: {
  entry: CalendarEntry
  projectNames?: Readonly<Record<string, string>>
  showProject?: boolean
  settings: CalendarPreferences
}) {
  const time = entry.allDay ? null : calendarClockText(entry.occurrenceStart, settings)
  const style = CALENDAR_KIND_STYLES[entry.kind]

  return (
    <Link
      href={calendarEntryHref(entry)}
      className={`block truncate rounded-r-md rounded-l-xs border px-2 py-1 text-xs ${style.chip}`}
      title={`${CALENDAR_KIND_LABELS[entry.kind]}: ${entry.title}`}
    >
      {time ? (
        <span className="mr-1.5 font-medium tabular-nums">{time}</span>
      ) : null}
      <span className="text-fg font-medium">{entry.title}</span>
      {showProject && projectNames?.[entry.projectId] ? (
        <span className="text-fg-muted ml-1.5">
          · {projectNames[entry.projectId]}
        </span>
      ) : null}
    </Link>
  )
}

function CalendarListView({
  entries,
  days,
  projectNames,
  settings,
}: {
  entries: readonly CalendarEntry[]
  days: number[]
  projectNames: Readonly<Record<string, string>>
  settings: CalendarPreferences
}) {
  const byDay = calendarEntriesByDay(entries, days)
  const populated = days.filter((day) => (byDay.get(day) ?? []).length > 0)

  if (populated.length === 0)
    return (
      <Card className="p-card">
        <p className="text-fg-muted text-small">Nothing scheduled.</p>
      </Card>
    )

  return (
    <Card className="divide-divider divide-y py-0">
      {populated.map((day) => (
        <section
          key={day}
          aria-label={calendarDateText(day, settings)}
          className="p-card min-w-0"
        >
          <h3 className="text-fg text-small mb-2 font-medium">
            {calendarDateText(day, settings)}
          </h3>
          <ul className="space-y-1.5">
            {(byDay.get(day) ?? []).map((entry) => (
              <li key={calendarOccurrenceKey(entry)}>
                <EntryLink
                  entry={entry}
                  projectNames={projectNames}
                  showProject
                  settings={settings}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Card>
  )
}

/**
 * The calendar itself: entries of every kind that already carries a date, plus
 * events this organization owns. `from`/`to` were resolved on the server before
 * this component was reached, so the window never depends on the browser clock.
 */
export async function CalendarData({
  orgId,
  userId = '',
  view,
  window,
  project,
  today,
  nowSeconds = calendarNowUtcSeconds(),
  projectList: preloadedProjects,
  projectsError,
  settings = DEFAULT_CALENDAR_PREFERENCES,
}: {
  orgId: string
  userId?: string
  view: CalendarView
  window: ResolvedCalendarWindow
  project: string | null
  /** Day-start timestamp the page resolved, so the grid marks one stable day. */
  today: number
  /** Server-resolved unix timestamp in seconds for the current-time line. */
  nowSeconds?: number
  projectList?: readonly Project[]
  projectsError?: string
  settings?: CalendarPreferences
}) {
  const padding = settings.timeZone === 'UTC' ? 0 : DAY_SECONDS
  const [calendarResult, projectsResult, eventsResult, membersResult, remindersResult] =
    await Promise.all([
      projects.calendar.retrieve(orgId, {
        from: Math.max(0, window.from - padding),
        to: window.to + padding,
        ...(project ? { projectId: project } : {}),
      }),
      preloadedProjects
        ? Promise.resolve(null)
        : projects.projects.list(orgId, { limit: 100 }),
      projects.events.list(orgId, project ? { projectId: project } : {}),
      loadMemberLabels(orgId),
      userId ? projects.reminders.list(orgId, userId) : Promise.resolve(null),
    ])

  const projectList = preloadedProjects ?? projectsResult?.data?.data ?? []
  const projectNames: Record<string, string> = {}
  for (const entry of projectList) projectNames[entry.id] = entry.name

  const entries = sortCalendarEntries((calendarResult.data?.entries ?? [])
    .map((entry) => projectCalendarEntry(entry, settings.timeZone)))
  const goalNames: Record<string, string> = {}
  const issueLabels: Record<string, string> = {}
  for (const entry of entries) {
    if (entry.kind === 'goal') goalNames[entry.id] = entry.title
    if (entry.kind === 'work-item')
      issueLabels[entry.id] = entry.issueIdentifier ?? entry.title
  }

  const eventsById: Record<string, ProjectEvent> = {}
  for (const event of eventsResult.data?.data ?? []) eventsById[event.id] = event

  const remindersByEventId: Record<string, Reminder[]> = {}
  for (const reminder of remindersResult?.data?.data ?? []) {
    if (!reminder.eventId) continue
    const list = remindersByEventId[reminder.eventId] ?? []
    list.push(reminder)
    remindersByEventId[reminder.eventId] = list
  }

  const days = calendarDays(window)
  const loadErrorMessage =
    calendarResult.error?.message ??
    projectsResult?.error?.message ??
    projectsError

  return (
    <div className="space-y-4">
      {loadErrorMessage ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some calendar entries could not be loaded"
        >
          {loadErrorMessage}
        </Callout>
      ) : null}

      {view === 'list' ? (
        <CalendarListView
          entries={entries}
          days={days}
          settings={settings}
          projectNames={projectNames}
        />
      ) : (
        <CalendarTimeGrid
          view={view}
          days={days}
          entries={entries}
          eventsById={eventsById}
          remindersByEventId={remindersByEventId}
          projectNames={projectNames}
          goalNames={goalNames}
          issueLabels={issueLabels}
          memberNames={membersResult.labels}
          currentUserId={userId}
          today={today}
          nowSeconds={nowSeconds}
          settings={settings}
          anchorMonth={window.anchor}
        />
      )}
    </div>
  )
}

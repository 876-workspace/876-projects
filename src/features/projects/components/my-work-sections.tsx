import { formatDate, formatDateTime } from '@876/projects/shared/core/lib/timestamps'
import type {
  DueReminder,
  MyWorkIssue,
  ProjectEvent,
} from '@876/projects/contracts'
import Link from 'next/link'

import { formatReminderTiming } from '@/features/projects/reminder-timing'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import type { MyWorkResult } from '@/types/issues'

/** The page shares one aggregate request across its three section boundaries. */
export function loadMyWork(
  orgId: string,
  userId: string
): Promise<MyWorkResult> {
  return projects.myWork.retrieve(orgId, userId)
}

export function MyWorkSectionSkeleton() {
  return (
    <div className="space-y-2.5" aria-label="Loading section">
      <ProjectsSkeleton className="h-9 w-full" />
      <ProjectsSkeleton className="h-9 w-full" />
      <ProjectsSkeleton className="h-9 w-2/3" />
    </div>
  )
}

/** A short statement of what is missing — no paragraph to read. */
function EmptySection({ title }: { title: string }) {
  return <p className="text-fg-muted text-small py-6">{title}</p>
}

function SectionError({ error }: { error: { message: string } }) {
  return (
    <ProjectsNotice
      title="This section could not be loaded"
      description={error.message}
    />
  )
}

export async function MyWorkIssues({
  myWork,
}: {
  myWork: Promise<MyWorkResult>
}) {
  const result = await myWork
  if (result.error) return <SectionError error={result.error} />

  const issues: MyWorkIssue[] = result.data.assignedIssues
  if (issues.length === 0)
    return <EmptySection title="No assigned work items" />

  return (
    <ul aria-label="Assigned work items" className="divide-line divide-y">
      {issues.map((issue) => (
        <li
          key={issue.id}
          className="text-small flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5"
        >
          <Link
            href={`/issues/${encodeURIComponent(issue.identifier)}`}
            className="focus-visible:outline-info text-caption shrink-0 rounded-sm font-mono hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {issue.identifier}
          </Link>
          <span className="text-fg min-w-0 flex-1 truncate">{issue.title}</span>
          <span className="text-fg-muted text-caption shrink-0">
            {issue.dueDate === null
              ? issue.status
              : `Due ${formatDate(issue.dueDate)}`}
          </span>
        </li>
      ))}
    </ul>
  )
}

export async function MyWorkEvents({
  myWork,
}: {
  myWork: Promise<MyWorkResult>
}) {
  const result = await myWork
  if (result.error) return <SectionError error={result.error} />

  const events: ProjectEvent[] = result.data.upcomingEvents
  if (result.data.sectionErrors?.upcomingEvents)
    return <SectionError error={result.data.sectionErrors.upcomingEvents} />
  if (events.length === 0) return <EmptySection title="No upcoming events" />

  return (
    <ul aria-label="Upcoming events" className="divide-line divide-y">
      {events.map((event) => (
        <li
          key={event.id}
          className="text-small flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5"
        >
          <Link
            href={`/calendar/events/${encodeURIComponent(event.id)}`}
            className="focus-visible:outline-info text-fg min-w-0 flex-1 truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {event.title}
          </Link>
          <span className="text-fg-muted text-caption shrink-0">
            {event.allDay
              ? formatDate(event.startsAt)
              : formatDateTime(event.startsAt)}
          </span>
        </li>
      ))}
    </ul>
  )
}

export async function MyWorkReminders({
  myWork,
}: {
  myWork: Promise<MyWorkResult>
}) {
  const result = await myWork
  if (result.error) return <SectionError error={result.error} />

  const reminders: DueReminder[] = result.data.dueReminders
  if (result.data.sectionErrors?.dueReminders)
    return <SectionError error={result.data.sectionErrors.dueReminders} />
  if (reminders.length === 0) return <EmptySection title="No reminders due" />

  return (
    <ul aria-label="Reminders due" className="divide-line divide-y">
      {reminders.map((reminder) => (
        <li key={reminder.id} className="text-small space-y-0.5 py-1.5">
          <p className="text-fg">{formatReminderTiming(reminder)}</p>
          <p className="text-fg-muted text-caption">
            {formatDateTime(reminder.dueAt)}
          </p>
        </li>
      ))}
    </ul>
  )
}

import {
  formatDate,
  formatDateTime,
} from '@876/projects/shared/core/lib/timestamps'
import type {
  DueReminder,
  MyWorkAgentIssue,
  MyWorkIssue,
  ProjectEvent,
} from '@876/projects/contracts'
import Link from 'next/link'
import type * as React from 'react'

import { formatReminderTiming } from '@/features/projects/reminder-timing'
import { issuesHref } from '@/features/projects/issues/issue-links'
import { projects } from '@/lib/clients/projects'
import {
  headlineMetric,
  type HeadlineMetrics,
} from '@/features/projects/headline-metrics'
import { HeadlineTile, countTileProps } from './headline-tile'
import { NextIssuesTile, type NextIssuesState } from './next-issues-tile'
import { InsightGrid } from '@/design-system/insights'

import type { MyWorkResult, MyWorkScheduleResult } from '@/types/issues'
import { Skeleton } from '@/design-system/data/skeleton'
import { Callout } from '@/design-system/data/callout'
import { Badge } from '@/design-system/primitives/badge'

/** The page shares one aggregate request across its section boundaries. */
export function loadMyWork(
  orgId: string,
  userId: string
): Promise<MyWorkResult> {
  return projects.myWork.retrieve(orgId, userId)
}

/**
 * Events and reminders come from another service, so their sections wait on a
 * request of their own and hold their skeleton until it answers.
 */
export function loadMyWorkSchedule(
  orgId: string,
  userId: string
): Promise<MyWorkScheduleResult> {
  return projects.myWork.retrieveSchedule(orgId, userId)
}

export function MyWorkSectionSkeleton() {
  return (
    <div className="space-y-2.5" aria-label="Loading section">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-2/3" />
    </div>
  )
}

/** A short statement of what is missing — no paragraph to read. */
function EmptySection({ title }: { title: string }) {
  return <p className="text-fg-muted text-small">{title}</p>
}

/** A section heading with its content; an empty section is the heading plus one line. */
export function MyWorkSection({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="text-heading text-fg font-medium">{title}</h2>
      {children}
    </section>
  )
}

function SectionError({ error }: { error: { message: string } }) {
  return (
    <Callout
      tone="negative"
      role="alert"
      label="This section could not be loaded"
    >
      {error.message}
    </Callout>
  )
}

/** A turned-off module is not an empty list: say which module is off. */
const MODULE_OFF_MESSAGE = {
  Issues: 'Issues are turned off for this organization.',
  Calendar: 'Calendar is turned off for this organization.',
  Goals: 'Goals are turned off for this organization.',
} as const

function ModuleOff({ module }: { module: keyof typeof MODULE_OFF_MESSAGE }) {
  return (
    <p className="text-fg-muted text-small">{MODULE_OFF_MESSAGE[module]}</p>
  )
}

const STATUS_CATEGORY_LABEL: Record<MyWorkIssue['statusCategory'], string> = {
  backlog: 'Backlog',
  unstarted: 'Not started',
  started: 'In progress',
}

const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

const EXECUTION_STATUS_LABEL: Record<string, string> = {
  running: 'Running',
  queued: 'Queued',
}

function priorityTone(priority: string): 'negative' | 'warning' | 'neutral' {
  if (priority === 'urgent') return 'negative'
  if (priority === 'high') return 'warning'
  return 'neutral'
}

type IssueSectionKey = 'assigned' | 'agentWork' | 'teamIssues'

const ISSUE_SECTIONS: Record<
  IssueSectionKey,
  { label: string; empty: string; href: string }
> = {
  assigned: {
    label: 'Assigned work items',
    empty: 'Nothing assigned to you',
    href: issuesHref('mine'),
  },
  teamIssues: {
    label: 'Issues belonging to your teams',
    empty: 'No open Issues for your teams',
    href: '/issues',
  },
  agentWork: {
    label: 'Work items your agents are working on',
    empty: 'None of your agents are working on an Issue right now',
    href: '/runs',
  },
}

function IssueRow({ issue }: { issue: MyWorkIssue | MyWorkAgentIssue }) {
  const execution = 'execution' in issue ? issue.execution : null
  return (
    <li className="text-small flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 sm:min-h-9">
      <Link
        href={`/issues/${encodeURIComponent(issue.identifier)}`}
        className="focus-visible:outline-info text-caption shrink-0 rounded-sm font-mono hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {issue.identifier}
      </Link>
      <span className="text-fg min-w-0 flex-1 truncate">{issue.title}</span>
      {issue.projectKey ? (
        <span className="text-fg-muted text-caption shrink-0 font-mono">
          {issue.projectKey}
        </span>
      ) : null}
      {PRIORITY_LABEL[issue.priority] ? (
        <Badge variant="dot" tone={priorityTone(issue.priority)}>
          {PRIORITY_LABEL[issue.priority]}
        </Badge>
      ) : null}
      {execution ? (
        <Badge variant="pill" tone="info">
          {EXECUTION_STATUS_LABEL[execution.status] ?? execution.status}
        </Badge>
      ) : null}
      <span className="text-fg-muted text-caption shrink-0">
        {issue.dueDate === null
          ? STATUS_CATEGORY_LABEL[issue.statusCategory]
          : `Due ${formatDate(issue.dueDate)}`}
      </span>
    </li>
  )
}

async function MyWorkIssueList({
  myWork,
  section,
}: {
  myWork: Promise<MyWorkResult>
  section: IssueSectionKey
}) {
  const result = await myWork
  if (result.error) return <SectionError error={result.error} />
  if (!result.data.modules.issues) return <ModuleOff module="Issues" />
  const failure = result.data.sectionErrors[section]
  if (failure) return <SectionError error={failure} />

  const config = ISSUE_SECTIONS[section]
  const { items, totalCount } = result.data[section] ?? { items: [], totalCount: 0 }
  if (items.length === 0) return <EmptySection title={config.empty} />

  return (
    <div>
      <ul aria-label={config.label} className="divide-line divide-y">
        {items.map((issue) => (
          <IssueRow key={issue.id} issue={issue} />
        ))}
      </ul>
      {totalCount > items.length ? (
        <p className="text-fg-muted text-caption border-line flex items-center justify-between gap-2 border-t px-0 pt-2">
          <span>
            Showing {items.length} of {totalCount}
          </span>
          <Link
            href={config.href}
            className="focus-visible:outline-info text-fg rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            View all
          </Link>
        </p>
      ) : null}
    </div>
  )
}

export async function MyWorkAssigned({
  myWork,
}: {
  myWork: Promise<MyWorkResult>
}) {
  return MyWorkIssueList({ myWork, section: 'assigned' })
}

export async function MyWorkAgentWork({
  myWork,
}: {
  myWork: Promise<MyWorkResult>
}) {
  return MyWorkIssueList({ myWork, section: 'agentWork' })
}

export async function MyWorkTeamIssues({ myWork }: { myWork: Promise<MyWorkResult> }) {
  return MyWorkIssueList({ myWork, section: 'teamIssues' })
}

export async function MyWorkGoals({ myWork }: { myWork: Promise<MyWorkResult> }) {
  const result = await myWork
  if (result.error) return <SectionError error={result.error} />
  if (result.data.modules.goals === false) return <ModuleOff module="Goals" />
  const section = result.data.assignedGoals
  if (result.data.sectionErrors.assignedGoals)
    return <SectionError error={result.data.sectionErrors.assignedGoals} />
  if (!section?.items.length) return <EmptySection title="No open Goals for you or your teams" />
  const assignment = { personal: 'You', team: 'Your team', both: 'You and your team' } as const
  return (
    <div>
      <ul aria-label="Assigned Goals" className="divide-line divide-y">
        {section.items.map((goal) => (
          <li key={goal.id} className="text-small flex flex-wrap items-center gap-2 py-2">
            <Link className="text-fg min-w-0 flex-1 hover:underline" href={`/goals/${encodeURIComponent(goal.id)}`}>
              {goal.name}
            </Link>
            <span className="text-fg-muted text-caption">{assignment[goal.assignment]}</span>
            {goal.targetDate !== null ? <span className="text-fg-muted text-caption">{formatDate(goal.targetDate)}</span> : null}
          </li>
        ))}
      </ul>
      {section.hasMore ? (
        <p className="text-caption text-fg-muted">
          Showing {section.items.length} of {section.totalCount} · <Link href="/goals" className="hover:underline">Browse Goals</Link>
        </p>
      ) : null}
    </div>
  )
}

export async function MyWorkEvents({
  schedule,
}: {
  schedule: Promise<MyWorkScheduleResult>
}) {
  const result = await schedule
  if (result.error) return <SectionError error={result.error} />

  if (!result.data.modules.calendar) return <ModuleOff module="Calendar" />
  const events: ProjectEvent[] = result.data.upcomingEvents
  if (result.data.sectionErrors.upcomingEvents)
    return <SectionError error={result.data.sectionErrors.upcomingEvents} />
  if (events.length === 0) return <EmptySection title="No upcoming events" />

  return (
    <ul aria-label="Upcoming events" className="divide-line divide-y">
      {events.map((event) => (
        <li
          key={event.id}
          className="text-small flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 sm:min-h-9"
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
  schedule,
}: {
  schedule: Promise<MyWorkScheduleResult>
}) {
  const result = await schedule
  if (result.error) return <SectionError error={result.error} />

  if (!result.data.modules.calendar) return <ModuleOff module="Calendar" />
  const reminders: DueReminder[] = result.data.dueReminders
  if (result.data.sectionErrors.dueReminders)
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

export async function MyWorkNextIssues({
  suggestions,
}: {
  suggestions: Promise<NextIssuesState>
}) {
  return <NextIssuesTile state={await suggestions} />
}

/** Headline tiles. Counts come from the section totals; the other two read metrics. */
export async function MyWorkHeadline({
  myWork,
  metrics,
}: {
  myWork: Promise<MyWorkResult>
  metrics: Promise<HeadlineMetrics>
}) {
  const [result, user] = await Promise.all([myWork, metrics])
  const sectionTile = (
    section: 'assigned' | 'agentWork'
  ): Pick<React.ComponentProps<typeof HeadlineTile>, 'state' | 'value'> => {
    if (result.error)
      return { state: { kind: 'error', message: result.error.message } }
    if (!result.data.modules.issues)
      return {
        state: {
          kind: 'unavailable',
          reason: MODULE_OFF_MESSAGE.Issues,
        },
      }
    const failure = result.data.sectionErrors[section]
    if (failure) return { state: { kind: 'error', message: failure.message } }
    return {
      state: { kind: 'ready' },
      value: String(result.data[section].totalCount),
    }
  }
  const overdue = countTileProps(
    headlineMetric(user, 'issues-overdue'),
    'overdue work'
  )
  return (
    <InsightGrid className="grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 [&>[data-size=standard]]:col-span-1">
      <HeadlineTile
        title="Assigned"
        {...sectionTile('assigned')}
        href={issuesHref('mine')}
      />
      <HeadlineTile
        title="In progress"
        {...countTileProps(
          headlineMetric(user, 'issues-in-progress'),
          'work in progress'
        )}
        href={issuesHref('mine')}
      />
      <HeadlineTile
        title="Overdue"
        {...overdue}
        tone={
          overdue.state.kind === 'ready' && overdue.value !== '0'
            ? 'negative'
            : undefined
        }
        href={issuesHref('mine')}
      />
      <HeadlineTile title="Agents working" {...sectionTile('agentWork')} />
    </InsightGrid>
  )
}

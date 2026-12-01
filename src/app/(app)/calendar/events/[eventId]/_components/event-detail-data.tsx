import {
  formatDate,
  formatDateTime,
} from '@876/projects/shared/core/lib/timestamps'
import type { ProjectEvent } from '@876/projects/contracts'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { EventActions } from '@/features/projects/components/event-actions'
import { EventAttendeesPanel } from '@/features/projects/components/event-attendees-panel'
import { RemindersData } from '@/features/projects/components/reminders-data'
import { describeRecurrence } from '@/features/projects/event-input'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { Calendar } from '@/components/ui/icons'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { Badge } from '@/design-system/primitives/badge'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

function eventWindow(event: ProjectEvent) {
  const start = event.allDay
    ? formatDate(event.startsAt)
    : formatDateTime(event.startsAt)

  if (event.endsAt === null) return start
  if (event.allDay && formatDate(event.startsAt) === formatDate(event.endsAt))
    return `${formatDate(event.startsAt)} (all day)`

  return `${start} → ${formatDateTime(event.endsAt)}`
}

const linkClass =
  'focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'

export async function EventDetailData({
  orgId,
  userId,
  eventId,
}: {
  orgId: string
  userId: string
  eventId: string
}) {
  const [eventResult, membersResult] = await Promise.all([
    projects.events.retrieve(orgId, eventId),
    loadMemberLabels(orgId),
  ])

  if (eventResult.error?.code === 'projects/event-not-found') notFound()
  if (eventResult.error || !eventResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The event could not be loaded"
      >
        {eventResult.error?.message ?? 'The event could not be loaded.'}
      </Callout>
    )

  const event = eventResult.data
  const [goalResult, issueResult, projectResult] = await Promise.all([
    event.goalId
      ? projects.goals.retrieve(orgId, event.goalId)
      : Promise.resolve(null),
    event.issueId
      ? projects.issues.retrieve(orgId, event.issueId)
      : Promise.resolve(null),
    projects.projects.retrieve(orgId, event.projectId),
  ])

  const linkError =
    goalResult?.error ?? issueResult?.error ?? projectResult.error ?? null
  const loadError = membersResult.error ?? linkError
  const recurrence = describeRecurrence(event.recurrence)

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some event details could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}

      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="blue" variant="solid" size="xl">
            <Calendar aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <>
            <Link href="/calendar" className="hover:text-fg">
              Calendar
            </Link>
            {' / '}
            {event.kind === 'meeting' ? 'Meeting' : 'Event'}
          </>
        }
        title={event.title}
        status={
          <Badge tone="info">
            {event.kind === 'meeting' ? 'Meeting' : 'Event'}
          </Badge>
        }
        description={eventWindow(event)}
        actions={<EventActions eventId={event.id} />}
      />

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          {event.description ? (
            <p className="text-fg text-small max-w-3xl leading-relaxed whitespace-pre-wrap">
              {event.description}
            </p>
          ) : null}

          <EventAttendeesPanel
            eventId={event.id}
            attendees={event.attendees}
            currentUserId={userId}
            memberNames={membersResult.labels}
          />

          <Suspense fallback={<Skeleton className="h-40 w-full" />}>
            <RemindersData
              orgId={orgId}
              userId={userId}
              target={{ eventId: event.id }}
              base="the start"
            />
          </Suspense>
        </div>

        <section aria-label="Event details">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Details
              </CardTitle>
            </CardHeader>
            <CardContent>
              <FactList>
                <FactRow
                  label="Project"
                  value={
                    <Link
                      href={`/projects/${encodeURIComponent(event.projectId)}`}
                      className={linkClass}
                    >
                      {projectResult.data?.name ?? event.projectId}
                    </Link>
                  }
                />
                {goalResult?.data ? (
                  <FactRow
                    label="Goal"
                    value={
                      <Link
                        href={`/goals/${encodeURIComponent(goalResult.data.id)}`}
                        className={linkClass}
                      >
                        {goalResult.data.name}
                      </Link>
                    }
                  />
                ) : null}
                {issueResult?.data ? (
                  <FactRow
                    label="Work item"
                    value={
                      <Link
                        href={`/issues/${encodeURIComponent(issueResult.data.identifier)}`}
                        className={linkClass}
                      >
                        {issueResult.data.identifier}
                      </Link>
                    }
                  />
                ) : null}
                {event.location ? (
                  <FactRow label="Location" value={event.location} />
                ) : null}
                {event.meetingUrl ? (
                  <FactRow
                    label="Meeting link"
                    value={
                      <a
                        href={event.meetingUrl}
                        className={`${linkClass} break-all`}
                      >
                        Join meeting
                      </a>
                    }
                  />
                ) : null}
                {recurrence ? (
                  <FactRow label="Repeats" value={recurrence} />
                ) : null}
              </FactList>
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  )
}

import { formatDate, formatDateTime } from '@876/core/timestamps'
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
import { FactRail, FactRow } from '@/design-system/layout/detail-fact-rail'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
      <ProjectsNotice
        title="The event could not be loaded"
        description={
          eventResult.error?.message ?? 'The event could not be loaded.'
        }
      />
    )

  const event = eventResult.data
  const [milestoneResult, issueResult, projectResult] = await Promise.all([
    event.milestoneId
      ? projects.milestones.retrieve(orgId, event.milestoneId)
      : Promise.resolve(null),
    event.issueId
      ? projects.issues.retrieve(orgId, event.issueId)
      : Promise.resolve(null),
    projects.projects.retrieve(orgId, event.projectId),
  ])

  const linkError =
    milestoneResult?.error ?? issueResult?.error ?? projectResult.error ?? null
  const loadError = membersResult.error ?? linkError
  const recurrence = describeRecurrence(event.recurrence)

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <ProjectsNotice
          title="Some event details could not be loaded"
          description={loadError.message}
        />
      ) : null}

      <header>
        <p className="projects-eyebrow">
          <Link href="/calendar" className="hover:text-fg">
            Calendar
          </Link>
          {' / '}
          {event.kind === 'meeting' ? 'Meeting' : 'Event'}
        </p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-[1_1_24rem]">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="projects-page-title">{event.title}</h1>
              <StatusDot tone="info">
                {event.kind === 'meeting' ? 'Meeting' : 'Event'}
              </StatusDot>
            </div>
            <p className="projects-page-description mt-1.5">
              {eventWindow(event)}
            </p>
          </div>
          <div className="shrink-0">
            <EventActions eventId={event.id} />
          </div>
        </div>
      </header>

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

          <Suspense fallback={<ProjectsSkeleton className="h-40 w-full" />}>
            <RemindersData
              orgId={orgId}
              userId={userId}
              target={{ eventId: event.id }}
              base="the start"
            />
          </Suspense>
        </div>

        <section aria-label="Event details">
          <ProjectsCard>
            <ProjectsSectionHeading title="Details" />
            <FactRail>
              <dl>
                <FactRow label="Project">
                  <Link
                    href={`/projects/${encodeURIComponent(event.projectId)}`}
                    className={linkClass}
                  >
                    {projectResult.data?.name ?? event.projectId}
                  </Link>
                </FactRow>
                {milestoneResult?.data ? (
                  <FactRow label="Milestone">
                    <Link
                      href={`/milestones/${encodeURIComponent(milestoneResult.data.id)}`}
                      className={linkClass}
                    >
                      {milestoneResult.data.name}
                    </Link>
                  </FactRow>
                ) : null}
                {issueResult?.data ? (
                  <FactRow label="Work item">
                    <Link
                      href={`/issues/${encodeURIComponent(issueResult.data.identifier)}`}
                      className={linkClass}
                    >
                      {issueResult.data.identifier}
                    </Link>
                  </FactRow>
                ) : null}
                {event.location ? (
                  <FactRow label="Location">{event.location}</FactRow>
                ) : null}
                {event.meetingUrl ? (
                  <FactRow label="Meeting link">
                    <a
                      href={event.meetingUrl}
                      className={`${linkClass} break-all`}
                    >
                      Join meeting
                    </a>
                  </FactRow>
                ) : null}
                {recurrence ? (
                  <FactRow label="Repeats">{recurrence}</FactRow>
                ) : null}
              </dl>
            </FactRail>
          </ProjectsCard>
        </section>
      </div>
    </div>
  )
}

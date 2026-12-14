import { recordDisplayName } from '@/lib/records/display-name'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { calendarNowUtcSeconds } from '@/features/projects/calendar-range'
import { EventDetailWorkspace } from '@/features/projects/components/event-detail-workspace'
import { buildEventLinkedRecords } from '@/features/projects/components/event-summary-helpers'
import { RemindersPanel } from '@/features/projects/components/reminders-panel'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { remindersForTarget } from '@/features/projects/reminder-timing'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'

async function EventRemindersContent({
  orgId,
  userId,
  eventId,
}: {
  orgId: string
  userId: string
  eventId: string
}) {
  const result = await projects.reminders.list(orgId, userId)
  const target = { eventId }
  const reminders = remindersForTarget(result.data?.data ?? [], target)

  return (
    <RemindersPanel
      target={target}
      reminders={reminders}
      base="the start"
      loadError={result.error}
    />
  )
}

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
  const projectName = recordDisplayName(projectResult.data?.name, 'Project unavailable', event.projectId)
  const goalName = goalResult?.data?.name ?? null
  const issueIdentifier = issueResult?.data?.identifier ?? null
  const linkedRecords = buildEventLinkedRecords({
    projectId: event.projectId,
    projectName,
    goalId: event.goalId,
    goalName,
    issueId: event.issueId,
    issueIdentifier,
  })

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

      <EventDetailWorkspace
        event={event}
        linkedRecords={linkedRecords}
        memberNames={membersResult.labels}
        currentUserId={userId}
        nowSeconds={calendarNowUtcSeconds()}
        projectName={projectName}
        goalName={goalName}
        issueIdentifier={issueIdentifier}
        remindersSlot={
          <Suspense fallback={<Skeleton className="h-24 w-full" />}>
            <EventRemindersContent
              orgId={orgId}
              userId={userId}
              eventId={event.id}
            />
          </Suspense>
        }
      />
    </div>
  )
}

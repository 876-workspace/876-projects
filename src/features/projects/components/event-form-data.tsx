import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { listProjectGoals } from '@/lib/work-structure-data'
import { EventForm } from './event-form.js'
import type { EventFormOptions } from '@/types/events'
import { Callout } from '@/design-system/data/callout'

async function loadEventFormOptions(orgId: string): Promise<{
  options: EventFormOptions
  error: { code?: string; message: string } | null
}> {
  const [projectList, issueList, members] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    projects.issues.list(orgId, { limit: 100, order: 'updated' }),
    loadMemberLabels(orgId),
  ])
  const projectItems = projectList.data?.data ?? []
  const goalResults = await listProjectGoals(orgId, projectItems)
  const error =
    [
      projectList.error,
      issueList.error,
      members.error,
      ...goalResults.map((result) => result.error),
    ].find(Boolean) ?? null

  return {
    error,
    options: {
      projects: projectItems,
      goals: goalResults.flatMap((result) => result.data?.data ?? []),
      workItems: (issueList.data?.data ?? []).map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
      })),
      members: Object.entries(members.labels).map(([userId, name]) => ({
        userId,
        name,
      })),
    },
  }
}

export async function NewEventData({ orgId }: { orgId: string }) {
  const { options, error } = await loadEventFormOptions(orgId)

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some event options could not be loaded"
        >
          {error.message}
        </Callout>
      ) : null}
      <EventForm mode="create" options={options} />
    </div>
  )
}

export async function EditEventData({
  orgId,
  eventId,
}: {
  orgId: string
  eventId: string
}) {
  const eventResult = await projects.events.retrieve(orgId, eventId)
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

  const { options, error } = await loadEventFormOptions(orgId)

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some event options could not be loaded"
        >
          {error.message}
        </Callout>
      ) : null}
      <EventForm mode="edit" event={eventResult.data} options={options} />
    </div>
  )
}

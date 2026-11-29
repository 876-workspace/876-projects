import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditEventData } from '@/features/projects/components/event-form-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Edit event' }

type Props = { params: Promise<{ eventId: string }> }

export default async function EditEventPage({ params }: Props) {
  await requireAppAccess({ module: 'calendar', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="projects-page">
      <ProjectsPageHeader eyebrow="Calendar" title="Edit event" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 w-full" />}>
        <EditEventDataFromParams orgId={orgId} params={params} />
      </Suspense>
    </div>
  )
}

async function EditEventDataFromParams({
  orgId,
  params,
}: {
  orgId: string
  params: Props['params']
}) {
  const { eventId } = await params
  return <EditEventData orgId={orgId} eventId={decodeURIComponent(eventId)} />
}

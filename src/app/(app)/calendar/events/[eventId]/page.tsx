import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { EventDetailData } from './_components/event-detail-data.js'

export const metadata: Metadata = { title: 'Event' }

type Props = { params: Promise<{ eventId: string }> }

export default async function EventDetailPage({ params }: Props) {
  await requireAppAccess({ module: 'calendar', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()

  return (
    <div className="projects-page">
      <Suspense fallback={<ProjectsSkeleton className="h-64 w-full" />}>
        <EventDetailDataFromParams
          orgId={orgId}
          userId={userId}
          params={params}
        />
      </Suspense>
    </div>
  )
}

async function EventDetailDataFromParams({
  orgId,
  userId,
  params,
}: {
  orgId: string
  userId: string
  params: Props['params']
}) {
  const { eventId } = await params
  return (
    <EventDetailData
      orgId={orgId}
      userId={userId}
      eventId={decodeURIComponent(eventId)}
    />
  )
}

import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { EventDetailData } from './_components/event-detail-data.js'
import { Page } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Event' }

type Props = { params: Promise<{ eventId: string }> }

export default async function EventDetailPage({ params }: Props) {
  await requireAppAccess({ module: 'calendar', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()

  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <EventDetailDataFromParams
          orgId={orgId}
          userId={userId}
          params={params}
        />
      </Suspense>
    </Page>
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

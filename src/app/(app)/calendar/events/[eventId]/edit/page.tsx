import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditEventData } from '@/features/projects/components/event-form-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Edit event' }

type Props = { params: Promise<{ eventId: string }> }

export default async function EditEventPage({ params }: Props) {
  await requireAppAccess({ module: 'calendar', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/calendar" label="Calendar" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Calendar
        </p>
        <PageTitle>Edit event</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EditEventDataFromParams orgId={orgId} params={params} />
      </Suspense>
    </Page>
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

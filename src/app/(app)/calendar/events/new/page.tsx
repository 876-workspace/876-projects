import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewEventData } from '@/features/projects/components/event-form-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New event' }

export default async function NewEventPage() {
  await requireAppAccess({ module: 'calendar', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/calendar" label="Calendar" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          Calendar
        </p>
        <PageTitle>New event</PageTitle>
        <PageDescription>Schedule a new event or meeting.</PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <NewEventData orgId={orgId} />
      </Suspense>
    </Page>
  )
}

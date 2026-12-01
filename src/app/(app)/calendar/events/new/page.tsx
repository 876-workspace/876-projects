import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewEventData } from '@/features/projects/components/event-form-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New event' }

export default async function NewEventPage() {
  await requireAppAccess({ module: 'calendar', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow="Calendar"
        title="New event"
        description="Schedule a new event or meeting."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <NewEventData orgId={orgId} />
      </Suspense>
    </div>
  )
}

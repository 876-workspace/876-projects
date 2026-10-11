import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  loadMyWork,
  MyWorkEvents,
  MyWorkIssues,
  MyWorkReminders,
  MyWorkSectionSkeleton,
} from '@/features/projects/components/my-work-sections'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

export const metadata: Metadata = { title: 'My Work' }

export default async function MyWorkPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const myWork = loadMyWork(orgId, userId)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="My Work"
        description="Everything assigned to you, due soon, or waiting on a reminder."
      />
      <div className="mt-4 grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <ProjectsCard className="lg:col-span-7">
          <h2 className="text-fg mb-2 text-[13.5px] font-medium">
            Assigned to me
          </h2>
          <Suspense fallback={<MyWorkSectionSkeleton />}>
            <MyWorkIssues myWork={myWork} />
          </Suspense>
        </ProjectsCard>
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
          <ProjectsCard>
            <h2 className="text-fg mb-2 text-[13.5px] font-medium">
              Upcoming events
            </h2>
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkEvents myWork={myWork} />
            </Suspense>
          </ProjectsCard>
          <ProjectsCard>
            <h2 className="text-fg mb-2 text-[13.5px] font-medium">
              Reminders
            </h2>
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkReminders myWork={myWork} />
            </Suspense>
          </ProjectsCard>
        </div>
      </div>
    </div>
  )
}

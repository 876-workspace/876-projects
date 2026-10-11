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
      <div className="mt-5 grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0">
          <h2 className="text-fg border-line text-body mb-2 border-b pb-3 font-medium">
            Assigned to me
          </h2>
          <Suspense fallback={<MyWorkSectionSkeleton />}>
            <MyWorkIssues myWork={myWork} />
          </Suspense>
        </section>
        <div className="flex min-w-0 flex-col gap-5">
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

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
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'

export const metadata: Metadata = { title: 'My Work' }

export default async function MyWorkPage() {
  await requireAppAccess({ anyPermission: ['projects.view', 'issues.view', 'delivery.view'] })
  const { orgId, userId } = await requireProjectsContext()
  const myWork = loadMyWork(orgId, userId)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="My Work"
        description="Everything assigned to you, due soon, or waiting on a reminder."
      />
      <div className="mt-5 grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <ProjectsTableCard title="Assigned to me">
          <Suspense fallback={<MyWorkSectionSkeleton />}>
            <MyWorkIssues myWork={myWork} />
          </Suspense>
        </ProjectsTableCard>
        <div className="flex min-w-0 flex-col gap-5">
          <ProjectsCard>
            <ProjectsSectionHeading title="Upcoming events" />
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkEvents myWork={myWork} />
            </Suspense>
          </ProjectsCard>
          <ProjectsCard>
            <ProjectsSectionHeading title="Reminders" />
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkReminders myWork={myWork} />
            </Suspense>
          </ProjectsCard>
        </div>
      </div>
    </div>
  )
}

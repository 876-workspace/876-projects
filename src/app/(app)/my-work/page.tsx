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
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

export const metadata: Metadata = { title: 'My Work' }

export default async function MyWorkPage() {
  await requireAppAccess({
    anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
  })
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
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Upcoming events
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<MyWorkSectionSkeleton />}>
                <MyWorkEvents myWork={myWork} />
              </Suspense>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Reminders
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Suspense fallback={<MyWorkSectionSkeleton />}>
                <MyWorkReminders myWork={myWork} />
              </Suspense>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

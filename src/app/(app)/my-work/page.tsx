import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  loadMyWork,
  loadMyWorkSchedule,
  MyWorkEvents,
  MyWorkHeadline,
  MyWorkSection,
  MyWorkAgentWork,
  MyWorkAssigned,
  MyWorkTeamIssues,
  MyWorkGoals,
  MyWorkNextIssues,
  MyWorkReminders,
  MyWorkSectionSkeleton,
} from '@/features/projects/components/my-work-sections'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { loadHeadlineMetrics } from '@/features/projects/load-headline-metrics'
import { loadNextIssues } from '@/features/projects/load-next-issues'
import { NextIssuesTile } from '@/features/projects/components/next-issues-tile'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'My Work' }

export default async function MyWorkPage() {
  await requireAppAccess({
    anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
  })
  const { orgId, userId } = await requireProjectsContext()
  const myWork = loadMyWork(orgId, userId)
  const schedule = loadMyWorkSchedule(orgId, userId)
  const metrics = loadHeadlineMetrics(orgId, {
    scope: { type: 'user', id: userId },
    metrics: [{ key: 'issues-in-progress' }, { key: 'issues-overdue' }],
  })

  const suggestions = loadNextIssues(orgId, { scope: 'user', id: userId })

  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>My Work</PageTitle>
          <p className="sr-only">
            Everything assigned to you, being worked on by your agents, or
            waiting on a reminder.
          </p>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense fallback={<MyWorkSectionSkeleton />}>
        <MyWorkHeadline myWork={myWork} metrics={metrics} />
      </Suspense>
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Suspense fallback={<NextIssuesTile state={{ status: 'loading' }} />}>
            <MyWorkNextIssues suggestions={suggestions} />
          </Suspense>
          <MyWorkSection title="Assigned to me">
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkAssigned myWork={myWork} />
            </Suspense>
          </MyWorkSection>
          <MyWorkSection title="My teams’ Issues">
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkTeamIssues myWork={myWork} />
            </Suspense>
          </MyWorkSection>
          <MyWorkSection title="Assigned Goals">
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkGoals myWork={myWork} />
            </Suspense>
          </MyWorkSection>
          <MyWorkSection title="My agents' work">
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkAgentWork myWork={myWork} />
            </Suspense>
          </MyWorkSection>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <MyWorkSection title="Upcoming events">
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkEvents schedule={schedule} />
            </Suspense>
          </MyWorkSection>
          <MyWorkSection title="Reminders">
            <Suspense fallback={<MyWorkSectionSkeleton />}>
              <MyWorkReminders schedule={schedule} />
            </Suspense>
          </MyWorkSection>
        </div>
      </div>
    </Page>
  )
}

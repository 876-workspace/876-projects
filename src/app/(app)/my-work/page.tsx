import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  loadMyWork,
  MyWorkEvents,
  MyWorkAgentWork,
  MyWorkAssigned,
  MyWorkCreated,
  MyWorkReminders,
  MyWorkSectionSkeleton,
} from '@/features/projects/components/my-work-sections'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'My Work' }

export default async function MyWorkPage() {
  await requireAppAccess({
    anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
  })
  const { orgId, userId } = await requireProjectsContext()
  const myWork = loadMyWork(orgId, userId)

  return (
    <Page>
      <ResourceToolbar
        title="My Work"
        description="Everything assigned to you, created by you or your agents, being worked on by your agents, or waiting on a reminder."
      />
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Assigned to me
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Suspense fallback={<MyWorkSectionSkeleton />}>
                <MyWorkAssigned myWork={myWork} />
              </Suspense>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Created by me or my agents
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Suspense fallback={<MyWorkSectionSkeleton />}>
                <MyWorkCreated myWork={myWork} />
              </Suspense>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                My agents&apos; work
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Suspense fallback={<MyWorkSectionSkeleton />}>
                <MyWorkAgentWork myWork={myWork} />
              </Suspense>
            </CardContent>
          </Card>
        </div>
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
    </Page>
  )
}

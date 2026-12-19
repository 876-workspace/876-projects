import type { Metadata } from 'next'
import { Suspense } from 'react'

import { GlobalActivityData } from '@/features/collaboration/components/activity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Activity' }

export default async function GlobalActivityPage() {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const projectsResult = await projects.projects.list(orgId, { limit: 20 })

  return (
    <Page>
      <PageBack href="/" label="Home" />
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Activity</PageTitle>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <GlobalActivityData
          orgId={orgId}
          projects={(projectsResult.data?.data ?? []).map((project) => ({
            id: project.id,
            key: project.key,
          }))}
        />
      </Suspense>
    </Page>
  )
}

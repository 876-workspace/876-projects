import type { Metadata } from 'next'
import { Suspense } from 'react'

import { parseActivityParams } from '@/features/activity/activity-params'
import { GlobalActivityData } from '@/features/collaboration/components/activity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Activity' }

export default async function GlobalActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const params = parseActivityParams(await searchParams)

  return (
    <Page>
      <PageBack href="/" label="Home" />
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Activity</PageTitle>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense
        key={JSON.stringify(params)}
        fallback={<Skeleton className="h-64" />}
      >
        <GlobalActivityData orgId={orgId} params={params} />
      </Suspense>
    </Page>
  )
}

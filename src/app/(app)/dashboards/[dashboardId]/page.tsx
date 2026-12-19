import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { Callout } from '@/design-system/data/callout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'
import { DashboardData } from '@/features/insights/dashboard-data'
import { loadDashboards } from '@/features/insights/load'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Dashboard' }

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ dashboardId: string }>
}) {
  await requireAppPermission('dashboard.view')
  const { orgId, userId } = await requireProjectsContext()
  const { dashboardId } = await params
  const dashboards = await loadDashboards(orgId, userId)

  if (dashboards.error !== null)
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="The dashboard could not be loaded"
        >
          {dashboards.error}
        </Callout>
      </Page>
    )
  const dashboard = dashboards.data.find((entry) => entry.id === dashboardId)
  if (!dashboard) notFound()

  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>{dashboard.name}</PageTitle>
        </PageHeader.Title>
      </PageHeader.Root>
      <Link href="/dashboards" className="text-small underline">
        All dashboards
      </Link>
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <DashboardData
          orgId={orgId}
          userId={userId}
          dashboard={dashboard}
          editable
        />
      </Suspense>
    </Page>
  )
}

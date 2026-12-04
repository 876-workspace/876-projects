import type { Metadata } from 'next'

import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'
import { DashboardsList } from '@/features/insights/dashboards-list'
import { loadDashboards } from '@/features/insights/load'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Dashboards' }

export default async function DashboardsPage() {
  await requireAppPermission('dashboard.view')
  const { orgId, userId } = await requireProjectsContext()
  const dashboards = await loadDashboards(orgId, userId)

  return (
    <Page>
      <ResourceToolbar
        title="Dashboards"
        description="Your own arrangements of insights. One of them can be your Home."
      />
      {dashboards.error !== null ? (
        <Callout
          tone="negative"
          role="alert"
          label="Dashboards could not be loaded"
        >
          {dashboards.error}
        </Callout>
      ) : (
        <DashboardsList dashboards={dashboards.data} />
      )}
    </Page>
  )
}

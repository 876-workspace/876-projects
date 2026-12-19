import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageTitle } from '@/design-system/layout/page'
import { ReportsCenterData } from '@/features/reports/center/reports-center-data'
import { ReportViewerSkeleton } from '@/features/reports/viewer/report-viewer-skeleton'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Reports' }

export default async function ReportsPage() {
  const access = await requireAppAccess({
    module: 'reports',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()

  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Reports</PageTitle>
          <p className="sr-only">Every analytical report, grouped by category.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense fallback={<ReportViewerSkeleton />}>
        <ReportsCenterData orgId={orgId} userId={userId} access={access} />
      </Suspense>
    </Page>
  )
}

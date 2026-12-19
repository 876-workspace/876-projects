import type { Metadata } from 'next'
import { Suspense } from 'react'
import { redirectToHostedPage } from '@/app-host/hosted-redirect'

import { TimesheetApprovalsData } from '@/features/time/components/approvals-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Time approvals' }

const APPROVALS_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Member' },
  { label: 'Hours' },
  { label: 'Status', cell: 'badge' },
]

export default async function TimeApprovalsPage() {
  redirectToHostedPage('/time/approvals')
  await requireAppAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  const { orgId, userId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/time" label="Time" />
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Approvals</PageTitle>
          <p className="sr-only">Submitted timesheets waiting for review.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense
        fallback={
          <DataTableSkeleton columns={APPROVALS_SKELETON_COLUMNS} rows={4} />
        }
      >
        <TimesheetApprovalsData orgId={orgId} userId={userId} />
      </Suspense>
    </Page>
  )
}

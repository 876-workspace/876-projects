import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ReportDetailData } from '@/features/delivery/components/report-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Page, PageBack } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Execution report' }

export default async function DeliveryReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ reportId: string }>
  searchParams: Promise<{ reportCursor?: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId, userId } = await requireProjectsContext()
  return (
    <Page>
      <PageBack href="/reports/runs" label="Execution reports" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/reports/runs" className="hover:text-fg">
          Execution reports
        </Link>
      </p>
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading execution report"
            aria-hidden="true"
          >
            <Skeleton className="h-10" />
            <Skeleton className="h-52" />
          </div>
        }
      >
        <ReportDetailData
          orgId={orgId}
          params={params}
          searchParams={searchParams}
        />
      </Suspense>
    </Page>
  )
}

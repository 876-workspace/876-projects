import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { ReportDetailData } from '@/features/delivery/components/report-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Delivery report' }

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
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/reports/delivery" className="hover:text-fg">
          Delivery reports
        </Link>
      </p>
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading delivery report"
            aria-hidden="true"
          >
            <ProjectsSkeleton className="h-10" />
            <ProjectsSkeleton className="h-52" />
          </div>
        }
      >
        <ReportDetailData
          orgId={orgId}

          params={params}
          searchParams={searchParams}
        />
      </Suspense>
    </div>
  )
}

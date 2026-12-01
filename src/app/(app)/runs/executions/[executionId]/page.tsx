import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ExecutionDetailData } from '@/features/delivery/components/execution-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { Page, PageBack } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Agent execution' }

export default async function DeliveryExecutionPage({
  params,
  searchParams,
}: {
  params: Promise<{ executionId: string }>
  searchParams: Promise<{ reportCursor?: string }>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()
  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <Suspense
        fallback={
          <div
            className="flex flex-col gap-4"
            aria-label="Loading agent execution"
            aria-hidden="true"
          >
            <Skeleton className="h-16" />
            <Skeleton className="h-56" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          </div>
        }
      >
        <ExecutionDetailData
          orgId={orgId}
          canReview={canAccess(access, 'projects.edit')}
          canDecide={canAccess(access, 'issues.edit')}
          params={params}
          searchParams={searchParams}
        />
      </Suspense>
    </Page>
  )
}

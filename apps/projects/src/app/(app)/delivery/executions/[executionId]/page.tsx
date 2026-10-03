import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { ExecutionDetailData } from '@/features/delivery/components/execution-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Agent execution' }

export default async function DeliveryExecutionPage({
  params,
  searchParams,
}: {
  params: Promise<{ executionId: string }>
  searchParams: Promise<{ reportCursor?: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href="/issues" label="Issues" className="mb-4" />
      <ResourceToolbar title="Agent execution" refresh />
      <Suspense
        fallback={
          <div className="mt-4 grid gap-4" aria-label="Loading delivery run">
            <div className="bg-muted h-10 animate-pulse rounded" />
            <div className="bg-muted h-52 animate-pulse rounded" />
          </div>
        }
      >
        <ExecutionDetailData
          orgId={orgId}
          params={params}
          searchParams={searchParams}
        />
      </Suspense>
    </div>
  )
}

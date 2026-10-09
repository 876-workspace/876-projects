import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { RunDetailData } from '@/features/delivery/components/run-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import type { DeliveryRunQuery } from '@/types/delivery-run-detail'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'

export const metadata: Metadata = { title: 'Delivery run' }

export default async function DeliveryRunPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string }>
  searchParams: Promise<DeliveryRunQuery>
}) {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()
  const query = await searchParams
  const returnHref = query.issueRef
    ? `/issues/${encodeURIComponent(query.issueRef)}/delivery`
    : '/issues'
  const returnLabel = query.issueRef ? `${query.issueRef} delivery` : 'Issues'
  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href={returnHref} label={returnLabel} className="mb-4" />
      <ResourceToolbar title="Delivery run" refresh />
      <Suspense
        fallback={
          <div className="mt-4 grid gap-4" aria-label="Loading delivery run">
            <div className="bg-muted h-10 animate-pulse rounded" />
            <div className="bg-muted h-52 animate-pulse rounded" />
          </div>
        }
      >
        <RunDetailData
          orgId={orgId}
          canViewDocs={
            canAccessModule(access, 'projects') &&
            canAccess(access, 'projects.view')
          }
          canViewTranscripts={canAccess(access, 'delivery.transcripts')}
          canDownloadArchives={canAccess(access, 'delivery.download-archives')}
          params={params}
          searchParams={Promise.resolve(query)}
        />
      </Suspense>
    </div>
  )
}

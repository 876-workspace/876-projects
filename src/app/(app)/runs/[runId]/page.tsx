import type { Metadata } from 'next'
import { Suspense } from 'react'

import { RunDetailData } from '@/features/delivery/components/run-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import type { DeliveryRunQuery } from '@/types/delivery-run-detail'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { Page, PageBack } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Run' }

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
    ? `/issues/${encodeURIComponent(query.issueRef)}/runs`
    : '/runs'
  const returnLabel = query.issueRef ? `${query.issueRef} delivery` : 'Runs'

  return (
    <Page>
      <PageBack href={returnHref} label={returnLabel} />
      <Suspense
        fallback={
          <div
            className="flex flex-col gap-4"
            aria-label="Loading run"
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
        <RunDetailData
          orgId={orgId}
          canFinalize={canAccess(access, 'issues.edit')}
          canRecordExternal={canAccess(access, 'delivery.manage')}
          canViewDocs={
            canAccessModule(access, 'projects') &&
            canAccess(access, 'projects.view')
          }
          canMaintainDocs={
            canAccess(access, 'docs.maintain') ||
            canAccess(access, 'projects.edit')
          }
          canViewTranscripts={canAccess(access, 'delivery.transcripts')}
          canDownloadArchives={canAccess(access, 'delivery.download-archives')}
          params={params}
          searchParams={Promise.resolve(query)}
        />
      </Suspense>
    </Page>
  )
}

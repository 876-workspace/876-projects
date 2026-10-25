import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { RunDetailData } from '@/features/delivery/components/run-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import type { DeliveryRunQuery } from '@/types/delivery-run-detail'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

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
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link href={returnHref} className="hover:text-fg">
            {returnLabel}
          </Link>
        }
        title="Delivery run"
      />
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading delivery run"
            aria-hidden="true"
          >
            <ProjectsSkeleton className="h-10" />
            <ProjectsSkeleton className="h-52" />
          </div>
        }
      >
        <RunDetailData
          orgId={orgId}
          canFinalize={canAccess(access, 'issues.edit')}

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
    </div>
  )
}

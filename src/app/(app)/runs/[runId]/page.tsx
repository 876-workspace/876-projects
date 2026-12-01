import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { PlayCircleIcon } from '@/components/ui/icons'
import { RunDetailData } from '@/features/delivery/components/run-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import type { DeliveryRunQuery } from '@/types/delivery-run-detail'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { Page, PageBack } from '@/design-system/layout/page'
import { IconTile } from '@/design-system/primitives/icon-tile'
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
    : '/issues'
  const returnLabel = query.issueRef ? `${query.issueRef} delivery` : 'Issues'
  return (
    <Page>
      <PageBack href={returnHref} label={returnLabel} />
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="violet" variant="solid" size="xl">
            <PlayCircleIcon aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <Link href={returnHref} className="hover:text-fg">
            {returnLabel}
          </Link>
        }
        title="Run"
      />
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading run"
            aria-hidden="true"
          >
            <Skeleton className="h-10" />
            <Skeleton className="h-52" />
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
    </Page>
  )
}

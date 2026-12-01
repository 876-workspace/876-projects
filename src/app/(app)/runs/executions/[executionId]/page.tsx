import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { Terminal } from '@/components/ui/icons'
import { ExecutionDetailData } from '@/features/delivery/components/execution-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { Page, PageBack } from '@/design-system/layout/page'
import { IconTile } from '@/design-system/primitives/icon-tile'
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
  const { orgId, userId } = await requireProjectsContext()
  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="teal" variant="solid" size="xl">
            <Terminal aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <Link href="/issues" className="hover:text-fg">
            Issues
          </Link>
        }
        title="Agent execution"
      />
      <Suspense
        fallback={
          <div
            className="grid gap-4"
            aria-label="Loading agent execution"
            aria-hidden="true"
          >
            <Skeleton className="h-10" />
            <Skeleton className="h-52" />
          </div>
        }
      >
        <ExecutionDetailData
          orgId={orgId}
          canReview={canAccess(access, 'projects.edit')}
          params={params}
          searchParams={searchParams}
        />
      </Suspense>
    </Page>
  )
}

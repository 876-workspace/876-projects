import type { Metadata } from 'next'
import { Suspense } from 'react'

import { IssueDetailData } from './_components/issue-detail-data'
import { IssueDetailSkeleton } from './_components/issue-detail-skeleton'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

type Props = {
  params: Promise<{ issueRef: string }>
  searchParams: Promise<{ run?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { issueRef } = await params
  return { title: decodeURIComponent(issueRef).toUpperCase() }
}

export default async function IssueDetailPage({ params, searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()

  return (
    <div className="min-w-0 min-[1100px]:flex min-[1100px]:h-full min-[1100px]:min-h-0 min-[1100px]:flex-col min-[1100px]:overflow-hidden">
      <Suspense fallback={<IssueDetailSkeleton />}>
        <IssueDetailDataFromParams
          orgId={orgId}
          userId={userId}
          canEdit={canAccess(access, 'issues.edit')}
          canToggleVisibility={canAccess(access, 'projects.edit')}
          canViewDelivery={canAccess(access, 'delivery.view')}
          params={params}
          searchParams={searchParams}
        />
      </Suspense>
    </div>
  )
}

async function IssueDetailDataFromParams({
  orgId,
  userId,
  canEdit,
  canToggleVisibility,
  canViewDelivery,
  params,
  searchParams,
}: {
  orgId: string
  userId: string
  canEdit: boolean
  canToggleVisibility: boolean
  canViewDelivery: boolean
  params: Props['params']
  searchParams: Props['searchParams']
}) {
  const { issueRef } = await params
  const { run } = await searchParams
  return (
    <IssueDetailData
      orgId={orgId}
      userId={userId}
      canEdit={canEdit}
      canToggleVisibility={canToggleVisibility}
      canViewDelivery={canViewDelivery}
      issueRef={issueRef}
      runId={run}
    />
  )
}

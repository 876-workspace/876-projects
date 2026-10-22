import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { PortalDiscussionDetailData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'

export const metadata: Metadata = { title: 'Client portal post' }

type Props = {
  searchParams: Promise<{ cursor?: string }>
  params: Promise<{ projectId: string; postId: string }>
}

export default async function PortalDiscussionPage({
  params,
  searchParams,
}: Props) {
  const { cursor } = await searchParams
  const { projectId, postId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <PortalDiscussionDetailData
          cursor={cursor}
          access={access}
          projectId={decoded}
          discussionId={decodeURIComponent(postId)}
        />
      </Suspense>
    </div>
  )
}

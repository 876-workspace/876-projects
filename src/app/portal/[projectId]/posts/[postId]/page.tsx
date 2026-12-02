import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PortalDiscussionDetailData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Client portal post' }

type Props = {
  params: Promise<{ projectId: string; postId: string }>
}

export default async function PortalDiscussionPage({ params }: Props) {
  const { projectId, postId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<Skeleton className="h-64" />}>
        <PortalDiscussionDetailData
          access={access}
          projectId={decoded}
          discussionId={decodeURIComponent(postId)}
        />
      </Suspense>
    </div>
  )
}

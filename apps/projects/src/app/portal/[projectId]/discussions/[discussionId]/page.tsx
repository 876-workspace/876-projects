import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { PortalDiscussionDetailData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'

export const metadata: Metadata = { title: 'Client portal discussion' }

type Props = { params: Promise<{ projectId: string; discussionId: string }> }

export default async function PortalDiscussionPage({ params }: Props) {
  const { projectId, discussionId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <PortalDiscussionDetailData
          access={access}
          projectId={decoded}
          discussionId={decodeURIComponent(discussionId)}
        />
      </Suspense>
    </div>
  )
}

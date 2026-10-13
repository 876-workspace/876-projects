import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { PortalMilestoneDetailData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'

export const metadata: Metadata = { title: 'Client portal milestone' }

type Props = { params: Promise<{ projectId: string; milestoneId: string }> }

export default async function PortalMilestonePage({ params }: Props) {
  const { projectId, milestoneId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <PortalMilestoneDetailData
          access={access}
          projectId={decoded}
          milestoneId={decodeURIComponent(milestoneId)}
        />
      </Suspense>
    </div>
  )
}

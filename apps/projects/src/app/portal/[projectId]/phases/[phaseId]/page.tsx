import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { PortalPhaseDetailData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'

export const metadata: Metadata = { title: 'Client portal phase' }

type Props = { params: Promise<{ projectId: string; phaseId: string }> }

export default async function PortalPhasePage({ params }: Props) {
  const { projectId, phaseId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <PortalPhaseDetailData
          access={access}
          projectId={decoded}
          phaseId={decodeURIComponent(phaseId)}
        />
      </Suspense>
    </div>
  )
}

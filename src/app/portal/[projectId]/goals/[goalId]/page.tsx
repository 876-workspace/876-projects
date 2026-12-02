import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PortalGoalDetailData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Client portal goal' }

type Props = { params: Promise<{ projectId: string; goalId: string }> }

export default async function PortalGoalPage({ params }: Props) {
  const { projectId, goalId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<Skeleton className="h-64" />}>
        <PortalGoalDetailData
          access={access}
          projectId={decoded}
          goalId={decodeURIComponent(goalId)}
        />
      </Suspense>
    </div>
  )
}

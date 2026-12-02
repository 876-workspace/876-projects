import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PortalWorkDetailData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Client portal work item' }

type Props = { params: Promise<{ projectId: string; issueRef: string }> }

export default async function PortalWorkItemPage({ params }: Props) {
  const { projectId, issueRef } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<Skeleton className="h-64" />}>
        <PortalWorkDetailData
          access={access}
          projectId={decoded}
          issueRef={decodeURIComponent(issueRef)}
        />
      </Suspense>
    </div>
  )
}

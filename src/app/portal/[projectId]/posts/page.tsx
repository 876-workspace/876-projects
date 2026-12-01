import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PortalDiscussionsData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'
import { PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Client portal posts' }

type Props = {
  params: Promise<{ projectId: string }>
}

export default async function PortalDiscussionsPage({ params }: Props) {
  const { projectId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <PageTitle>Posts</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <PortalDiscussionsData access={access} projectId={decoded} />
      </Suspense>
    </div>
  )
}

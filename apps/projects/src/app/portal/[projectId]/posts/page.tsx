import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { PortalDiscussionsData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'

export const metadata: Metadata = { title: 'Client portal posts' }

type Props = {
  searchParams: Promise<{ cursor?: string }>
  params: Promise<{ projectId: string }>
}

export default async function PortalDiscussionsPage({
  params,
  searchParams,
}: Props) {
  const { cursor } = await searchParams
  const { projectId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Posts</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <PortalDiscussionsData
          cursor={cursor}
          access={access}
          projectId={decoded}
        />
      </Suspense>
    </div>
  )
}

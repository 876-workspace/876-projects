import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { PortalGoalsData } from '@/features/portal/components/portal-data'
import { requirePortalAccess } from '@/lib/portal-access'

export const metadata: Metadata = { title: 'Client portal goals' }

type Props = { params: Promise<{ projectId: string }> }

export default async function PortalGoalsPage({ params }: Props) {
  const { projectId } = await params
  const decoded = decodeURIComponent(projectId)
  const access = await requirePortalAccess(decoded)

  return (
    <div className="flex flex-col gap-4">
      <h1 className="projects-page-title">Goals</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <PortalGoalsData access={access} projectId={decoded} />
      </Suspense>
    </div>
  )
}

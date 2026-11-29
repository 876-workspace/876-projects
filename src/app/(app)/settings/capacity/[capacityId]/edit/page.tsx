import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditCapacityData } from '@/features/reports/components/edit-capacity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Edit capacity' }

type Props = { params: Promise<{ capacityId: string }> }

export default async function EditCapacityPage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { capacityId } = await params

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/capacity" className="hover:text-fg">
          Capacity
        </Link>
      </p>
      <ProjectsPageHeader title="Edit capacity" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <EditCapacityData orgId={orgId} capacityId={capacityId} />
      </Suspense>
    </div>
  )
}

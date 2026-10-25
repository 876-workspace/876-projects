import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewCapacityData } from '@/features/reports/components/new-capacity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'New capacity' }

export default async function NewCapacityPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/capacity" className="hover:text-fg">
          Capacity
        </Link>
      </p>
      <ProjectsPageHeader title="New capacity" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <NewCapacityData orgId={orgId} />
      </Suspense>
    </div>
  )
}

import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapacityListData } from '@/features/reports/components/capacity-list-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { buttonVariants } from '@/design-system/primitives/button'
import { Skeleton } from '@/design-system/data/skeleton'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Capacity' }

export default async function CapacitySettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Capacity"
        description="Weekly availability per member."
        actions={
          <Link href={'/settings/capacity/new'} className={buttonVariants()}>
            Add
          </Link>
        }
      />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <CapacityListData orgId={orgId} />
      </Suspense>
    </div>
  )
}

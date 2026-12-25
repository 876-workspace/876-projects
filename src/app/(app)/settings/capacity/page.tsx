import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapacityListData } from '@/features/reports/components/capacity-list-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Capacity' }

export default async function CapacitySettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col">
      <Suspense fallback={<Skeleton className="h-64" />}>
        <CapacityListData orgId={orgId} />
      </Suspense>
    </div>
  )
}

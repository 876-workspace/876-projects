import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapacityListData } from '@/features/reports/components/capacity-list-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Capacity' }

export default async function CapacitySettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Capacity</PageTitle>
          <p className="sr-only">Weekly availability per member.</p>
        </PageHeader.Title>
        <PageHeader.Actions actions={[newAction('settings.capacity', "/settings/capacity/new", "Add")]} />
      </PageHeader.Root>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <CapacityListData orgId={orgId} />
      </Suspense>
    </div>
  )
}

import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CapacityListData } from '@/features/reports/components/capacity-list-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { DataTableSkeleton } from '@/design-system/data/data-table-skeleton'

export const metadata: Metadata = { title: 'Capacity' }

const COLUMNS = [
  'Member',
  'Hours per week',
  'Effective from',
  'Effective to',
  'Actions',
].map((label) => ({ label, srOnly: label === 'Actions' }))

export default async function CapacitySettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col">
      <Suspense
        fallback={<DataTableSkeleton columns={COLUMNS} surface="page" />}
      >
        <CapacityListData orgId={orgId} />
      </Suspense>
    </div>
  )
}

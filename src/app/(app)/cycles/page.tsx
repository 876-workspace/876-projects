import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CycleListData } from '@/features/projects/components/cycle-list-data'
import {
  CYCLE_STATUS_OPTIONS,
  parseCycleFilters,
} from '@/features/projects/cycle-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'
import type { CycleSearchParams } from '@/types/planning'

export const metadata: Metadata = { title: 'Cycles' }

const CYCLE_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Cycle' },
  { label: 'Project' },
  { label: 'Status', cell: 'badge' },
  { label: 'Dates' },
  { label: 'Progress' },
]

type Props = { searchParams: Promise<CycleSearchParams> }

export default async function CyclesPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'cycles', permission: 'projects.view' })
  const filters = parseCycleFilters(await searchParams)

  return (
    <Page>
      <ResourceToolbar
        titleView={
          <ViewHeading
            label="Cycles"
            paramKey="status"
            basePath="/cycles"
            defaultValue="active"
            value={filters.values.status}
            views={CYCLE_STATUS_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
              href:
                option.value === 'active'
                  ? '/cycles'
                  : `/cycles?status=${option.value}`,
            }))}
          />
        }
        description="Time-boxed iterations and their progress."
        primaryLabel="New cycle"
        primaryHref="/cycles/new"
      />
      <Suspense fallback={<DataTableSkeleton columns={CYCLE_SKELETON_COLUMNS} />}>
        <CycleListData project={filters.project} status={filters.status} />
      </Suspense>
    </Page>
  )
}

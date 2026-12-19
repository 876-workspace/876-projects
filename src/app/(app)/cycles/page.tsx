import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CycleListData } from '@/features/projects/components/cycle-list-data'
import {
  CYCLE_STATUS_OPTIONS,
  parseCycleFilters,
} from '@/features/projects/cycle-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { resolveListView } from '@/lib/personalization/list-view'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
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
  const params = await searchParams
  const rawStatus = Array.isArray(params.status)
    ? params.status[0]?.trim()
    : params.status?.trim()
  const selected = await resolveListView(
    'cycles.status',
    rawStatus,
    CYCLE_STATUS_OPTIONS,
    'active'
  )
  const filters = parseCycleFilters({ ...params, status: selected.value })

  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <ViewHeading
            titleDropdown
            label="Cycles"
            basePath="/cycles"
            resource="cycles.status"
            initialPreference={selected.preference}
            value={selected.value}
            views={CYCLE_STATUS_OPTIONS}
          />

          <p className="sr-only">Time-boxed iterations and their progress.</p>
        </PageHeader.Title>
        <PageHeader.Actions
          actions={[newAction('cycles', '/cycles/new', 'New cycle')]}
        />
      </PageHeader.Root>
      <Suspense
        fallback={<DataTableSkeleton columns={CYCLE_SKELETON_COLUMNS} />}
      >
        <CycleListData project={filters.project} status={filters.status} />
      </Suspense>
    </Page>
  )
}

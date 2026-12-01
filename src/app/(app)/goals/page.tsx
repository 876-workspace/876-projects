import type { Metadata } from 'next'
import { Suspense } from 'react'

import { GoalListData } from '@/features/projects/components/goal-list-data'
import { parseGoalFilters } from '@/features/projects/goal-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'
import type { GoalSearchParams } from '@/types/planning'

export const metadata: Metadata = { title: 'Goals' }

const GOAL_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Goal' },
  { label: 'Project' },
  { label: 'Status', cell: 'badge' },
  { label: 'Owner' },
  { label: 'Target' },
]

type Props = { searchParams: Promise<GoalSearchParams> }

export default async function GoalsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'goals', permission: 'projects.view' })
  const filters = parseGoalFilters(await searchParams)

  return (
    <Page>
      <Suspense
        fallback={
          <>
            <ResourceToolbar
              title="Goals"
              primaryLabel="New goal"
              primaryHref="/goals/new"
            />
            <DataTableSkeleton columns={GOAL_SKELETON_COLUMNS} />
          </>
        }
      >
        <GoalListData
          project={filters.project}
          status={filters.status}
          filterStatus={filters.filterStatus}
        />
      </Suspense>
    </Page>
  )
}

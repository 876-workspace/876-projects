import { Plus } from '@/components/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { GoalListData } from '@/features/projects/components/goal-list-data'
import {
  GOAL_FILTER_OPTIONS,
  parseGoalFilters,
} from '@/features/projects/goal-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import type { GoalSearchParams } from '@/types/planning'
import { buttonVariants } from '@/design-system/primitives/button'
import { Card } from '@/design-system/data/card'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Goals' }

type Props = { searchParams: Promise<GoalSearchParams> }

export default async function GoalsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'goals', permission: 'projects.view' })
  const filters = parseGoalFilters(await searchParams)

  const statusLabel =
    GOAL_FILTER_OPTIONS.find((option) => option.value === filters.filterStatus)
      ?.label ?? 'Active'
  const description =
    filters.filterStatus === 'all'
      ? 'Every goal in this organization, whatever its status.'
      : `${statusLabel} goals in this organization.`

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Goals"
        description={description}
        actions={
          <Link href={'/goals/new'} className={buttonVariants()}>
            <Plus aria-hidden="true" />
            New goal
          </Link>
        }
      />
      <div className="mt-4">
        <Suspense
          fallback={
            <Card className="gap-0 py-0">
              <ProjectsTableSkeleton rows={8} columns={5} />
            </Card>
          }
        >
          <GoalListData
            project={filters.project}
            status={filters.status}
            filterStatus={filters.filterStatus}
          />
        </Suspense>
      </div>
    </div>
  )
}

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
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import type { GoalSearchParams } from '@/types/planning'

export const metadata: Metadata = { title: 'Goals' }

type Props = { searchParams: Promise<GoalSearchParams> }

export default async function GoalsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'goals', permission: 'projects.view' })
  const filters = parseGoalFilters(await searchParams)

  const statusLabel =
    GOAL_FILTER_OPTIONS.find(
      (option) => option.value === filters.filterStatus
    )?.label ?? 'Active'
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
          <ProjectsButton href="/goals/new">
            <Plus aria-hidden="true" />
            New goal
          </ProjectsButton>
        }
      />
      <div className="mt-4">
        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={8} columns={5} />
            </ProjectsCard>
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

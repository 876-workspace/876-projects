import { Plus } from '@876/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { MilestoneListData } from '@/features/projects/components/milestone-list-data'
import {
  MILESTONE_FILTER_OPTIONS,
  parseMilestoneFilters,
} from '@/features/projects/milestone-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import type { MilestoneSearchParams } from '@/types/planning'

export const metadata: Metadata = { title: 'Milestones' }

type Props = { searchParams: Promise<MilestoneSearchParams> }

export default async function MilestonesPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'milestones', permission: 'projects.view' })
  const filters = parseMilestoneFilters(await searchParams)

  const statusLabel =
    MILESTONE_FILTER_OPTIONS.find(
      (option) => option.value === filters.filterStatus
    )?.label ?? 'Active'
  const description =
    filters.filterStatus === 'all'
      ? 'Every milestone in this organization, whatever its status.'
      : `${statusLabel} milestones in this organization.`

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Milestones"
        description={description}
        actions={
          <ProjectsButton href="/milestones/new">
            <Plus aria-hidden="true" />
            New milestone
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
          <MilestoneListData
            project={filters.project}
            status={filters.status}
            filterStatus={filters.filterStatus}
          />
        </Suspense>
      </div>
    </div>
  )
}

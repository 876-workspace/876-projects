import { Plus } from '@876/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { MilestoneListData } from '@/features/projects/components/milestone-list-data'
import { parseMilestoneFilters } from '@/features/projects/milestone-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import type { MilestoneSearchParams } from '@/types/planning'

export const metadata: Metadata = { title: 'Milestones' }

type Props = { searchParams: Promise<MilestoneSearchParams> }

export default async function MilestonesPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const filters = parseMilestoneFilters(await searchParams)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Milestones"
        description="Milestones and the work grouped under them."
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
          />
        </Suspense>
      </div>
    </div>
  )
}

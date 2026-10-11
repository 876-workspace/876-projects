import { Plus } from '@876/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { PhaseListData } from '@/features/projects/components/phase-list-data'
import { parsePhaseFilters } from '@/features/projects/phase-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import type { PhaseSearchParams } from '@/types/planning'

export const metadata: Metadata = { title: 'Phases' }

type Props = { searchParams: Promise<PhaseSearchParams> }

export default async function PhasesPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const filters = parsePhaseFilters(await searchParams)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Phases"
        description="Milestones and the work grouped under them."
        actions={
          <ProjectsButton href="/phases/new">
            <Plus aria-hidden="true" />
            New phase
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
          <PhaseListData project={filters.project} status={filters.status} />
        </Suspense>
      </div>
    </div>
  )
}

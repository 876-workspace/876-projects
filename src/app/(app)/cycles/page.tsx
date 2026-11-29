import { Plus } from '@/components/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { CycleListData } from '@/features/projects/components/cycle-list-data'
import {
  CYCLE_STATUS_OPTIONS,
  parseCycleFilters,
} from '@/features/projects/cycle-filters'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsSegmentedControl } from '@/design-system/primitives/projects-segmented-control'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import type { CycleSearchParams } from '@/types/planning'

export const metadata: Metadata = { title: 'Cycles' }

type Props = { searchParams: Promise<CycleSearchParams> }

export default async function CyclesPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'cycles', permission: 'projects.view' })
  const filters = parseCycleFilters(await searchParams)

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Cycles"
        description="Time-boxed iterations and their progress."
        actions={
          <>
            <ProjectsSegmentedControl
              ariaLabel="Filter by cycle status"
              value={filters.values.status}
              options={CYCLE_STATUS_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
                href:
                  option.value === 'all'
                    ? '/cycles?status=all'
                    : `/cycles?status=${option.value}`,
              }))}
            />
            <ProjectsButton href="/cycles/new">
              <Plus aria-hidden="true" />
              New cycle
            </ProjectsButton>
          </>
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
          <CycleListData project={filters.project} status={filters.status} />
        </Suspense>
      </div>
    </div>
  )
}

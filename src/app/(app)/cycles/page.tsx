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
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import type { CycleSearchParams } from '@/types/planning'
import { SegmentedLinks } from '@/components/patterns/segmented-links'
import { buttonVariants } from '@/design-system/primitives/button'
import { Card } from '@/design-system/data/card'
import Link from 'next/link'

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
            <SegmentedLinks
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
            <Link href={'/cycles/new'} className={buttonVariants()}>
              <Plus aria-hidden="true" />
              New cycle
            </Link>
          </>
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
          <CycleListData project={filters.project} status={filters.status} />
        </Suspense>
      </div>
    </div>
  )
}

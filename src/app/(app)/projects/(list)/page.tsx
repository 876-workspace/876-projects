import {
  isProjectStatus,
  type ProjectFilterStatus,
} from '@/features/projects/status-options'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  ProjectsData,
  type PortfolioQueryParams,
} from '@/features/projects/components/projects-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  DataTableSkeleton,
  type DataTableSkeletonColumn,
} from '@/design-system/data/data-table-skeleton'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Page } from '@/design-system/layout/page'

export const metadata: Metadata = { title: 'Projects' }

const PROJECT_SKELETON_COLUMNS: DataTableSkeletonColumn[] = [
  { label: 'Project' },
  { label: 'Health', cell: 'badge' },
  { label: 'Status', cell: 'badge' },
  { label: 'Lead' },
  { label: 'Progress' },
  { label: 'Target date' },
]

type Props = { searchParams: Promise<PortfolioQueryParams> }

export default async function ProjectsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const params = await searchParams
  const { status } = params
  const selectedStatus: ProjectFilterStatus =
    status === 'all' ? 'all' : isProjectStatus(status) ? status : 'active'

  return (
    <Page>
      <Suspense
        fallback={
          <>
            <ResourceToolbar
              title="Projects"
              primaryLabel="New project"
              primaryHref="/projects/new"
            />
            <DataTableSkeleton columns={PROJECT_SKELETON_COLUMNS} />
          </>
        }
      >
        <ProjectsData status={selectedStatus} queryParams={params} />
      </Suspense>
    </Page>
  )
}

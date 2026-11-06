import {
  PROJECT_STATUS_OPTIONS,
  isProjectStatus,
  type ProjectFilterStatus,
} from '@/features/projects/status-options'
import { Plus } from '@/components/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import {
  ProjectsData,
  type PortfolioQueryParams,
} from '@/features/projects/components/projects-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'

export const metadata: Metadata = { title: 'Projects' }

type Props = { searchParams: Promise<PortfolioQueryParams> }

export default async function ProjectsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const params = await searchParams
  const { status } = params
  const selectedStatus: ProjectFilterStatus =
    status === 'all' ? 'all' : isProjectStatus(status) ? status : 'active'

  const statusLabel =
    PROJECT_STATUS_OPTIONS.find((option) => option.value === selectedStatus)
      ?.label ?? 'Active'
  const description =
    selectedStatus === 'all'
      ? 'Portfolio view of every project in this organization, with progress, runs, verification and documentation readiness.'
      : `${statusLabel} projects in this organization.`

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Projects"
        description={description}
        actions={
          <ProjectsButton href="/projects/new">
            <Plus aria-hidden="true" />
            New project
          </ProjectsButton>
        }
      />
      <Suspense
        fallback={
          <ProjectsCard padding={false} className="p-3">
            <ProjectsTableSkeleton rows={5} columns={8} />
          </ProjectsCard>
        }
      >
        <ProjectsData status={selectedStatus} queryParams={params} />
      </Suspense>
    </div>
  )
}

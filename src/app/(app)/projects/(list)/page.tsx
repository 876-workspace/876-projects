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
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'
import { buttonVariants } from '@/design-system/primitives/button'
import { Card } from '@/design-system/data/card'
import Link from 'next/link'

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
      ? 'Every project in this organization.'
      : `${statusLabel} projects in this organization.`

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Projects"
        description={description}
        actions={
          <Link href={'/projects/new'} className={buttonVariants()}>
            <Plus aria-hidden="true" />
            New project
          </Link>
        }
      />
      <Suspense
        fallback={
          <Card className="gap-0 py-0">
            <ProjectsTableSkeleton rows={5} columns={6} />
          </Card>
        }
      >
        <ProjectsData status={selectedStatus} queryParams={params} />
      </Suspense>
    </div>
  )
}

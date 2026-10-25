import {
  PROJECT_STATUS_OPTIONS,
  isProjectStatus,
  type ProjectFilterStatus,
} from '@/features/projects/status-options'
import { Plus } from '@/components/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsData } from '@/features/projects/components/projects-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsSegmentedControl } from '@/design-system/primitives/projects-segmented-control'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableSkeleton } from '@/design-system/data/projects-table'

export const metadata: Metadata = { title: 'Projects' }

type Props = { searchParams: Promise<{ status?: string }> }

function statusHref(status: string): string {
  return status === 'active' ? '/projects' : `/projects?status=${status}`
}

export default async function ProjectsPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { status } = await searchParams
  // Active is the list's default: an absent value means Active, `all` is the
  // explicit opt-out, and anything unrecognised falls back to Active.
  const selectedStatus: ProjectFilterStatus =
    status === 'all' ? 'all' : isProjectStatus(status) ? status : 'active'

  const statusLabel =
    PROJECT_STATUS_OPTIONS.find((option) => option.value === selectedStatus)
      ?.label ?? 'Active'
  const description =
    selectedStatus === 'all'
      ? 'Every project in this organization, whatever its state.'
      : `${statusLabel} projects in this organization.`

  // One view switch for status: Active first (the default), All last.
  const segments = [
    ...PROJECT_STATUS_OPTIONS.filter((option) => option.value !== 'all'),
    { value: 'all', label: 'All' },
  ].map((option) => ({
    value: option.value,
    label: option.label,
    href: statusHref(option.value),
  }))

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Projects"
        description={description}
        actions={
          <>
            <ProjectsSegmentedControl
              options={segments}
              value={selectedStatus}
              ariaLabel="Project status"
            />
            <ProjectsButton href="/projects/new">
              <Plus aria-hidden="true" />
              New project
            </ProjectsButton>
          </>
        }
      />
      <Suspense
        fallback={
          <ProjectsCard padding={false} className="p-3">
            <ProjectsTableSkeleton rows={5} columns={5} />
          </ProjectsCard>
        }
      >
        <ProjectsData status={selectedStatus} />
      </Suspense>
    </div>
  )
}

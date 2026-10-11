import {
  PROJECT_STATUS_OPTIONS,
  isProjectStatus,
  type ProjectFilterStatus,
} from '@876/projects-ui/status-options'
import { Plus } from '@876/ui/icons'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsData } from '@/features/projects/components/projects-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFilterSelect } from '@/design-system/primitives/projects-filter-select'
import { ProjectsSegmentedControl } from '@/design-system/primitives/projects-segmented-control'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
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

  const segments =
    selectedStatus === 'active' || selectedStatus === 'all'
      ? [
          { value: 'active', label: 'Active', href: statusHref('active') },
          { value: 'all', label: 'All', href: statusHref('all') },
        ]
      : [
          { value: 'active', label: 'Active', href: statusHref('active') },
          {
            value: selectedStatus,
            label: statusLabel,
            href: statusHref(selectedStatus),
          },
          { value: 'all', label: 'All', href: statusHref('all') },
        ]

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
            <ProjectsFilterSelect
              options={PROJECT_STATUS_OPTIONS.map((option) => ({
                value: option.value,
                label:
                  option.value === 'all'
                    ? 'Status: All'
                    : `Status: ${option.label}`,
                href: statusHref(option.value),
              }))}
              value={selectedStatus}
              ariaLabel="Filter by project status"
            />
            <ProjectsButton href="/projects/new">
              <Plus aria-hidden="true" />
              New project
            </ProjectsButton>
          </>
        }
      />
      <div className="mt-4">
        <Suspense
          fallback={
            <ProjectsCard padding={false}>
              <ProjectsTableSkeleton rows={5} columns={5} />
            </ProjectsCard>
          }
        >
          <ProjectsData status={selectedStatus} />
        </Suspense>
      </div>
    </div>
  )
}

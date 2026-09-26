'use client'

import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { StatusFilterHeading } from '@876/ui/status-filter-heading'

import {
  PROJECT_STATUS_OPTIONS,
  resolveProjectStatusFilter,
} from '@/features/projects/project-status'

import { projectsBase } from '@/features/orgs/app-workspaces'

export function ProjectsToolbar({ status }: { status: string }) {
  const selectedStatus = resolveProjectStatusFilter(status)

  return (
    <ResourceToolbar
      title="Projects"
      titleFilter={
        <StatusFilterHeading
          label="Projects"
          value={selectedStatus}
          options={PROJECT_STATUS_OPTIONS}
          defaultValue="active"
        />
      }
      primaryLabel="Add"
      primaryHref={`${projectsBase(null)}/projects/new`}
      primaryVariant="info"
      refresh
    />
  )
}

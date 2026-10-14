'use client'

import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { StatusFilterHeading } from '@876/ui/status-filter-heading'

import {
  ISSUE_STATUS_OPTIONS,
  resolveIssueStatusFilter,
} from '@/features/projects/issue-status'
import { projectsBase } from '@/features/orgs/app-workspaces'

export function IssuesToolbar({
  orgSlug,
  status,
}: {
  orgSlug: string
  status: string
}) {
  const selectedStatus = resolveIssueStatusFilter(status)

  return (
    <ResourceToolbar
      title="Issues"
      titleFilter={
        <StatusFilterHeading
          label="Issues"
          value={selectedStatus}
          options={ISSUE_STATUS_OPTIONS}
          defaultValue="active"
        />
      }
      primaryLabel="Add"
      primaryHref={`${projectsBase(orgSlug)}/issues/new`}
      primaryVariant="info"
      refresh
    />
  )
}

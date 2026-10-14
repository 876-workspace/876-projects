import { Suspense } from 'react'
import { DataTableSkeleton } from '@876/ui/data-table-skeleton'
import { Page } from '@876/ui/page'
import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { MILESTONES_SKELETON_COLUMNS } from '@876/projects-ui/skeleton-columns'
import { StatusFilterHeading } from '@876/ui/status-filter-heading'

import { PlatformOrganizationUnavailable } from '@/components/patterns/platform-organization-unavailable'
import { projectsBase } from '@/features/orgs/app-workspaces'
import { MilestonesData } from '@/features/projects/components/milestones-data'
import {
  MILESTONE_STATUS_OPTIONS,
  milestoneQueryStatus,
  resolveMilestoneStatusFilter,
} from '@/features/projects/milestone-status'
import { getPlatformOrganization } from '@/lib/platform-org'

export const metadata = { title: 'Milestones' }

export default async function PlatformMilestonesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const org = await getPlatformOrganization()
  const { status } = await searchParams
  if (!org) return <PlatformOrganizationUnavailable />
  const resolvedStatus = resolveMilestoneStatusFilter(status)

  return (
    <Page>
      <ResourceToolbar
        title="Milestones"
        titleFilter={
          <StatusFilterHeading
            label="Milestones"
            value={resolvedStatus}
            options={MILESTONE_STATUS_OPTIONS}
            defaultValue="active"
          />
        }
        refresh
      />
      <Suspense
        fallback={
          <DataTableSkeleton columns={MILESTONES_SKELETON_COLUMNS} rows={8} />
        }
      >
        <MilestonesData
          organizationId={org.id}
          base={projectsBase(null)}
          status={milestoneQueryStatus(resolvedStatus)}
        />
      </Suspense>
    </Page>
  )
}

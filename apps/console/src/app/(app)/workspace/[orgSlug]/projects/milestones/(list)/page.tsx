import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { DataTableSkeleton } from '@876/ui/data-table-skeleton'
import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { MILESTONES_SKELETON_COLUMNS } from '@876/projects-ui/skeleton-columns'
import { StatusFilterHeading } from '@876/ui/status-filter-heading'

import { projectsBase } from '@/features/orgs/app-workspaces'
import { resolveOrg } from '@/features/orgs/org-data'
import { MilestonesData } from '@/features/projects/components/milestones-data'
import {
  MILESTONE_STATUS_OPTIONS,
  milestoneQueryStatus,
  resolveMilestoneStatusFilter,
} from '@/features/projects/milestone-status'

type Props = {
  params: Promise<{ orgSlug: string }>
  searchParams: Promise<{ status?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { orgSlug } = await params
  const org = await resolveOrg(orgSlug)
  if (!org) return { title: 'Milestones' }

  return { title: `${org.name ?? org.slug} • Milestones - Organizations` }
}

export default async function OrganizationMilestonesPage({
  params,
  searchParams,
}: Props) {
  const { orgSlug } = await params
  const { status } = await searchParams
  const org = await resolveOrg(orgSlug)
  if (!org) notFound()
  const resolvedStatus = resolveMilestoneStatusFilter(status)

  return (
    <div>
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
          <DataTableSkeleton columns={MILESTONES_SKELETON_COLUMNS} rows={5} />
        }
      >
        <MilestonesData
          organizationId={org.id}
          base={projectsBase(orgSlug)}
          status={milestoneQueryStatus(resolvedStatus)}
        />
      </Suspense>
    </div>
  )
}

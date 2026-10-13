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
  isMilestoneStatus,
  MILESTONE_STATUS_OPTIONS,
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

  return (
    <div>
      <ResourceToolbar
        title="Milestones"
        titleFilter={
          <StatusFilterHeading
            label="Milestones"
            value={isMilestoneStatus(status) ? status : 'all'}
            options={MILESTONE_STATUS_OPTIONS}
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
          status={isMilestoneStatus(status) ? status : undefined}
        />
      </Suspense>
    </div>
  )
}

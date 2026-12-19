import Link from 'next/link'
import {
  isProjectStatus,
  PROJECT_STATUS_VIEWS,
} from '@/features/projects/status-options'
import { resolveListView } from '@/lib/personalization/list-view'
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
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageTitle } from '@/design-system/layout/page'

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
  const selected = await resolveListView(
    'projects.status',
    params.status,
    PROJECT_STATUS_VIEWS,
    'active'
  )
  const status = isProjectStatus(selected.value)
    ? selected.value
    : selected.value === 'all'
      ? 'all'
      : 'active'

  return (
    <Page>
      <Link
        href="/project-updates"
        className="text-small mb-3 inline-flex underline"
      >
        Project updates
      </Link>
      <Suspense
        fallback={
          <>
            <PageHeader.Root>
              <PageHeader.Title>
                <PageTitle>Projects</PageTitle>
              </PageHeader.Title>
              <PageHeader.Actions
                actions={[
                  newAction('projects', '/projects/new', 'New project'),
                ]}
              />
            </PageHeader.Root>
            <DataTableSkeleton columns={PROJECT_SKELETON_COLUMNS} />
          </>
        }
      >
        <ProjectsData
          status={status}
          queryParams={params}
          preference={selected.preference}
        />
      </Suspense>
    </Page>
  )
}

import type { Metadata } from 'next'
import { Suspense } from 'react'

import { UpdatesTabData } from '@/features/projects/overview/updates-tab-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'

import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Updates')
}

export default async function ProjectUpdatesPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Updates</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <UpdatesTabData
          orgId={orgId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}

import type { Metadata } from 'next'
import { Suspense } from 'react'

import { UpdatesTabData } from '@/features/projects/overview/updates-tab-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'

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
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Updates</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <UpdatesTabData
          orgId={orgId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}

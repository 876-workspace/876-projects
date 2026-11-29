import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { ProjectClientsData } from '@/features/collaboration/components/clients-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Clients')
}

type Props = { params: Promise<{ projectId: string }> }

export default async function ProjectClientsPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'client-portal',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Clients</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectClientsData
          orgId={orgId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}

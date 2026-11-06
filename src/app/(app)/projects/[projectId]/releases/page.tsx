import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { ReleasesView } from '@/features/projects/releases/releases-view'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Releases')
}

async function ReleasesTabData({
  orgId,
  projectId,
  canEdit,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
}) {
  const [projectResult, releasesResult] = await Promise.all([
    projects.projects.retrieve(orgId, projectId),
    projects.releases.list(orgId, projectId, { limit: 100 }),
  ])
  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (releasesResult.error)
    return (
      <ProjectsNotice
        title="Releases could not be loaded"
        description={releasesResult.error.message}
      />
    )
  return (
    <ReleasesView
      projectId={projectId}
      initialReleases={releasesResult.data?.data ?? []}
      canEdit={canEdit}
    />
  )
}

export default async function ProjectReleasesPage({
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
      <h1 className="projects-page-title">Releases</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ReleasesTabData
          orgId={orgId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}

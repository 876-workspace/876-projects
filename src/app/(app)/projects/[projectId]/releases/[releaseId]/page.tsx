import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  ReleaseDetailView,
  type ReleaseDevelopmentLinkSummary,
  type ReleaseIssueSummary,
} from '@/features/projects/releases/release-detail-view'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; releaseId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Release')
}

async function ReleaseDetailData({
  orgId,
  projectId,
  releaseId,
}: {
  orgId: string
  projectId: string
  releaseId: string
}) {
  const pageResult = await projects.releases.page(orgId, projectId, releaseId)
  if (
    pageResult.error?.code === 'projects/project-not-found' ||
    pageResult.error?.code === 'projects/release-not-found'
  )
    notFound()
  if (pageResult.error || !pageResult.data)
    return (
      <ProjectsNotice
        title="Release could not be loaded"
        description={pageResult.error?.message ?? 'Unknown error'}
      />
    )
  return (
    <ReleaseDetailView
      projectId={projectId}
      release={pageResult.data.release}
      issues={
        (pageResult.data.issues ?? []) as unknown as ReleaseIssueSummary[]
      }
      pullRequests={
        (pageResult.data.pullRequests ??
          []) as unknown as ReleaseDevelopmentLinkSummary[]
      }
      deployments={
        (pageResult.data.deployments ??
          []) as unknown as ReleaseDevelopmentLinkSummary[]
      }
    />
  )
}

export default async function ProjectReleaseDetailPage({
  params,
}: {
  params: Promise<{ projectId: string; releaseId: string }>
}) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, releaseId } = await params

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Release</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ReleaseDetailData
          orgId={orgId}
          projectId={projectId}
          releaseId={releaseId}
        />
      </Suspense>
    </div>
  )
}

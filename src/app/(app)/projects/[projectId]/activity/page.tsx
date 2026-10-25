import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { ProjectActivityData } from '@/features/collaboration/components/activity-data'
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
  return projectMetadata(params, 'Activity')
}

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ cursor?: string }>
}

export default async function ProjectActivityPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { cursor } = await searchParams

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Activity</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectActivityData
          orgId={orgId}
          projectId={projectId}
          cursor={cursor}
        />
      </Suspense>
    </div>
  )
}

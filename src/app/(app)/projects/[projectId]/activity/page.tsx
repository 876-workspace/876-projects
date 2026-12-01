import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { ProjectActivityData } from '@/features/collaboration/components/activity-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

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
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Activity</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectActivityData
          orgId={orgId}
          projectId={projectId}
          cursor={cursor}
        />
      </Suspense>
    </Page>
  )
}

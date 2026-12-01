import type { Metadata } from 'next'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { ProjectCodeData } from './_components/project-code-data.js'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Code · Project' }

type Props = {
  params: Promise<{ projectId: string }>
}

export default async function ProjectCodePage({ params }: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Code</h1>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectCodeData orgId={orgId} projectId={projectId} />
      </Suspense>
    </div>
  )
}

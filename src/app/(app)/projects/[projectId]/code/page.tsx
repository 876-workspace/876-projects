import type { Metadata } from 'next'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { ProjectCodeData } from './_components/project-code-data.js'
import { Page, PageTitle } from '@/design-system/layout/page'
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
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Code</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectCodeData orgId={orgId} projectId={projectId} />
      </Suspense>
    </Page>
  )
}

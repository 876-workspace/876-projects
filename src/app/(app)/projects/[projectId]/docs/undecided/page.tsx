import type { Metadata } from 'next'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { DocsUndecidedData } from '@/features/docs/components/docs-undecided-data'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Undecided')
}

export default async function DocsUndecidedPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ starting_after?: string }>
}) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { starting_after: startingAfter } = await searchParams
  return (
    <div className="projects-page">
      <ProjectBreadcrumb
        projectId={projectId}
        section={{
          label: 'Docs',
          href: `/projects/${encodeURIComponent(projectId)}/docs`,
        }}
      />
      <ProjectTabs projectId={projectId} />
      <h1 className="text-fg text-[22px] font-semibold tracking-tight">
        Undecided
      </h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <DocsUndecidedData
          orgId={orgId}
          projectId={projectId}
          startingAfter={startingAfter}
        />
      </Suspense>
    </div>
  )
}

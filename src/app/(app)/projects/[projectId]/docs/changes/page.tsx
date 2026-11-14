import type { Metadata } from 'next'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { DocsChangesData } from '@/features/docs/components/docs-changes-data'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'What changed')
}

export default async function DocsChangesPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ entity?: string; starting_after?: string }>
}) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { entity, starting_after: startingAfter } = await searchParams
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
        What changed
      </h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <DocsChangesData
          orgId={orgId}
          projectId={projectId}
          entity={entity}
          startingAfter={startingAfter}
        />
      </Suspense>
    </div>
  )
}

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { SoftwareTree } from '@/features/software/components/software-tree'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Software')
}

export default function ProjectSoftwarePage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  return (
    <div className="projects-page">
      <Suspense fallback={<ProjectsSkeleton className="h-8 w-48" />}>
        <SoftwareHeader params={params} />
      </Suspense>
    </div>
  )
}

async function SoftwareHeader({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const result = await projects.software.catalog(orgId, projectId)
  if (result.error?.code === 'projects/project-not-found') notFound()
  return (
    <>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader title="Software" />
      <div className="mt-4">
        {result.error || !result.data ? (
          <ProjectsNotice
            title={
              result.error?.code === 'projects/forbidden'
                ? 'You do not have access to this project’s software'
                : 'Software could not be loaded'
            }
            description={result.error?.message ?? 'Please try again.'}
          />
        ) : (
          <SoftwareTree catalog={result.data} projectId={projectId} />
        )}
      </div>
    </>
  )
}

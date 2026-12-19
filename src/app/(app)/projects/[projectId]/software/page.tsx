import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageTitle } from '@/design-system/layout/page'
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
    <Page>
      <Suspense fallback={<Skeleton className="h-8 w-48" />}>
        <SoftwareHeader params={params} />
      </Suspense>
    </Page>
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
      <div className="mt-4">
        <PageHeader.Root>
          <PageHeader.Title>
            <PageTitle>Software</PageTitle>
          </PageHeader.Title>
        </PageHeader.Root>
        {result.error || !result.data ? (
          <Callout
            tone="negative"
            role="alert"
            label={
              result.error?.code === 'projects/forbidden'
                ? 'You do not have access to this project’s software'
                : 'Software could not be loaded'
            }
          >
            {result.error?.message ?? 'Please try again.'}
          </Callout>
        ) : (
          <SoftwareTree catalog={result.data} projectId={projectId} />
        )}
      </div>
    </>
  )
}

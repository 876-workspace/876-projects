import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { ModuleBookView } from '@/features/software/components/module-book-view'
import { Skeleton } from '@/design-system/data/skeleton'
import { Callout } from '@/design-system/data/callout'

type Params = Promise<{ projectId: string; entityRef: string }>

export async function generateMetadata({
  params,
}: {
  params: Params
}): Promise<Metadata> {
  return projectMetadata(params, 'Software')
}

export default function ModulePage({
  params,
  searchParams,
}: {
  params: Params
  searchParams: Promise<{ tab?: string }>
}) {
  return (
    <Page>
      <Suspense fallback={<Skeleton className="h-8 w-48" />}>
        <ModuleData params={params} searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}

async function ModuleData({
  params,
  searchParams,
}: {
  params: Params
  searchParams: Promise<{ tab?: string }>
}) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ projectId, entityRef }, { tab }] = await Promise.all([
    params,
    searchParams,
  ])
  const result = await projects.software.book(orgId, projectId, entityRef)
  if (
    result.error?.code === 'projects/project-not-found' ||
    result.error?.code === 'projects/software-entity-not-found'
  )
    notFound()
  return (
    <>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      {result.error || !result.data ? (
        <div className="mt-4">
          <Callout
            tone="negative"
            role="alert"
            label={
              result.error?.code === 'projects/forbidden'
                ? 'You do not have access to this module'
                : 'This module could not be loaded'
            }
          >
            {result.error?.message ?? 'Please try again.'}
          </Callout>
        </div>
      ) : (
        <>
          <PageBack
            href={`/projects/${encodeURIComponent(projectId)}/software`}
            label="Software"
          />
          <PageHeader>
            <p className="text-fg-muted text-caption font-medium max-md:hidden">
              <Link
                href={`/projects/${encodeURIComponent(projectId)}/software`}
                className="hover:text-fg"
              >
                Software
              </Link>
            </p>
            <PageTitle>{result.data.entity.name}</PageTitle>
          </PageHeader>
          <div>
            <ModuleBookView
              book={result.data}
              projectId={projectId}
              tab={tab}
              canAct={canAccess(access, 'docs.maintain')}
            />
          </div>
        </>
      )}
    </>
  )
}

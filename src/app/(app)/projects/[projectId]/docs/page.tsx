import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'
import { canAccess } from '@/lib/auth/access-context'
import { DocsModeToggle } from '@/features/docs/components/docs-mode-toggle'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import {
  DocsShell,
  DocsSearchForm,
} from '@/features/docs/components/docs-shell'
import {
  DocsNavData,
  DocsHomeData,
  DocsSearchResults,
} from '@/features/docs/components/docs-data'
import { ProjectDocsReadinessData } from '@/features/projects/docs/project-docs-readiness-data'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Docs')
}

export default async function DocsIndexPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ q?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  const { q } = await searchParams
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  const query = (q ?? '').trim()

  if (query.length === 0) {
    return (
      <div className="projects-page">
        <ProjectBreadcrumb projectId={projectId} />
        <ProjectTabs projectId={projectId} />
        <DocsModeToggle
          base={base}
          userId={userId}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-fg text-[22px] font-semibold tracking-tight">
            Docs
          </h1>
          <DocsSearchForm base={base} query="" />
        </div>
        <Suspense fallback={<ProjectsSkeleton className="h-48" />}>
          <ProjectDocsReadinessData orgId={orgId} projectId={projectId} />
        </Suspense>
        <DocsShell
          nav={
            <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
              <DocsNavData orgId={orgId} projectId={projectId} base={base} />
            </Suspense>
          }
        >
          <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
            <DocsHomeData
              orgId={orgId}
              projectId={projectId}
              base={base}
              canMaintain={canAccess(access, 'docs.maintain')}
            />
          </Suspense>
        </DocsShell>
      </div>
    )
  }

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-fg text-[22px] font-semibold tracking-tight">
          Docs
        </h1>
        <DocsSearchForm base={base} query={query} />
      </div>
      <DocsShell
        nav={
          <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
            <DocsNavData orgId={orgId} projectId={projectId} base={base} />
          </Suspense>
        }
      >
        <h2 className="text-fg text-heading font-semibold tracking-tight">
          Results for “{query}”
        </h2>
        <div className="mt-4">
          <Suspense fallback={<ProjectsSkeleton className="h-32" />}>
            <DocsSearchResults
              orgId={orgId}
              projectId={projectId}
              base={base}
              query={query}
            />
          </Suspense>
        </div>
      </DocsShell>
    </div>
  )
}

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectBreadcrumb } from '../../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../../_components/project-tabs.js'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import {
  DocsShell,
  DocsSearchForm,
} from '@/features/docs/components/docs-shell'
import { DocsSetMenuNav } from '@/features/docs/components/docs-set-menu'
import { loadDocsSetMenu } from '@/features/docs/docs-unit-data'
import {
  DocsDraftReview,
  DocsRevisionsData,
} from '@/features/docs/components/docs-revisions'
import { docsPageHref } from '@/features/docs/docs-tree'

export const metadata = { title: 'Revision history · Docs' }

export default async function DocsRevisionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; key: string[] }>
  searchParams: Promise<{ runId?: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId, key } = await params
  const { runId } = await searchParams
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  const pageKey = key.map(decodeURIComponent).join('/')
  const detail = await projects.docs.pageByKey(orgId, projectId, pageKey)
  if (detail.error?.code === 'projects/docs-page-not-found') notFound()
  if (detail.error)
    return (
      <div className="projects-page">
        <ProjectTabs projectId={projectId} />
        <ProjectsNotice
          title="Docs page unavailable"
          description={detail.error.message}
        />
      </div>
    )
  const page = detail.data.page
  const placement = detail.data.placement
  const menu = placement
    ? await loadDocsSetMenu(
        orgId,
        projectId,
        placement.set.key,
        placement.product?.key ?? null
      )
    : null
  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav
          aria-label="Breadcrumb"
          className="text-fg-muted text-small min-w-0 truncate"
        >
          <Link href={base} className="hover:text-fg">
            Docs
          </Link>
          {' / '}
          <Link href={docsPageHref(base, page.key)} className="hover:text-fg">
            {page.title}
          </Link>
          {' / '}
          <span aria-current="page" className="text-fg">
            Revisions
          </span>
        </nav>
        <DocsSearchForm base={base} query="" />
      </div>
      <DocsShell
        nav={
          menu?.data ? (
            <DocsSetMenuNav
              menu={menu.data}
              base={base}
              activePageId={page.id}
            />
          ) : (
            <span />
          )
        }
      >
        <h1 className="text-fg text-[22px] font-semibold tracking-tight">
          Revision history
        </h1>
        <div className="mt-4">
          <Suspense fallback={<ProjectsSkeleton className="h-32" />}>
            <DocsRevisionsData
              orgId={orgId}
              projectId={projectId}
              pageId={page.id}
            />
          </Suspense>
        </div>
        {runId ? (
          <Suspense fallback={<ProjectsSkeleton className="h-32" />}>
            <DocsDraftReview
              orgId={orgId}
              projectId={projectId}
              pageId={page.id}
              runId={runId}
            />
          </Suspense>
        ) : null}
      </DocsShell>
    </div>
  )
}

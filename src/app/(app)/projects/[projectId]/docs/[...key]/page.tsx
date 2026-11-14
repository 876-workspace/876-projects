import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import {
  DocsShell,
  DocsSearchForm,
} from '@/features/docs/components/docs-shell'
import { DocsMobileSections } from '@/features/docs/components/docs-mobile'
import { DocsAboutPage } from '@/features/docs/components/docs-about-page'
import { DocsSources } from '@/features/docs/components/docs-sources'
import { DocsWhyData } from '@/features/docs/components/docs-why-data'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import {
  DocsDetail,
  DocsEntityRelations,
  DocsNavData,
  DocsPageAside,
  DocsPrevNext,
  DocsToc,
  docsCodeExamples,
} from '@/features/docs/components/docs-data'
import { docsPageHref } from '@/features/docs/docs-tree'
import { isDocsPageHidden } from '@/features/docs/docs-page-view'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import { DocsPageProvenanceData } from '@/features/projects/docs/project-docs-readiness-data'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; key: string[] }>
}) {
  const { projectId, key } = await params
  const { orgId } = await requireProjectsContext()
  const result = await projects.docs.pageByKey(
    orgId,
    projectId,
    key.map(decodeURIComponent).join('/')
  )
  if (result.error) return { title: 'Docs' }
  return { title: `${result.data.page.title} · Docs` }
}

export default async function DocsPageDetailPage({
  params,
}: {
  params: Promise<{ projectId: string; key: string[] }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, key } = await params
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  const pageKey = key.map(decodeURIComponent).join('/')
  const result = await projects.docs.pageByKey(orgId, projectId, pageKey)
  if (result.error?.code === 'projects/docs-page-not-found') notFound()
  if (result.error)
    return (
      <div className="projects-page">
        <ProjectTabs projectId={projectId} />
        <ProjectsNotice
          title="Docs page unavailable"
          description={result.error.message}
        />
      </div>
    )
  const detail = result.data
  const unit = unitMetaFromPage(detail.page)
  const archived = detail.page.lifecycle === 'archived'
  const hidden = !archived && isDocsPageHidden(detail, unit)
  const examples = hidden ? [] : docsCodeExamples(detail, unit)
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
          {detail.parents.map((parent) => (
            <span key={parent.id}>
              {' / '}
              <Link
                href={docsPageHref(base, parent.key)}
                className="hover:text-fg"
              >
                {parent.title}
              </Link>
            </span>
          ))}
          {hidden ? null : (
            <>
              {' / '}
              <span aria-current="page" className="text-fg">
                {detail.page.title}
              </span>
            </>
          )}
        </nav>
        <DocsSearchForm base={base} query="" />
      </div>
      <DocsShell
        nav={
          <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
            <DocsNavData
              orgId={orgId}
              projectId={projectId}
              base={base}
              activeId={detail.page.id}
            />
          </Suspense>
        }
        toc={hidden ? undefined : <DocsToc detail={detail} unit={unit} />}
        aside={
          examples.length > 0 ? (
            <DocsPageAside examples={examples} />
          ) : undefined
        }
      >
        {hidden ? (
          <ProjectsEmptyState
            title="No documentation yet"
            description="Docs build up as work is done on this project."
            action={
              <Link href={base} className="underline underline-offset-4">
                Docs
              </Link>
            }
          />
        ) : (
          <>
            <DocsMobileSections detail={detail} unit={unit} />
            <DocsDetail detail={detail} unit={unit} />
          </>
        )}
        {detail.page.entityId && !archived && !hidden ? (
          <Suspense fallback={null}>
            <DocsEntityRelations
              orgId={orgId}
              projectId={projectId}
              entityId={detail.page.entityId}
              canMaintain={canAccess(access, 'docs.maintain')}
            />
          </Suspense>
        ) : null}
        {archived || hidden ? null : (
          <DocsAboutPage detail={detail} base={base}>
            {canAccess(access, 'docs.maintain') ? (
              <Suspense fallback={null}>
                <DocsSources orgId={orgId} projectId={projectId} />
              </Suspense>
            ) : null}
            {detail.page.entityId ? (
              <Suspense fallback={null}>
                <DocsWhyData
                  orgId={orgId}
                  projectId={projectId}
                  entityId={detail.page.entityId}
                />
              </Suspense>
            ) : null}
            <Suspense fallback={null}>
              <DocsPageProvenanceData
                orgId={orgId}
                projectId={projectId}
                pageId={detail.page.id}
              />
            </Suspense>
          </DocsAboutPage>
        )}
        <Suspense fallback={null}>
          <DocsPrevNext
            orgId={orgId}
            projectId={projectId}
            base={base}
            currentId={detail.page.id}
          />
        </Suspense>
      </DocsShell>
    </div>
  )
}

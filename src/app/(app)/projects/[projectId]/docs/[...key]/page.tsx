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
import {
  DocsShell,
  DocsSearchForm,
} from '@/features/docs/components/docs-shell'
import { DocsMobileSections } from '@/features/docs/components/docs-mobile'
import { DocsAboutPage } from '@/features/docs/components/docs-about-page'
import { DocsSources } from '@/features/docs/components/docs-sources'
import { DocsWhyData } from '@/features/docs/components/docs-why-data'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import { DocsBreadcrumb } from '@/features/docs/components/docs-breadcrumb'
import { DocsProductTabs } from '@/features/docs/components/docs-product-tabs'
import { DocsSetMenuNav } from '@/features/docs/components/docs-set-menu'
import {
  DocsDetail,
  DocsEntityRelations,
  DocsPageAside,
  DocsPrevNext,
  DocsToc,
  docsCodeExamples,
} from '@/features/docs/components/docs-data'
import {
  docsBreadcrumb,
  placementTabs,
  projectDocsBase,
} from '@/features/docs/docs-catalog'
import {
  loadDocsCatalog,
  loadDocsSetMenu,
} from '@/features/docs/docs-unit-data'
import {
  docsStoredFields,
  isDocsPageHidden,
} from '@/features/docs/docs-page-view'
import {
  docsFeatureKeys,
  loadDocsFeatureReferences,
} from '@/features/docs/docs-feature-data'
import { DocsFeatureLinksData } from '@/features/docs/components/docs-feature-links'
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
  const base = projectDocsBase(projectId)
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
  const { fields, kind } = docsStoredFields(detail, unit)
  const featureReferences =
    !hidden && !archived && kind === 'feature'
      ? loadDocsFeatureReferences(orgId, projectId, detail)
      : null
  const placement = detail.placement
  const [catalog, menu] = placement
    ? await Promise.all([
        loadDocsCatalog(orgId, projectId),
        loadDocsSetMenu(
          orgId,
          projectId,
          placement.set.key,
          placement.product?.key ?? null
        ),
      ])
    : [null, null]
  const catalogData = catalog?.data ?? null
  const menuData = menu?.data ?? null
  const crumbs = docsBreadcrumb({
    base,
    projectName: catalogData?.project.name ?? 'Project',
    product: placement?.product ?? null,
    set: placement?.set ?? null,
  })
  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <DocsBreadcrumb crumbs={crumbs} />
        <DocsSearchForm base={base} query="" />
      </div>
      {placement && catalogData ? (
        <DocsProductTabs
          tabs={placementTabs(base, catalogData, placement)}
          activeKey={placement.set.key}
        />
      ) : null}
      <DocsShell
        nav={
          menuData ? (
            <DocsSetMenuNav
              menu={menuData}
              base={base}
              activePageId={detail.page.id}
            />
          ) : (
            <span />
          )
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
            <DocsDetail
              detail={detail}
              unit={unit}
              linkedFields={
                featureReferences
                  ? Object.fromEntries(
                      (['businessRules', 'dependsOn'] as const).map((name) => [
                        name,
                        <Suspense key={name} fallback={null}>
                          <DocsFeatureLinksData
                            name={name}
                            keys={docsFeatureKeys(fields[name])}
                            base={base}
                            references={featureReferences}
                          />
                        </Suspense>,
                      ])
                    )
                  : undefined
              }
            />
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
        {menuData && !hidden ? (
          <DocsPrevNext
            menu={menuData}
            base={base}
            currentId={detail.page.id}
          />
        ) : null}
      </DocsShell>
    </div>
  )
}

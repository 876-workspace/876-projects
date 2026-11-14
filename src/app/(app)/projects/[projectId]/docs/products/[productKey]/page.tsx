import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { DocsBreadcrumb } from '@/features/docs/components/docs-breadcrumb'
import { DocsDetail, DocsToc } from '@/features/docs/components/docs-data'
import { DocsProductTabs } from '@/features/docs/components/docs-product-tabs'
import { DocsSetMenuNav } from '@/features/docs/components/docs-set-menu'
import {
  DocsSearchForm,
  DocsShell,
} from '@/features/docs/components/docs-shell'
import {
  decodeSegment,
  docsBreadcrumb,
  docsProductSetHref,
  findCatalogProduct,
  productTabs,
  projectDocsBase,
} from '@/features/docs/docs-catalog'
import { isDocsPageHidden } from '@/features/docs/docs-page-view'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import {
  loadDocsCatalog,
  loadDocsSetMenu,
} from '@/features/docs/docs-unit-data'
import { projects } from '@/lib/clients/projects'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectBreadcrumb } from '../../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../../_components/project-tabs.js'

type Params = Promise<{ projectId: string; productKey: string }>

export async function generateMetadata({
  params,
}: {
  params: Params
}): Promise<Metadata> {
  const { projectId, productKey } = await params
  const { orgId } = await requireProjectsContext()
  const catalog = await loadDocsCatalog(orgId, projectId)
  const product = catalog.data
    ? findCatalogProduct(catalog.data, decodeSegment(productKey))
    : undefined
  return { title: product ? `${product.name} · Docs` : 'Docs' }
}

export default async function DocsProductPage({ params }: { params: Params }) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId, productKey: rawProduct } = await params
  const productKey = decodeSegment(rawProduct)
  const base = projectDocsBase(projectId)
  const catalog = await loadDocsCatalog(orgId, projectId)
  if (catalog.error?.code === 'projects/not-found') notFound()
  if (catalog.error || !catalog.data)
    return (
      <div className="projects-page">
        <ProjectTabs projectId={projectId} />
        <ProjectsNotice
          title="Docs are unavailable"
          description={catalog.error?.message ?? 'Please try again.'}
        />
      </div>
    )
  const product = findCatalogProduct(catalog.data, productKey)
  if (!product) notFound()

  const overview = product.overviewPageKey
    ? await projects.docs.pageByKey(orgId, projectId, product.overviewPageKey)
    : null
  const detail = overview?.data
  const unit = detail ? unitMetaFromPage(detail.page) : null
  const showOverview =
    detail !== undefined &&
    detail.page.lifecycle !== 'archived' &&
    !isDocsPageHidden(detail, unit)
  const overviewMenu = product.sets.some((set) => set.key === 'overview')
    ? await loadDocsSetMenu(orgId, projectId, 'overview', product.key)
    : null

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <DocsBreadcrumb
          crumbs={docsBreadcrumb({
            base,
            projectName: catalog.data.project.name,
            product,
            set: null,
          })}
          currentLast
        />
        <DocsSearchForm base={base} query="" />
      </div>
      <header>
        <h1 className="text-fg text-[22px] font-semibold tracking-tight">
          {product.name}
        </h1>
        {product.summary ? (
          <p className="text-fg-muted text-body mt-1 max-w-[68ch]">
            {product.summary}
          </p>
        ) : null}
      </header>
      <DocsProductTabs tabs={productTabs(base, product)} activeKey="overview" />
      <DocsShell
        nav={
          overviewMenu?.data ? (
            <DocsSetMenuNav
              menu={overviewMenu.data}
              base={base}
              activePageId={showOverview ? detail?.page.id : undefined}
            />
          ) : (
            <p className="text-fg-muted text-small px-2 py-1">{product.name}</p>
          )
        }
        toc={
          showOverview && detail ? (
            <DocsToc detail={detail} unit={unit} />
          ) : undefined
        }
      >
        {showOverview && detail ? (
          <DocsDetail detail={detail} unit={unit} />
        ) : (
          <section aria-label="Doc sets">
            <h2 className="text-fg text-heading font-semibold tracking-tight">
              Doc sets
            </h2>
            {product.sets.length === 0 ? (
              <p className="text-fg-muted text-small mt-3">No pages yet.</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {product.sets.map((set) => (
                  <li key={set.key} className="text-body">
                    <Link
                      href={docsProductSetHref(base, product.key, set.key)}
                      className="focus-visible:outline-info rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2"
                    >
                      {set.label}
                    </Link>
                    <span className="text-fg-muted text-small ml-2">
                      {set.pageCount} {set.pageCount === 1 ? 'page' : 'pages'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </DocsShell>
    </div>
  )
}

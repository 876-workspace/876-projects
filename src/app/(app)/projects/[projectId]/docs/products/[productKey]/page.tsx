import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { DocsDetail, DocsToc } from '@/features/docs/components/docs-data'
import { DocsLayerProvider } from '@/features/docs/components/docs-layer-context'
import { DocsReaderHeader } from '@/features/docs/components/docs-reader-header'
import { DocsScrollProvider } from '@/features/docs/components/docs-scroll-context'
import { DocsSetMenuNav } from '@/features/docs/components/docs-set-menu'
import { DocsShell } from '@/features/docs/components/docs-shell'
import {
  decodeSegment,
  docsProductSetHref,
  findCatalogProduct,
  productTabs,
  projectDocsBase,
} from '@/features/docs/docs-catalog'
import { parseDocsLayerModeParam } from '@/features/docs/docs-layers'
import { isDocsPageHidden } from '@/features/docs/docs-page-view'
import { docsTieredTocEntries } from '@/features/docs/docs-tiers'
import { unitMetaFromPage } from '@/features/docs/docs-units'
import {
  loadDocsCatalog,
  loadDocsSetMenu,
} from '@/features/docs/docs-unit-data'
import { projects } from '@/lib/clients/projects'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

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

export default async function DocsProductPage({
  params,
  searchParams,
}: {
  params: Params
  searchParams?: Promise<{ view?: string | string[] }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, productKey: rawProduct } = await params
  const view = searchParams ? (await searchParams).view : undefined
  const initialMode = parseDocsLayerModeParam(view) ?? undefined
  const productKey = decodeSegment(rawProduct)
  const base = projectDocsBase(projectId)
  const catalog = await loadDocsCatalog(orgId, projectId)
  if (catalog.error?.code === 'projects/not-found') notFound()
  if (catalog.error || !catalog.data)
    return (
      <div className="projects-page">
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
    detail != null &&
    detail.page.lifecycle !== 'archived' &&
    !isDocsPageHidden(detail, unit)
  const overviewMenu = product.sets.some((set) => set.key === 'overview')
    ? await loadDocsSetMenu(orgId, projectId, 'overview', product.key)
    : null
  const initialActiveId =
    showOverview && detail
      ? (docsTieredTocEntries(detail, unit)[0]?.id ?? null)
      : null

  return (
    <div className="projects-page">
      <DocsLayerProvider initialMode={initialMode}>
        <DocsReaderHeader
          base={base}
          projectName={catalog.data.project.name}
          product={product}
          current={{
            key: 'overview',
            label:
              product.sets.find((set) => set.key === 'overview')?.label ??
              'Overview',
          }}
          sets={productTabs(base, product)}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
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
        <DocsScrollProvider initialActiveId={initialActiveId}>
          <DocsShell
            nav={
              overviewMenu?.data ? (
                <DocsSetMenuNav
                  menu={overviewMenu.data}
                  base={base}
                  activePageId={showOverview ? detail?.page.id : undefined}
                />
              ) : (
                <p className="text-fg-muted text-small px-2 py-1">
                  {product.name}
                </p>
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
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </DocsShell>
        </DocsScrollProvider>
      </DocsLayerProvider>
    </div>
  )
}

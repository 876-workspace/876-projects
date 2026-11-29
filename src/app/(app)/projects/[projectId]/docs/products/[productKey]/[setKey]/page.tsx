import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { docsSetKeySchema } from '@876/projects/contracts'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { DocsLayerProvider } from '@/features/docs/components/docs-layer-context'
import { DocsSetView } from '@/features/docs/components/docs-set-view'
import {
  decodeSegment,
  findCatalogProduct,
  projectDocsBase,
} from '@/features/docs/docs-catalog'
import { parseDocsLayerModeParam } from '@/features/docs/docs-layers'
import {
  loadDocsCatalog,
  loadDocsSetMenu,
} from '@/features/docs/docs-unit-data'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type Params = Promise<{
  projectId: string
  productKey: string
  setKey: string
}>

export async function generateMetadata({
  params,
}: {
  params: Params
}): Promise<Metadata> {
  const { projectId, productKey, setKey } = await params
  const { orgId } = await requireProjectsContext()
  const parsed = docsSetKeySchema.safeParse(decodeSegment(setKey))
  if (!parsed.success) return { title: 'Docs' }
  const menu = await loadDocsSetMenu(
    orgId,
    projectId,
    parsed.data,
    decodeSegment(productKey)
  )
  if (menu.error || !menu.data?.product) return { title: 'Docs' }
  return { title: `${menu.data.set.label} · ${menu.data.product.name}` }
}

export default async function DocsProductSetPage({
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
  const { projectId, productKey: rawProduct, setKey: rawSet } = await params
  const view = searchParams ? (await searchParams).view : undefined
  const initialMode = parseDocsLayerModeParam(view) ?? undefined
  const productKey = decodeSegment(rawProduct)
  const setKey = docsSetKeySchema.safeParse(decodeSegment(rawSet))
  if (!setKey.success) notFound()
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
  if (!product?.sets.some((set) => set.key === setKey.data)) notFound()
  const menu = await loadDocsSetMenu(orgId, projectId, setKey.data, productKey)
  if (menu.error?.code === 'projects/not-found') notFound()
  if (menu.error || !menu.data)
    return (
      <div className="projects-page">
        <ProjectsNotice
          title="Docs are unavailable"
          description={menu.error?.message ?? 'Please try again.'}
        />
      </div>
    )
  return (
    <div className="projects-page">
      <DocsLayerProvider initialMode={initialMode}>
        <DocsSetView
          catalog={catalog.data}
          menu={menu.data}
          base={projectDocsBase(projectId)}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
      </DocsLayerProvider>
    </div>
  )
}

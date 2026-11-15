import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { docsSetKeySchema } from '@876/projects/contracts'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { DocsSetView } from '@/features/docs/components/docs-set-view'
import {
  decodeSegment,
  findCatalogProduct,
  projectDocsBase,
} from '@/features/docs/docs-catalog'
import {
  loadDocsCatalog,
  loadDocsSetMenu,
} from '@/features/docs/docs-unit-data'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectBreadcrumb } from '../../../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../../../_components/project-tabs.js'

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
}: {
  params: Params
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId, productKey: rawProduct, setKey: rawSet } = await params
  const productKey = decodeSegment(rawProduct)
  const setKey = docsSetKeySchema.safeParse(decodeSegment(rawSet))
  if (!setKey.success) notFound()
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
  if (!product?.sets.some((set) => set.key === setKey.data)) notFound()
  const menu = await loadDocsSetMenu(orgId, projectId, setKey.data, productKey)
  if (menu.error?.code === 'projects/not-found') notFound()
  if (menu.error || !menu.data)
    return (
      <div className="projects-page">
        <ProjectTabs projectId={projectId} />
        <ProjectsNotice
          title="Docs are unavailable"
          description={menu.error?.message ?? 'Please try again.'}
        />
      </div>
    )
  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <DocsSetView
        catalog={catalog.data}
        menu={menu.data}
        base={projectDocsBase(projectId)}
      />
    </div>
  )
}

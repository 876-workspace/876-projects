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
import { decodeSegment, projectDocsBase } from '@/features/docs/docs-catalog'
import { parseDocsLayerModeParam } from '@/features/docs/docs-layers'
import {
  loadDocsCatalog,
  loadDocsSetMenu,
} from '@/features/docs/docs-unit-data'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

type Params = Promise<{ projectId: string; setKey: string }>

export async function generateMetadata({
  params,
}: {
  params: Params
}): Promise<Metadata> {
  const { projectId, setKey } = await params
  const { orgId } = await requireProjectsContext()
  const parsed = docsSetKeySchema.safeParse(decodeSegment(setKey))
  if (!parsed.success) return { title: 'Docs' }
  const catalog = await loadDocsCatalog(orgId, projectId)
  const set = catalog.data?.projectSets.find((s) => s.key === parsed.data)
  if (!catalog.data || !set) return { title: 'Docs' }
  return { title: `${set.label} · ${catalog.data.project.name}` }
}

/** One of the Project's own doc sets (Overview, Get started, Guides…). */
export default async function DocsProjectSetPage({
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
  const { projectId, setKey: rawSet } = await params
  const view = searchParams ? (await searchParams).view : undefined
  const initialMode = parseDocsLayerModeParam(view) ?? undefined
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
  if (!catalog.data.projectSets.some((set) => set.key === setKey.data))
    notFound()
  const menu = await loadDocsSetMenu(orgId, projectId, setKey.data, null)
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

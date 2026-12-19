import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { DocsLayerProvider } from '@/features/docs/components/docs-layer-context'
import { DocsPublicationView } from '@/features/docs/components/docs-publication-view'
import { decodeSegment, projectDocsBase } from '@/features/docs/docs-catalog'
import { parseDocsLayerModeParam } from '@/features/docs/docs-layers'
import {
  findPublication,
  publicationTabs,
} from '@/features/docs/docs-publications'
import {
  loadDocsCatalog,
  loadDocsPublication,
  loadDocsPublications,
} from '@/features/docs/docs-unit-data'
import { docsPageLocation } from '@/features/docs/docs-page-location'
import { Callout } from '@/design-system/data/callout'
import { Page } from '@/design-system/layout/page'

type Params = Promise<{ projectId: string; publicationSlug: string }>

export async function generateMetadata({
  params,
}: {
  params: Params
}): Promise<Metadata> {
  const { projectId, publicationSlug } = await params
  const { orgId } = await requireProjectsContext()
  const list = await loadDocsPublications(orgId, projectId)
  const publication = list.data
    ? findPublication(list.data.data, decodeSegment(publicationSlug))
    : undefined
  return { title: publication ? `${publication.title} · Docs` : 'Docs' }
}

/**
 * One publication (D02), opened by its slug or, for the project's own
 * publication, by its kind. A segment that names neither is read as a page
 * key from before publications and opens that page in its publication.
 */
export default async function DocsPublicationPage({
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
  const { projectId, publicationSlug } = await params
  const view = searchParams ? (await searchParams).view : undefined
  const initialMode = parseDocsLayerModeParam(view) ?? undefined
  const base = projectDocsBase(projectId)
  const segment = decodeSegment(publicationSlug)
  const list = await loadDocsPublications(orgId, projectId)
  if (list.error?.code === 'projects/not-found') notFound()
  if (list.error || !list.data)
    return (
      <Page>
        <Callout tone="negative" role="alert" label="Docs are unavailable">
          {list.error?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  const found = findPublication(list.data.data, segment)
  if (!found) {
    const location = await docsPageLocation(orgId, projectId, segment)
    if (location) redirect(location)
    notFound()
  }
  const [detail, catalog] = await Promise.all([
    loadDocsPublication(orgId, projectId, found.id),
    loadDocsCatalog(orgId, projectId),
  ])
  if (detail.error?.code === 'projects/not-found') notFound()
  if (detail.error || !detail.data)
    return (
      <Page>
        <Callout tone="negative" role="alert" label="Docs are unavailable">
          {detail.error?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  return (
    <Page>
      <DocsLayerProvider initialMode={initialMode}>
        <DocsPublicationView
          publication={detail.data}
          publications={publicationTabs(base, list.data.data)}
          base={base}
          projectName={catalog.data?.project.name ?? 'Project'}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
      </DocsLayerProvider>
    </Page>
  )
}

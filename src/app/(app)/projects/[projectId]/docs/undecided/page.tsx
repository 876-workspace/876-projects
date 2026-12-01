import type { Metadata } from 'next'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { DocsUndecidedData } from '@/features/docs/components/docs-undecided-data'
import { canAccess } from '@/lib/auth/access-context'
import { DocsLayerProvider } from '@/features/docs/components/docs-layer-context'
import { DocsReaderHeader } from '@/features/docs/components/docs-reader-header'
import { projectDocsBase } from '@/features/docs/docs-catalog'
import { parseDocsLayerModeParam } from '@/features/docs/docs-layers'
import { loadDocsCatalog } from '@/features/docs/docs-unit-data'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Undecided')
}

export default async function DocsUndecidedPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ starting_after?: string; view?: string | string[] }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { starting_after: startingAfter, view } = await searchParams
  const initialMode = parseDocsLayerModeParam(view) ?? undefined
  const base = projectDocsBase(projectId)
  const catalog = await loadDocsCatalog(orgId, projectId)
  return (
    <Page>
      <DocsLayerProvider initialMode={initialMode}>
        <DocsReaderHeader
          base={base}
          projectName={catalog.data?.project.name ?? 'Project'}
          product={null}
          current={{ key: 'undecided', label: 'Undecided' }}
          sets={[]}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
        <PageTitle>Undecided</PageTitle>
        <Suspense fallback={<Skeleton className="h-64" />}>
          <DocsUndecidedData
            orgId={orgId}
            projectId={projectId}
            startingAfter={startingAfter}
          />
        </Suspense>
      </DocsLayerProvider>
    </Page>
  )
}

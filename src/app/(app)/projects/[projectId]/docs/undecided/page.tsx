import type { Metadata } from 'next'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { DocsUndecidedData } from '@/features/docs/components/docs-undecided-data'
import { canAccess } from '@/lib/auth/access-context'
import { DocsLayerProvider } from '@/features/docs/components/docs-layer-context'
import { DocsReaderHeader } from '@/features/docs/components/docs-reader-header'
import { projectDocsBase } from '@/features/docs/docs-catalog'
import { parseDocsLayerModeParam } from '@/features/docs/docs-layers'
import { loadDocsCatalog } from '@/features/docs/docs-unit-data'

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
    <div className="projects-page">
      <DocsLayerProvider initialMode={initialMode}>
        <DocsReaderHeader
          base={base}
          projectName={catalog.data?.project.name ?? 'Project'}
          product={null}
          current={{ key: 'undecided', label: 'Undecided' }}
          sets={[]}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
        <h1 className="text-fg text-[22px] font-semibold tracking-tight">
          Undecided
        </h1>
        <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
          <DocsUndecidedData
            orgId={orgId}
            projectId={projectId}
            startingAfter={startingAfter}
          />
        </Suspense>
      </DocsLayerProvider>
    </div>
  )
}

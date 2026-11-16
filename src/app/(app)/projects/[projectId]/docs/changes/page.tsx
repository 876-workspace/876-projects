import type { Metadata } from 'next'
import { Suspense } from 'react'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { DocsChangesData } from '@/features/docs/components/docs-changes-data'
import { canAccess } from '@/lib/auth/access-context'
import { DocsReaderHeader } from '@/features/docs/components/docs-reader-header'
import { projectDocsBase } from '@/features/docs/docs-catalog'
import { loadDocsCatalog } from '@/features/docs/docs-unit-data'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'What changed')
}

export default async function DocsChangesPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ entity?: string; starting_after?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { entity, starting_after: startingAfter } = await searchParams
  const base = projectDocsBase(projectId)
  const catalog = await loadDocsCatalog(orgId, projectId)
  return (
    <div className="projects-page">
      <DocsReaderHeader
        base={base}
        projectName={catalog.data?.project.name ?? 'Project'}
        product={null}
        current={{ key: 'changes', label: 'What changed' }}
        sets={[]}
        canMaintain={canAccess(access, 'docs.maintain')}
      />
      <h1 className="text-fg text-[22px] font-semibold tracking-tight">
        What changed
      </h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <DocsChangesData
          orgId={orgId}
          projectId={projectId}
          entity={entity}
          startingAfter={startingAfter}
        />
      </Suspense>
    </div>
  )
}

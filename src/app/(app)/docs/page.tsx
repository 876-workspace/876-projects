import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { SystemMapData } from '@/features/docs/components/system-map-data'
import { DocsHubData } from '@/features/docs/components/docs-hub-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Docs' }
}

export default async function DocsHubPage() {
  await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  return (
    <div className="projects-page">
      <ProjectsPageHeader title="Docs" />
      <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
        <SystemMapData orgId={orgId} />
      </Suspense>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <DocsHubData orgId={orgId} />
      </Suspense>
    </div>
  )
}

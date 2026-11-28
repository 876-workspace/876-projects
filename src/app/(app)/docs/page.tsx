import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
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
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const canMaintain = access ? canAccess(access, 'docs.maintain') : false
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Docs"
        actions={
          <Link
            href="/glossary"
            className="text-info text-sm font-medium underline underline-offset-4"
          >
            Shared glossary
          </Link>
        }
      />
      <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
        <SystemMapData orgId={orgId} />
      </Suspense>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <DocsHubData orgId={orgId} canMaintain={canMaintain} />
      </Suspense>
    </div>
  )
}

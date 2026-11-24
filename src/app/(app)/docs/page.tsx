import type { Metadata } from 'next'
import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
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
      <h1 className="text-fg text-[22px] font-semibold tracking-tight">Docs</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
        <SystemMapData orgId={orgId} />
      </Suspense>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <DocsHubData orgId={orgId} canMaintain={canMaintain} />
      </Suspense>
    </div>
  )
}

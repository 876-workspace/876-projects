import type { Metadata } from 'next'
import { Suspense } from 'react'

import { TemplatesData } from '@/features/templates/components/templates-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Templates' }

export default async function TemplatesSettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Templates"
        description="Reusable project blueprints."
      />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <TemplatesData orgId={orgId} />
      </Suspense>
    </div>
  )
}

import type { Metadata } from 'next'
import { Suspense } from 'react'

import { TemplatesData } from '@/features/templates/components/templates-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'Templates' }

export default async function TemplatesSettingsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Templates</PageTitle>
          <p className="sr-only">Reusable project blueprints.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <TemplatesData orgId={orgId} />
      </Suspense>
    </div>
  )
}

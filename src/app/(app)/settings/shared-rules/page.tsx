import { Suspense } from 'react'

import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Skeleton } from '@/design-system/data/skeleton'
import { SharedRulesData } from '@/features/guidance/components/shared-rules-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata = { title: 'Shared rules' }

export default async function SharedRulesPage() {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'settings.view',
  })
  const { orgId } = await requireProjectsContext()
  const canEdit = canAccess(access, 'settings.edit')

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Shared rules</PageTitle>
          <p className="sr-only">Rules and skills written once and used by the Projects and repositories you choose.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <SharedRulesData orgId={orgId} canEdit={canEdit} />
      </Suspense>
    </div>
  )
}

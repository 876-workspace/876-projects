import type { Metadata } from 'next'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { Page } from '@/design-system/layout/page'
import { InitiativesList } from '@/features/lists/initiatives-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Initiatives' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function InitiativesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.initiatives', await searchParams)
  const newHref = canAccess(access, 'projects.edit') ? '/initiatives/new' : undefined
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <InitiativesList
        served={served}
        newHref={newHref}
        actions={newHref ? [newAction('initiatives', newHref, 'New initiative')] : []}
      />
    </Page>
  )
}

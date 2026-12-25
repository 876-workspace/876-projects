import type { Metadata } from 'next'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { Page } from '@/design-system/layout/page'
import { CyclesList } from '@/features/lists/cycles-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Cycles' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function CyclesPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'cycles',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.cycles', await searchParams)
  const canCreate = canAccess(access, 'projects.edit')
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <CyclesList
        served={served}
        actions={
          canCreate ? [newAction('cycles', '/cycles/new', 'New cycle')] : []
        }
        emptyAction={
          canCreate ? { label: 'New cycle', href: '/cycles/new' } : undefined
        }
      />
    </Page>
  )
}

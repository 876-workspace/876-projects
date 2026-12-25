import type { Metadata } from 'next'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { Page } from '@/design-system/layout/page'
import { GoalsList } from '@/features/lists/goals-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Goals' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function GoalsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'goals',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.goals', await searchParams)
  const newHref = canAccess(access, 'projects.create') ? '/goals/new' : undefined
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <GoalsList
        served={served}
        newHref={newHref}
        actions={newHref ? [newAction('goals', newHref, 'New goal')] : []}
      />
    </Page>
  )
}

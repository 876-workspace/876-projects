import type { Metadata } from 'next'

import { serveListRows } from '@/features/lists/load-list'
import { TeamsList } from '@/features/lists/teams-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppPermission } from '@/lib/auth/require-projects-context'

import { TeamCreateForm } from '../_components/team-create-form.js'

export const metadata: Metadata = { title: 'Teams' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function TeamsSettingsPage({ searchParams }: Props) {
  const access = await requireAppPermission('projects.view')
  const served = await serveListRows('projects.teams', await searchParams)
  return (
    <div className="flex min-w-0 flex-col gap-3 md:gap-4">
      <TeamsList served={served}>
        {canAccess(access, 'teams.create') ? <TeamCreateForm /> : null}
      </TeamsList>
    </div>
  )
}

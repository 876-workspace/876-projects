import type { Metadata } from 'next'
import Link from 'next/link'

import { Page } from '@/design-system/layout/page'
import { CyclesList } from '@/features/lists/cycles-list'
import { serveListRows } from '@/features/lists/load-list'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const metadata: Metadata = { title: 'Team cycles' }

type Props = {
  params: Promise<{ teamId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function TeamCyclesPage({ params, searchParams }: Props) {
  await requireAppAccess({
    module: 'cycles',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { teamId } = await params
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  const [served, settings] = await Promise.all([
    serveListRows('projects.cycles', await searchParams, { team: teamId }),
    actorMembershipId
      ? projects.teamCycles.getSettings(orgId, teamId, { actorMembershipId })
      : null,
  ])
  const settingsHref = `/settings/teams/${encodeURIComponent(teamId)}`
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <CyclesList
        label="Team cycles"
        served={served}
        emptyAction={{ label: 'Cycle settings', href: settingsHref }}
      >
        {settings?.data?.enabled === false ? (
          <p role="status" className="text-fg-muted text-small">
            Cycles are turned off for this team, so no new ones are planned.{' '}
            <Link href={settingsHref} className="underline">
              Cycle settings
            </Link>
          </p>
        ) : null}
      </CyclesList>
    </Page>
  )
}

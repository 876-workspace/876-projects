import type { Metadata } from 'next'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { TeamCyclesView } from '@/features/projects/components/team-cycles-view'

export const metadata: Metadata = { title: 'Team cycles' }

async function TeamCyclesData({ teamId }: { teamId: string }) {
  const { orgId, userId } = await requireProjectsContext()
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <TeamCyclesView
        teamId={teamId}
        enabled
        cycles={[]}
        issues={[]}
        loadError="Your organization Membership could not be verified."
      />
    )
  const options = { actorMembershipId }
  const [cycles, settings, issues] = await Promise.all([
    projects.teamCycles.list(orgId, teamId, {}, options),
    projects.teamCycles.getSettings(orgId, teamId, options),
    projects.issues.list(orgId, { teamId, limit: 100 }),
  ])
  return (
    <TeamCyclesView
      teamId={teamId}
      enabled={settings.data?.enabled ?? false}
      cycles={cycles.data?.data ?? []}
      issues={issues.data?.data ?? []}
      loadError={cycles.error?.message ?? issues.error?.message ?? null}
    />
  )
}

export default async function TeamCyclesPage({
  params,
}: {
  params: Promise<{ teamId: string }>
}) {
  await requireAppAccess({ module: 'cycles', permission: 'projects.view' })
  const { teamId } = await params
  if (!teamId) notFound()
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Team cycles"
        description="Current, upcoming and past cycles with progress."
      />
      <div className="mt-4">
        <Suspense fallback={<ProjectsSkeleton className="h-[24rem]" />}>
          <TeamCyclesData teamId={teamId} />
        </Suspense>
      </div>
    </div>
  )
}

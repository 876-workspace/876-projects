import { requireAppPermission, requireProjectsContext } from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import Link from 'next/link'
import { TeamCreateForm } from './_components/team-create-form.js'

export const metadata = { title: 'Teams' }

export default async function TeamsSettingsPage() {
  const access = await requireAppPermission('projects.view')
  const { orgId, userId } = await requireProjectsContext()
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)
  const result = membershipId
    ? await projects.teams.list(orgId, { includeRetired: true }, { actorMembershipId: membershipId })
    : null
  const teams = result?.data?.data ?? []

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Teams"
        description="Create and manage the groups that own work across your organization."
      />
      {!membershipId ? (
        <ProjectsNotice title="Teams could not be loaded" description="Your organization Membership could not be verified." />
      ) : result?.error ? (
        <ProjectsNotice title="Teams could not be loaded" description={result.error.message} />
      ) : null}
      {canAccess(access, 'teams.create') ? <TeamCreateForm /> : null}
      <section className="rounded-control border-line bg-surface border p-4">
        <h2 className="text-fg text-small font-semibold">Organization Teams</h2>
        {teams.length === 0 ? (
          <p className="text-fg-muted mt-3 text-caption">No Teams are visible yet.</p>
        ) : (
          <ul className="divide-line mt-3 divide-y">
            {teams.map((team) => (
              <li key={team.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-fg text-small font-medium">{team.name}</p>
                  <p className="text-fg-muted text-caption mt-0.5">{team.key} · {team.slug}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-fg-muted rounded-full border border-line px-2 py-1 text-caption">
                    {team.status === 'active' ? 'Open' : 'Retired'}
                  </span>
                  <Link className="text-fg text-caption underline" href={`/settings/teams/${encodeURIComponent(team.id)}`}>
                    Manage
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

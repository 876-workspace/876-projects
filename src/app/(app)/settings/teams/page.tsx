import Link from 'next/link'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { Badge } from '@/design-system/primitives/badge'
import { TeamCreateForm } from './_components/team-create-form.js'

export const metadata = { title: 'Teams' }

export default async function TeamsSettingsPage() {
  const access = await requireAppPermission('projects.view')
  const { orgId, userId } = await requireProjectsContext()
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)
  const result = membershipId
    ? await projects.teams.list(
        orgId,
        { includeRetired: true },
        { actorMembershipId: membershipId }
      )
    : null
  const teams = result?.data?.data ?? []

  return (
    <div className="flex min-w-0 flex-col">
      <ResourceToolbar
        title="Teams"
        description="Create and manage the groups that own work across your organization."
      />
      <div className="flex min-w-0 flex-col gap-4">
        {!membershipId ? (
          <Callout
            tone="negative"
            role="alert"
            label="Teams could not be loaded"
          >
            Your organization Membership could not be verified.
          </Callout>
        ) : result?.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Teams could not be loaded"
          >
            {result.error.message}
          </Callout>
        ) : null}
        {canAccess(access, 'teams.create') ? <TeamCreateForm /> : null}
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Organization Teams
            </CardTitle>
          </CardHeader>
          <CardContent>
            {teams.length === 0 ? (
              <p className="text-fg-muted text-caption">
                No Teams are visible yet.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {teams.map((team) => (
                  <li
                    key={team.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-fg text-small font-medium">
                        {team.name}
                      </p>
                      <p className="text-fg-muted text-caption mt-0.5">
                        {team.key} · {team.slug}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge
                        tone={team.status === 'active' ? 'positive' : 'neutral'}
                      >
                        {team.status === 'active' ? 'Open' : 'Retired'}
                      </Badge>
                      <Link
                        className="text-fg text-caption underline underline-offset-4"
                        href={`/settings/teams/${encodeURIComponent(team.id)}`}
                      >
                        Manage
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

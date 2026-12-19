import Link from 'next/link'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { resolveListView } from '@/lib/personalization/list-view'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Badge } from '@/design-system/primitives/badge'
import { TeamCreateForm } from './_components/team-create-form.js'

export const metadata = { title: 'Teams' }

const TEAM_STATUS_VIEWS = [
  { value: 'active', label: 'Active teams' },
  { value: 'retired', label: 'Retired teams' },
  { value: 'all', label: 'All teams' },
]

type Props = {
  searchParams: Promise<{ status?: string | string[] }>
}

export default async function TeamsSettingsPage({ searchParams }: Props) {
  const access = await requireAppPermission('projects.view')
  const { orgId, userId } = await requireProjectsContext()
  const params = await searchParams
  const rawStatus = Array.isArray(params.status)
    ? params.status[0]?.trim()
    : params.status?.trim()
  const [membershipId, selected] = await Promise.all([
    resolveTeamActorMembershipId(orgId, userId),
    resolveListView('teams.status', rawStatus, TEAM_STATUS_VIEWS, 'active'),
  ])
  const result = membershipId
    ? await projects.teams.list(
        orgId,
        selected.value === 'active' ? {} : { includeRetired: true },
        { actorMembershipId: membershipId }
      )
    : null
  const allTeams = result?.data?.data ?? []
  const teams =
    selected.value === 'all'
      ? allTeams
      : allTeams.filter((team) => team.status === selected.value)

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          
          <ViewHeading
            titleDropdown
            label="Teams"
            basePath="/settings/teams"
            resource="teams.status"
            initialPreference={selected.preference}
            value={selected.value}
            views={TEAM_STATUS_VIEWS}
          />
        
          <p className="sr-only">Create and manage the groups that own work across your organization.</p>
        </PageHeader.Title>
      </PageHeader.Root>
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

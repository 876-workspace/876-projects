import type { Metadata } from 'next'
import Link from 'next/link'

import { TriageInbox } from '@/features/triage/components/triage-inbox'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { getTriageTeams } from '@/lib/triage/summary'
import { Callout } from '@/design-system/data/callout'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

export const metadata: Metadata = { title: 'Triage' }
type Props = { searchParams: Promise<{ team?: string }> }

export default async function TriagePage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { teams, actorMembershipId } = await getTriageTeams(orgId, userId)
  const requested = (await searchParams).team
  const team = teams.find((item) => item.id === requested) ?? teams[0] ?? null
  const list =
    team && actorMembershipId
      ? await projects.teamTriage.list(
          orgId,
          team.id,
          {},
          { actorMembershipId }
        )
      : null

  return (
    <div className="projects-page">
      <ProjectsPageHeader
        title="Triage"
        description="Review new items for your Teams, oldest first."
      />
      {!actorMembershipId ? (
        <Callout tone="negative" role="alert" label="Triage is unavailable">
          Your organization Membership could not be verified.
        </Callout>
      ) : teams.length === 0 || !team ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No Team has triage turned on</EmptyTitle>
            <EmptyDescription>
              A Team owner can turn on triage in the Team settings.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {teams.length > 1 ? (
            <nav aria-label="Triage Teams" className="flex flex-wrap gap-2">
              {teams.map((item) => (
                <Link
                  key={item.id}
                  href={`/triage?team=${encodeURIComponent(item.id)}`}
                  aria-current={item.id === team.id ? 'page' : undefined}
                  className="border-line text-small focus-visible:outline-info aria-[current=page]:bg-hover rounded-full border px-3 py-1 focus-visible:outline-2"
                >
                  {item.name} ({item.count})
                </Link>
              ))}
            </nav>
          ) : null}
          <TriageInbox
            key={team.id}
            teamId={team.id}
            teamName={team.name}
            initialItems={list?.data?.items ?? []}
            canEdit={canAccess(access, 'projects.edit')}
            loadError={list?.error ? list.error.message : null}
          />
        </>
      )}
    </div>
  )
}

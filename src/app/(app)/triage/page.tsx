import type { Metadata } from 'next'

import { TriageInbox } from '@/features/triage/components/triage-inbox'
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
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page, PageTitle } from '@/design-system/layout/page'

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
    <Page>
      {teams.length > 1 && team ? (
        <PageHeader.Root>
          <PageHeader.Title>
            <ViewHeading
              label="Triage"
              paramKey="team"
              basePath="/triage"
              defaultValue={teams[0]!.id}
              value={team.id}
              views={teams.map((item) => ({
                value: item.id,
                label: item.name,
                count: item.count,
                href: `/triage?team=${encodeURIComponent(item.id)}`,
              }))}
            />

            <p className="sr-only">
              Review new items for your Teams, oldest first.
            </p>
          </PageHeader.Title>
        </PageHeader.Root>
      ) : (
        <PageHeader.Root>
          <PageHeader.Title>
            <PageTitle>Triage</PageTitle>
            <p className="sr-only">
              Review new items for your Teams, oldest first.
            </p>
          </PageHeader.Title>
        </PageHeader.Root>
      )}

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
        <TriageInbox
          key={team.id}
          teamId={team.id}
          teamName={team.name}
          initialItems={list?.data?.items ?? []}
          canEdit={canAccess(access, 'projects.edit')}
          loadError={list?.error ? list.error.message : null}
        />
      )}
    </Page>
  )
}

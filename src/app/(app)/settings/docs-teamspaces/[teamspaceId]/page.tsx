import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAppPermission } from '@/lib/auth/require-projects-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { TeamspaceBindingsManager } from './_components/teamspace-bindings-manager.js'
import { TeamspacePageLinksManager } from './_components/teamspace-page-links-manager.js'
import { Callout } from '@/design-system/data/callout'
export const metadata = { title: 'Manage Docs Teamspace' }
export default async function DocsTeamspaceDetailPage({
  params,
}: {
  params: Promise<{ teamspaceId: string }>
}) {
  await requireAppPermission('docs.maintain')
  const { orgId, userId } = await requireProjectsContext()
  const { teamspaceId } = await params
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!membershipId)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Teamspace could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )
  const options = { actorMembershipId: membershipId }
  const [space, teamBindings, groupBindings, members, pages] =
    await Promise.all([
      projects.docsTeamspaces.retrieve(orgId, teamspaceId, options),
      projects.docsTeamspaces.teamBindings.list(orgId, teamspaceId, options),
      projects.docsTeamspaces.groupBindings.list(orgId, teamspaceId, options),
      projects.docsTeamspaces.members.list(orgId, teamspaceId, options),
      projects.docsTeamspaces.pages.list(orgId, teamspaceId, options),
    ])
  if (space.error || !space.data) notFound()
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/docs-teamspaces" label="Docs Teamspaces" />
      <Link
        href="/settings/docs-teamspaces"
        className="text-fg-muted text-caption underline max-md:hidden"
      >
        Docs Teamspaces
      </Link>
      <PageHeader>
        <PageTitle>{space.data.name}</PageTitle>
        <PageDescription>
          {`/${space.data.slug} · ${space.data.accessMode} navigation`}
        </PageDescription>
      </PageHeader>
      <p className="text-fg-muted text-caption">
        Teamspace links organize navigation only. Docs page permissions continue
        to come from each page’s Project and Team.
      </p>
      {teamBindings.error ||
      groupBindings.error ||
      members.error ||
      pages.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Teamspace settings could not be loaded"
        >
          {teamBindings.error?.message ??
            groupBindings.error?.message ??
            members.error?.message ??
            pages.error?.message ??
            'Try again later.'}
        </Callout>
      ) : null}
      <TeamspacePageLinksManager
        teamspaceId={teamspaceId}
        pages={pages.data ?? []}
      />
      <TeamspaceBindingsManager
        teamspaceId={teamspaceId}
        teams={teamBindings.data ?? []}
        groups={groupBindings.data ?? []}
        members={members.data ?? []}
      />
    </div>
  )
}

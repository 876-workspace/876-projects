import { redirect } from 'next/navigation'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { PublicSharingForm } from './public-sharing-form.js'

export const metadata = { title: 'Public sharing' }

export default async function PublicSharingPage() {
  await requireAppPermission('settings.edit')
  const { orgId, userId } = await requireProjectsContext()
  const [policy, membershipId] = await Promise.all([
    projects.tenants.readPublicSharingPolicy(orgId),
    resolveTeamActorMembershipId(orgId, userId),
  ])
  if (policy.error?.code === 'projects/forbidden') redirect('/no-access')
  if (!policy.data) redirect('/unavailable')
  const listed = membershipId
    ? await projects.teams.list(orgId, {}, { actorMembershipId: membershipId })
    : null
  const teams =
    listed?.data?.data
      .filter((team) => team.status === 'active')
      .map(({ id, name }) => ({ id, name })) ?? null
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader>
        <PageTitle>Public sharing</PageTitle>
        <PageDescription>
          Control which Projects can publish release changelogs to the public.
        </PageDescription>
      </PageHeader>
      <PublicSharingForm initial={policy.data} teams={teams} />
    </div>
  )
}

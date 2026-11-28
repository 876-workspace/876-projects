import { notFound } from 'next/navigation'

import { resolveCrmAccessViewer } from '@/lib/auth/app-access'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { getWorkspace } from '@/lib/clients/workspace'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

import { buildAccessEntries } from '@/components/access/entries'
import { loadMember, loadMemberAppMemberships, loadUsers } from '../_data.js'
import { MemberOverview } from './_components/member-overview.js'

export default async function MemberOverviewPage({
  params,
}: {
  params: Promise<{ membershipId: string }>
}) {
  const { membershipId } = await params
  const context = await requireProjectsContext()
  const [
    memberResult,
    roster,
    appMemberships,
    employeesResult,
    actorMembershipId,
    viewerResult,
  ] = await Promise.all([
    loadMember(context.orgId, membershipId),
    loadUsers(context.orgId),
    loadMemberAppMemberships(context.orgId, membershipId),
    loadEmployees(context.orgId),
    resolveTeamActorMembershipId(context.orgId, context.userId),
    resolveCrmAccessViewer(context.orgId),
  ])
  if (memberResult.error)
    return (
      <ProjectsNotice
        title="User could not be loaded"
        description={memberResult.error.message}
      />
    )
  if (!memberResult.member) notFound()

  const [peopleProjection, manageableTeams] = actorMembershipId
    ? await Promise.all([
        projects.teams.people(context.orgId, { actorMembershipId }),
        projects.teams.manageable(context.orgId, { actorMembershipId }),
      ])
    : [null, null]
  const personProjects = peopleProjection?.data?.data.find(
    (row) => row.membershipId === membershipId
  )
  const teamError = peopleProjection?.error ?? manageableTeams?.error ?? null
  // Teams answer not-found while the organization's Teams schema flag is off.
  const showTeams =
    actorMembershipId !== null && teamError?.code !== 'projects/not-found'
  const profile =
    employeesResult.data?.data.find(
      (employee) => employee.membership_id === membershipId
    ) ?? null
  return (
    <MemberOverview
      member={memberResult.member}
      members={roster.members}
      profile={profile}
      employeeError={employeesResult.error}
      accessError={appMemberships.error}
      accessEntries={buildAccessEntries(appMemberships.memberships, new Map())}
      teamMemberships={personProjects?.teams ?? []}
      manageableTeams={manageableTeams?.data?.data ?? []}
      teamManagementError={teamError}
      membershipId={membershipId}
      showTeams={showTeams}
      canManageMembers={
        viewerResult.status === 'ok' &&
        Boolean(viewerResult.viewer.canManageMembers)
      }
      viewerMembershipId={
        viewerResult.status === 'ok' ? viewerResult.viewer.membershipId : null
      }
    />
  )
}

async function loadEmployees(orgId: string) {
  const workspace = await getWorkspace()
  return workspace.employees.list(orgId)
}

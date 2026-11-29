import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import {
  loadInvitableProjects,
  loadInvites,
  loadProjectsPeople,
  loadUsers,
} from '../_data.js'
import { UsersInvitationsSection } from './users-invitations-section.js'
import { UsersList } from './users-list.js'

export async function UsersListData({
  orgId,
  userId,
  canInviteMembers = false,
  canManageMembers = false,
  viewerMembershipId = null,
}: {
  orgId: string
  userId: string
  canInviteMembers?: boolean
  canManageMembers?: boolean
  viewerMembershipId?: string | null
}) {
  const [result, invitesResult, projectsResult] = await Promise.all([
    loadUsers(orgId),
    canInviteMembers
      ? loadInvites(orgId)
      : Promise.resolve({ invites: [], error: null }),
    canInviteMembers
      ? loadInvitableProjects(orgId)
      : Promise.resolve({ projects: [], error: null }),
  ])
  const peopleResult = await loadProjectsPeople(orgId, userId, result.members)
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {result.error ? (
        <ProjectsNotice
          title="Users could not be loaded"
          description={result.error.message}
        />
      ) : null}
      {peopleResult.error ? (
        <ProjectsNotice
          title="Projects access could not be loaded"
          description={peopleResult.error.message}
        />
      ) : null}
      {canInviteMembers ? (
        <UsersInvitationsSection
          initialInvites={invitesResult.invites}
          invitesError={invitesResult.error}
          projects={projectsResult.projects}
        />
      ) : null}
      <UsersList
        members={result.members}
        people={peopleResult.people}
        canManageMembers={canManageMembers}
        viewerMembershipId={viewerMembershipId}
      />
    </div>
  )
}

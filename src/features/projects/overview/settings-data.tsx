import { notFound } from 'next/navigation'

import { ProjectCollaboratorsManager } from '@/features/projects/components/project-collaborators-manager'
import { ProjectTeamsManager } from '@/features/projects/components/project-teams-manager'
import { projects } from '@/lib/clients/projects'
import { getWorkspace } from '@/lib/clients/workspace'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

/** The API answers not-found for Teams routes while the Teams flags are off. */
function teamsDisabled(error: { code?: string }) {
  return error.code === 'projects/not-found'
}

/** Teams and collaborators, moved off the overview dashboard. */
export async function ProjectSettingsData({
  orgId,
  userId,
  projectId,
  canEdit,
}: {
  orgId: string
  userId: string
  projectId: string
  canEdit: boolean
}) {
  const projectResult = await projects.projects.retrieve(orgId, projectId)
  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data)
    return (
      <ProjectsNotice
        title="The project could not be loaded"
        description={projectResult.error?.message ?? 'Try again.'}
      />
    )
  const project = projectResult.data
  const teamActorId = await resolveTeamActorMembershipId(orgId, userId)
  if (!teamActorId)
    return (
      <ProjectsNotice
        title="Teams and collaborators are unavailable"
        description="Your organization Membership could not be verified."
      />
    )
  const [projectTeamsResult, collaboratorsResult, workspace, teamsResult] =
    await Promise.all([
      projects.projectTeams.list(orgId, project.id, {
        actorMembershipId: teamActorId,
      }),
      projects.projectCollaborators.list(orgId, project.id, {
        actorMembershipId: teamActorId,
      }),
      getWorkspace(),
      projects.teams.list(orgId, {}, { actorMembershipId: teamActorId }),
    ])
  const membersResult = await workspace.members.list(orgId)
  const members =
    membersResult.data?.data
      .filter((member) => member.status === 'active')
      .map((member) => ({
        id: member.id,
        name:
          [member.first_name, member.last_name].filter(Boolean).join(' ') ||
          member.email ||
          member.user_id,
        email: member.email,
      })) ?? []

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {collaboratorsResult.error &&
      !teamsDisabled(collaboratorsResult.error) ? (
        <ProjectsNotice
          title="Project collaborators could not be loaded"
          description={collaboratorsResult.error.message}
        />
      ) : collaboratorsResult.data ? (
        <ProjectCollaboratorsManager
          projectId={project.id}
          collaborators={collaboratorsResult.data.data}
          members={members}
          canEdit={canEdit}
        />
      ) : null}
      {projectTeamsResult.error && !teamsDisabled(projectTeamsResult.error) ? (
        <ProjectsNotice
          title="Team ownership could not be loaded"
          description={projectTeamsResult.error.message}
        />
      ) : projectTeamsResult.data ? (
        <ProjectTeamsManager
          projectId={project.id}
          associations={projectTeamsResult.data.data.map((association) => ({
            id: association.id,
            teamId: association.teamId,
            role: association.role,
            team: { name: association.team.name, key: association.team.key },
          }))}
          teams={teamsResult.data?.data ?? []}
          canEdit={canEdit}
        />
      ) : null}
    </div>
  )
}

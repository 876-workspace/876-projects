import { notFound } from 'next/navigation'

import { ProjectCollaboratorsManager } from '@/features/projects/components/project-collaborators-manager'
import { ProjectTeamsManager } from '@/features/projects/components/project-teams-manager'
import { ProjectVisibilityManager } from '@/features/projects/components/project-visibility-manager'
import { projects } from '@/lib/clients/projects'
import { getWorkspace } from '@/lib/clients/workspace'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { Callout } from '@/design-system/data/callout'
import { SectionHeading } from '@/components/patterns/section'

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
      <Callout
        tone="negative"
        role="alert"
        label="The project could not be loaded"
      >
        {projectResult.error?.message ?? 'Try again.'}
      </Callout>
    )
  const project = projectResult.data
  const teamActorId = await resolveTeamActorMembershipId(orgId, userId)
  if (!teamActorId)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Teams and collaborators are unavailable"
      >
        Your organization Membership could not be verified.
      </Callout>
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

  const peopleList = collaboratorsResult.data?.data ?? []
  const teamsList = projectTeamsResult.data?.data ?? []

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <SectionHeading title="People and teams" />
      <ProjectVisibilityManager
        projectId={project.id}
        visibility={
          project.visibility === 'private' ? 'private' : 'organization'
        }
        peopleCount={peopleList.length}
        teamsCount={teamsList.length}
        canEdit={canEdit}
      />
      {collaboratorsResult.error &&
      !teamsDisabled(collaboratorsResult.error) ? (
        <Callout
          tone="negative"
          role="alert"
          label="Project people could not be loaded"
        >
          {collaboratorsResult.error.message}
        </Callout>
      ) : collaboratorsResult.data ? (
        <ProjectCollaboratorsManager
          projectId={project.id}
          collaborators={peopleList}
          members={members}
          canEdit={canEdit}
        />
      ) : null}
      {projectTeamsResult.error && !teamsDisabled(projectTeamsResult.error) ? (
        <Callout
          tone="negative"
          role="alert"
          label="Team ownership could not be loaded"
        >
          {projectTeamsResult.error.message}
        </Callout>
      ) : projectTeamsResult.data ? (
        <ProjectTeamsManager
          projectId={project.id}
          associations={teamsList.map((association) => ({
            id: association.id,
            teamId: association.teamId,
            role: association.role,
            team: { name: association.team.name, key: association.team.key },
          }))}
          teams={teamsResult.data?.data ?? []}
          canEdit={canEdit}
        />
      ) : null}
    </section>
  )
}

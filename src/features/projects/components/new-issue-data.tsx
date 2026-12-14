import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { IssueCoreForm } from './issue-core-form.js'
import { Callout } from '@/design-system/data/callout'

export async function NewIssueData({
  projectId,
  parentRef,
}: {
  projectId?: string
  parentRef?: string
}) {
  if (parentRef) {
    const { NewIssueData: LegacyNewIssueData } =
      await import('./new-issue-advanced-data.js')
    return <LegacyNewIssueData parentRef={parentRef} />
  }
  const { orgId, userId } = await requireProjectsContext()
  const actorMembershipId = userId
    ? await resolveTeamActorMembershipId(orgId, userId)
    : null

  const [projectTeams, projectList, members, selectedProject, types, labels] =
    await Promise.all([
      projectId && projects.projectTeams?.list
        ? projects.projectTeams.list(
            orgId,
            projectId,
            actorMembershipId ? { actorMembershipId } : undefined
          )
        : Promise.resolve({ data: null, error: null }),
      projects.projects.list(orgId, { limit: 100 }),
      loadMemberLabels(orgId),
      projectId
        ? projects.projects.retrieve(orgId, projectId)
        : Promise.resolve({ data: null, error: null }),
      projects.workItemTypes.list(orgId),
      projects.labels.list(orgId),
    ])

  const initialError =
    selectedProject.error ??
    projectList.error ??
    members.error ??
    (projectId ? projectTeams.error : null)
  if (initialError)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Issue options could not be loaded"
      >
        {initialError.message}
      </Callout>
    )

  const leadTeamId = (projectTeams.data?.data ?? []).find(
    (pt) => pt.role === 'lead'
  )?.teamId

  const states = await projects.workflowStates.list(
    orgId,
    leadTeamId ? { teamId: leadTeamId } : {}
  )
  if (states.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Issue options could not be loaded"
      >
        {states.error.message}
      </Callout>
    )

  const items = [
    ...(projectList.data?.data ?? []).filter(
      (p) => p.id !== selectedProject.data?.id
    ),
    ...(selectedProject.data ? [selectedProject.data] : []),
  ]
  return (
    <IssueCoreForm
      workflowStates={states.data?.data ?? []}
      workItemTypes={types.data?.data ?? []}
      labels={labels.data?.data ?? []}
      projects={items}
      initialProjectId={
        items.some((p) => p.id === projectId) ? projectId : undefined
      }
      members={Object.entries(members.labels).map(([userId, label]) => ({
        userId,
        label,
      }))}
    />
  )
}

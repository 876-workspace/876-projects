import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { IssueCoreForm } from './issue-core-form'

export async function NewIssueData({
  projectId,
  parentRef,
}: {
  projectId?: string
  parentRef?: string
}) {
  if (parentRef) {
    const { NewIssueData: LegacyNewIssueData } =
      await import('./new-issue-advanced-data')
    return <LegacyNewIssueData parentRef={parentRef} />
  }
  const { orgId } = await requireProjectsContext()
  const [states, projectList, members, selectedProject] = await Promise.all([
    projects.workflowStates.list(orgId),
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
    projectId
      ? projects.projects.retrieve(orgId, projectId)
      : Promise.resolve({ data: null, error: null }),
    teamActorId
      ? projects.teams.list(orgId, {}, { actorMembershipId: teamActorId })
      : Promise.resolve({ data: null, error: null }),
  ])
  const error =
    states.error ?? selectedProject.error ?? projectList.error ?? members.error
  if (error)
    return (
      <ProjectsNotice
        title="Issue options could not be loaded"
        description={error.message}
      />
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

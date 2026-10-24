import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { projects } from '@/lib/clients/projects'
import {
  listProjectMilestones,
  listProjectTaskLists,
} from '@/lib/work-structure-data'

import { EditIssueForm } from './issue-form'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function EditIssueData({ issueRef }: { issueRef: string }) {
  const { orgId, userId } = await requireProjectsContext()
  const teamActorId = await resolveTeamActorMembershipId(orgId, userId)
  const decodedIssueRef = decodeURIComponent(issueRef)
  const [
    issueResult,
    types,
    states,
    projectList,
    fields,
    labels,
    issueList,
    members,
    cycles,
    teams,
  ] = await Promise.all([
    projects.issues.retrieve(orgId, decodedIssueRef),
    projects.workItemTypes.list(orgId),
    projects.workflowStates.list(orgId),
    projects.projects.list(orgId, { limit: 100 }),
    projects.customFields.list(orgId),
    projects.labels.list(orgId),
    projects.issues.list(orgId, { limit: 100, order: 'updated' }),
    loadMemberLabels(orgId),
    projects.cycles.list(orgId),
    teamActorId
      ? projects.teams.list(orgId, {}, { actorMembershipId: teamActorId })
      : Promise.resolve({ data: null, error: null }),
  ])

  if (issueResult.error?.code === 'projects/issue-not-found') notFound()
  if (issueResult.error || !issueResult.data)
    return (
      <ProjectsNotice
        title="The issue could not be loaded"
        description={
          issueResult.error?.message ?? 'The issue could not be loaded.'
        }
      />
    )

  const projectItems = projectList.data?.data ?? []
  const editingTypeId = (types.data?.data ?? []).find(
    (type) => type.key === issueResult.data.typeKey
  )?.id
  const layoutResult = await projects.layouts.resolve(orgId, {
    entity: 'work-item',
    ...(editingTypeId ? { workItemTypeId: editingTypeId } : {}),
  })
  const milestoneResults = await listProjectMilestones(orgId, projectItems)
  const taskListResults = await listProjectTaskLists(orgId, projectItems)
  const loadError = [
    types.error,
    states.error,
    projectList.error,
    fields.error,
    labels.error,
    issueList.error,
    members.error,
    cycles.error,
    ...milestoneResults.map((result) => result.error),
    ...taskListResults.map((result) => result.error),
  ].find(Boolean)

  if (loadError)
    return (
      <ProjectsNotice
        title="Issue editing options could not be loaded"
        description={loadError.message}
      />
    )

  const memberOptions = Object.entries(members.labels).map(
    ([userId, label]) => ({
      userId,
      label,
    })
  )
  if (
    issueResult.data.assigneeUserId &&
    !members.labels[issueResult.data.assigneeUserId]
  )
    memberOptions.push({
      userId: issueResult.data.assigneeUserId,
      label: issueResult.data.assigneeUserId,
    })

  return (
    <EditIssueForm
      issue={issueResult.data}
      layout={layoutResult.data ?? null}
      workItemTypes={types.data?.data ?? []}
      workflowStates={states.data?.data ?? []}
      projects={projectItems}
      milestones={milestoneResults.flatMap((result) => result.data?.data ?? [])}
      taskLists={taskListResults.flatMap((result) => result.data?.data ?? [])}
      cycles={cycles.data?.data ?? []}
      customFields={fields.data?.data ?? []}
      labels={labels.data?.data ?? []}
      issues={issueList.data?.data ?? []}
      members={memberOptions}
      teams={teams.data?.data ?? []}
    />
  )
}

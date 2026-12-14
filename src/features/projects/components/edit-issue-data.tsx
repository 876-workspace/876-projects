import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { projects } from '@/lib/clients/projects'
import {
  listProjectGoals,
  listProjectTaskLists,
} from '@/lib/work-structure-data'

import { EditIssueForm, type IssueEditOption } from './issue-form.js'
import { Callout } from '@/design-system/data/callout'

export async function EditIssueData({ issueRef }: { issueRef: string }) {
  const { orgId, userId } = await requireProjectsContext()
  const teamActorId = await resolveTeamActorMembershipId(orgId, userId)
  const decodedIssueRef = decodeURIComponent(issueRef)
  const [
    issueResult,
    types,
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
      <Callout
        tone="negative"
        role="alert"
        label="The issue could not be loaded"
      >
        {issueResult.error?.message ?? 'The issue could not be loaded.'}
      </Callout>
    )

  const states = await projects.workflowStates.list(orgId, {
    teamId: issueResult.data.teamId ?? undefined,
  })
  const teamStateResults = await Promise.all(
    (teams.data?.data ?? []).map(async (team) => ({
      teamId: team.id,
      result: await projects.workflowStates.list(orgId, { teamId: team.id }),
    }))
  )

  const projectItems = projectList.data?.data ?? []
  const editingTypeId = (types.data?.data ?? []).find(
    (type) => type.key === issueResult.data.typeKey
  )?.id
  const layoutResult = await projects.layouts.resolve(orgId, {
    entity: 'work-item',
    ...(editingTypeId ? { workItemTypeId: editingTypeId } : {}),
  })
  const goalResults = await listProjectGoals(orgId, projectItems)
  const taskListResults = await listProjectTaskLists(orgId, projectItems)
  const releaseResults =
    issueResult.data.typeKey === 'bug'
      ? await Promise.all(
          projectItems.map((project) =>
            projects.releases.list(orgId, project.id, { limit: 50 })
          )
        )
      : []
  // Teams answer not-found while the organization's Teams schema flag is off,
  // which means the issue has no Teams to choose from, not a load failure.
  const teamsError =
    teams.error?.code === 'projects/not-found' ? null : teams.error
  // A permission failure is distinct from a missing option list. Do not
  // degrade a forbidden Team lookup into an editor with wider apparent access.
  if (teamsError?.code === 'projects/forbidden')
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Issue editing options could not be loaded"
      >
        {teamsError.message}
      </Callout>
    )

  const optionFailures: [IssueEditOption, boolean][] = [
    ['Work item types', Boolean(types.error)],
    [
      'Statuses',
      Boolean(
        states.error || teamStateResults.some(({ result }) => result.error)
      ),
    ],
    ['Projects', Boolean(projectList.error)],
    ['Custom fields', Boolean(fields.error)],
    ['Labels', Boolean(labels.error)],
    ['Parent issues', Boolean(issueList.error)],
    ['Members', Boolean(members.error)],
    ['Cycles', Boolean(cycles.error)],
    ['Teams', Boolean(teamsError)],
    ['Goals', goalResults.some((result) => Boolean(result.error))],
    ['Task lists', taskListResults.some((result) => Boolean(result.error))],
    ['Releases', releaseResults.some((result) => Boolean(result.error))],
  ]
  const unavailableOptions = optionFailures
    .filter(([, failed]) => failed)
    .map(([name]) => name)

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
      unavailableOptions={unavailableOptions}
      layout={layoutResult.data ?? null}
      workItemTypes={types.data?.data ?? []}
      workflowStates={states.data?.data ?? []}
      workflowStatesByTeam={Object.fromEntries(
        teamStateResults.map(({ teamId, result }) => [
          teamId,
          result.data?.data ?? [],
        ])
      )}
      projects={projectItems}
      goals={goalResults.flatMap((result) => result.data?.data ?? [])}
      taskLists={taskListResults.flatMap((result) => result.data?.data ?? [])}
      cycles={cycles.data?.data ?? []}
      releases={releaseResults.flatMap((result) => result.data?.data ?? [])}
      customFields={fields.data?.data ?? []}
      labels={labels.data?.data ?? []}
      issues={issueList.data?.data ?? []}
      members={memberOptions}
      teams={teams.data?.data ?? []}
    />
  )
}

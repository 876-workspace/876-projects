import { notFound } from 'next/navigation'

import { GoalForm } from '@/features/projects/components/goal-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

export async function EditGoalData({
  orgId,
  goalId,
}: {
  orgId: string
  goalId: string
}) {
  const [goalResult, projectList, members, layoutResult, fieldResult] =
    await Promise.all([
      projects.goals.retrieve(orgId, goalId),
      projects.projects.list(orgId, { limit: 100 }),
      loadMemberLabels(orgId),
      projects.layouts.resolve(orgId, { entity: 'goal' }),
      projects.goals.customFields.list(orgId),
    ])

  if (goalResult.error?.code === 'projects/goal-not-found') notFound()
  if (goalResult.error || !goalResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The goal could not be loaded"
      >
        {goalResult.error?.message ?? 'The goal could not be loaded.'}
      </Callout>
    )

  const goal = goalResult.data
  const [goalValuesResult, goalList] = await Promise.all([
    projects.goals.customFields.values.list(orgId, goal.id),
    projects.goals.list(orgId, goal.projectId),
  ])
  const projectGoals = goalList.data?.data
  const parentGoals = projectGoals?.some(
    (candidate) => candidate.parentGoalId === goal.id
  )
    ? []
    : projectGoals?.filter(
        (candidate) =>
          candidate.id !== goal.id && candidate.parentGoalId === null
      )
  const loadError =
    projectList.error ??
    members.error ??
    layoutResult.error ??
    fieldResult.error ??
    goalValuesResult.error ??
    goalList.error
  const memberOptions = Object.entries(members.labels).map(
    ([userId, label]) => ({
      userId,
      label,
    })
  )

  return (
    <div className="space-y-4">
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some goal form data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <GoalForm
        mode="edit"
        goal={goal}
        parentGoals={parentGoals}
        projects={projectList.data?.data ?? []}
        members={memberOptions}
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
        customValues={goalValuesResult.data?.data ?? []}
      />
    </div>
  )
}

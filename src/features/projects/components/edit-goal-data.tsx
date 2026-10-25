import { notFound } from 'next/navigation'

import { GoalForm } from '@/features/projects/components/goal-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
      <ProjectsNotice
        title="The goal could not be loaded"
        description={
          goalResult.error?.message ?? 'The goal could not be loaded.'
        }
      />
    )

  const goalValuesResult = goalResult.data
    ? await projects.goals.customFields.values.list(
        orgId,
        goalResult.data.id
      )
    : null
  const loadError =
    projectList.error ??
    members.error ??
    layoutResult.error ??
    fieldResult.error ??
    goalValuesResult?.error
  const memberOptions = Object.entries(members.labels).map(
    ([userId, label]) => ({
      userId,
      label,
    })
  )

  return (
    <div className="space-y-4">
      {loadError ? (
        <ProjectsNotice
          title="Some goal form data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <GoalForm
        mode="edit"
        goal={goalResult.data}
        projects={projectList.data?.data ?? []}
        members={memberOptions}
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
        customValues={goalValuesResult?.data?.data ?? []}
      />
    </div>
  )
}

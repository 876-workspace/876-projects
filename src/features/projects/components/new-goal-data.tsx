import { GoalForm } from '@/features/projects/components/goal-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

export async function NewGoalData() {
  const { orgId } = await requireProjectsContext()
  const [projectList, members, layoutResult, fieldResult] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
    projects.layouts.resolve(orgId, { entity: 'goal' }),
    projects.goals.customFields.list(orgId),
  ])

  const loadError =
    projectList.error ??
    members.error ??
    layoutResult.error ??
    fieldResult.error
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
        mode="create"
        projects={projectList.data?.data ?? []}
        members={memberOptions}
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
      />
    </div>
  )
}

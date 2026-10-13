import { MilestoneForm } from '@/features/projects/components/milestone-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function NewMilestoneData() {
  const { orgId } = await requireProjectsContext()
  const [projectList, members, layoutResult, fieldResult] = await Promise.all([
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
    projects.layouts.resolve(orgId, { entity: 'milestone' }),
    projects.milestones.customFields.list(orgId),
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
        <ProjectsNotice
          title="Some milestone form data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <MilestoneForm
        mode="create"
        projects={projectList.data?.data ?? []}
        members={memberOptions}
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
      />
    </div>
  )
}

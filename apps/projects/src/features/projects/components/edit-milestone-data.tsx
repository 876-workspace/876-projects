import { notFound } from 'next/navigation'

import { MilestoneForm } from '@/features/projects/components/milestone-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function EditMilestoneData({
  orgId,
  milestoneId,
}: {
  orgId: string
  milestoneId: string
}) {
  const [milestoneResult, projectList, members, layoutResult, fieldResult] =
    await Promise.all([
      projects.milestones.retrieve(orgId, milestoneId),
      projects.projects.list(orgId, { limit: 100 }),
      loadMemberLabels(orgId),
      projects.layouts.resolve(orgId, { entity: 'milestone' }),
      projects.milestones.customFields.list(orgId),
    ])

  if (milestoneResult.error?.code === 'projects/milestone-not-found') notFound()
  if (milestoneResult.error || !milestoneResult.data)
    return (
      <ProjectsNotice
        title="The milestone could not be loaded"
        description={
          milestoneResult.error?.message ?? 'The milestone could not be loaded.'
        }
      />
    )

  const milestoneValuesResult = milestoneResult.data
    ? await projects.milestones.customFields.values.list(
        orgId,
        milestoneResult.data.id
      )
    : null
  const loadError =
    projectList.error ??
    members.error ??
    layoutResult.error ??
    fieldResult.error ??
    milestoneValuesResult?.error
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
        mode="edit"
        milestone={milestoneResult.data}
        projects={projectList.data?.data ?? []}
        members={memberOptions}
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
        customValues={milestoneValuesResult?.data?.data ?? []}
      />
    </div>
  )
}

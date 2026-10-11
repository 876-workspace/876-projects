import { notFound } from 'next/navigation'

import { PhaseForm } from '@/features/projects/components/phase-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function EditPhaseData({
  orgId,
  phaseId,
}: {
  orgId: string
  phaseId: string
}) {
  const [phaseResult, projectList, members, layoutResult, fieldResult] =
    await Promise.all([
      projects.milestones.retrieve(orgId, phaseId),
      projects.projects.list(orgId, { limit: 100 }),
      loadMemberLabels(orgId),
      projects.layouts.resolve(orgId, { entity: 'phase' }),
      projects.milestones.customFields.list(orgId),
    ])

  if (phaseResult.error?.code === 'projects/milestone-not-found') notFound()
  if (phaseResult.error || !phaseResult.data)
    return (
      <ProjectsNotice
        title="The phase could not be loaded"
        description={
          phaseResult.error?.message ?? 'The phase could not be loaded.'
        }
      />
    )

  const phaseValuesResult = phaseResult.data
    ? await projects.milestones.customFields.values.list(
        orgId,
        phaseResult.data.id
      )
    : null
  const loadError =
    projectList.error ??
    members.error ??
    layoutResult.error ??
    fieldResult.error ??
    phaseValuesResult?.error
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
          title="Some phase form data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <PhaseForm
        mode="edit"
        phase={phaseResult.data}
        projects={projectList.data?.data ?? []}
        members={memberOptions}
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
        customValues={phaseValuesResult?.data?.data ?? []}
      />
    </div>
  )
}
